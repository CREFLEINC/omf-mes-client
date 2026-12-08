import { createIdempotencyKey, type ApiClient, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { ApiRequestError, runRequest, toApiError } from '../../../patterns/request';
import type {
  ProductionPlanDraftErrors,
  ProductionPlanDraftField,
} from '../../production-plan/editor-model';
import {
  prepareProductionPlanRow,
  type ProductionPlanEditorStateRow,
} from '../../production-plan/editor-state';
import { toProductionPlanFact } from '../../production-plan/queries';
import { lineShiftOccupiedMessage } from './line-day-plans';
import type { ProductionPlanFact } from '../../production-plan/types';
import { apiErrorText } from '../release-runner';

/**
 * 생산계획 단계의 저장과 전개 확정(T-W-C 중간 단계의 확정). 행마다 따로 저장하지 않고 하단 바 동작 하나로
 * 바뀐 줄을 저장한 뒤 작성 중 계획을 확정한다. 서버 호출과 검증은 기존 생산계획 모델을 쓴다.
 */
type Client = ApiClient['client'];

const DRAFT_FIELDS: readonly ProductionPlanDraftField[] = [
  'planDate',
  'plannedQty',
  'bomId',
  'routingId',
  'plannedLineId',
  'plannedShiftId',
  'remarks',
];

export interface PlanRowFailure {
  key: string;
  errors: ProductionPlanDraftErrors;
  message: string | null;
  /** 서버가 돌려준 실패. 409(충돌)면 화면이 다시 불러오기를 안내한다. */
  error: ApiError | null;
}

export interface PlanRunResult {
  saved: { key: string; plan: ProductionPlanFact }[];
  failures: PlanRowFailure[];
  confirmed: number;
}

const fieldErrors = (
  cause: unknown,
): { errors: ProductionPlanDraftErrors; message: string; error: ApiError } => {
  const error = toApiError(cause);
  const errors: ProductionPlanDraftErrors = {};
  if (error.kind === 'validation') {
    for (const item of error.errors) {
      const field = DRAFT_FIELDS.find((name) => name === item.field);
      if (field !== undefined) errors[field] = { message: item.message };
    }
  }
  /* 한 칸(라인 · 날 · 교대)에 다른 계획이 있다는 409 — 다시 불러도 안 풀린다. 교대 칸에 붙인다(서버 #1210). */
  if (error.kind === 'http' && error.lineShift !== undefined) {
    const message = lineShiftOccupiedMessage(error.lineShift);
    errors.plannedShiftId = { message };
    return { errors, message, error };
  }
  return { errors, message: apiErrorText(error), error };
};

/** 토큰이 없어 보내지 않은 쓰기. 빈 If-Match를 보내지 않고 다시 불러오기를 안내한다(`requireIfMatch`와 같은 판단). */
const staleToken = (): ApiError => ({
  kind: 'validation',
  errors: [{ scope: 'screen', code: 'STALE_TOKEN', message: messages.save.staleToken }],
});

/**
 * 편집 세션에 불러온 시점의 판을 If-Match로 쓴다. 요청 직전에 다시 받은 판을 쓰면 그사이 다른 사람이나
 * 자동 계획이 바꾼 계획을 409 없이 덮어쓴다. 판이 없으면 보내지 않는다.
 */
const ifMatchOf = (versionNo: number | null | undefined): string => {
  if (versionNo === null || versionNo === undefined) throw new ApiRequestError(staleToken());
  return String(versionNo);
};

/**
 * 확정 순서 — 계획일 → 교대 시작 시각(같으면 줄 순서). W/O 번호는 확정 순간 차례로 매겨지므로, 이른 작업이 앞 번호를
 * 받게 한다(omf-all-around#478 · 야간 줄이 위에 있어도 주간 W/O 가 먼저). 교대를 모르면 그 날의 맨 뒤다.
 */
const byPlanTime =
  (shiftStartOf: ((shiftId: string) => string | undefined) | undefined) =>
  (a: ProductionPlanEditorStateRow, b: ProductionPlanEditorStateRow): number => {
    const start = (row: ProductionPlanEditorStateRow): string =>
      shiftStartOf?.(row.draft.plannedShiftId) ?? '~';
    return a.draft.planDate.localeCompare(b.draft.planDate) || start(a).localeCompare(start(b));
  };

/** 바뀐 줄을 저장한다. `confirm`이면 저장에 성공한 뒤 확정 전 계획을 모두 확정한다. */
export const runPlanStep = async (
  client: Client,
  rows: readonly ProductionPlanEditorStateRow[],
  context: {
    productionOrderId: number;
    uomId: number;
    /** 교대 시작 시각(HH:mm:ss) — 확정 순서를 정한다. 없으면 계획일 순 · 줄 순서. */
    shiftStartOf?: (shiftId: string) => string | undefined;
  },
  confirm: boolean,
): Promise<PlanRunResult> => {
  const result: PlanRunResult = { saved: [], failures: [], confirmed: 0 };
  /* 확정할 계획과 그 판. 방금 저장한 계획은 저장 응답의 판을 쓴다. */
  const toConfirm = new Map<number, number | null>();
  const savedSources = new Set(rows.filter((row) => row.confirmed).map((row) => row.key));
  for (const row of rows) {
    if (row.confirmed) continue;
    if (
      row.splitSourceKey &&
      rows.some((source) => source.key === row.splitSourceKey) &&
      !savedSources.has(row.splitSourceKey)
    ) {
      result.failures.push({
        key: row.key,
        errors: {},
        message: '분할 원본 계획 저장을 먼저 완료하세요.',
        error: null,
      });
      continue;
    }
    const prepared = prepareProductionPlanRow(row, context);
    if (!prepared.ok) {
      result.failures.push({ key: row.key, errors: prepared.errors, message: null, error: null });
      continue;
    }
    try {
      const command = prepared.command;
      if (command.kind === 'create') {
        const created = await runRequest(() =>
          client.POST('/planning/production-plans', {
            params: { header: { 'Idempotency-Key': createIdempotencyKey() } },
            body: command.body,
          }),
        );
        const plan = toProductionPlanFact(created);
        result.saved.push({ key: row.key, plan });
        toConfirm.set(plan.productionPlanId, plan.versionNo);
      } else if (command.kind === 'update' && row.productionPlanId !== null) {
        const id = row.productionPlanId;
        const body = command.body;
        const ifMatch = ifMatchOf(row.versionNo);
        const updated = await runRequest(() =>
          client.PUT('/planning/production-plans/{productionPlanId}', {
            params: {
              path: { productionPlanId: id },
              header: { 'Idempotency-Key': createIdempotencyKey(), 'If-Match': ifMatch },
            },
            body,
          }),
        );
        const plan = toProductionPlanFact(updated);
        result.saved.push({ key: row.key, plan });
        toConfirm.set(id, plan.versionNo);
      } else if (row.productionPlanId !== null) {
        toConfirm.set(row.productionPlanId, row.versionNo);
      }
      savedSources.add(row.key);
    } catch (cause) {
      result.failures.push({ key: row.key, ...fieldErrors(cause) });
    }
  }
  if (!confirm || result.failures.length > 0) return result;
  const rowOf = (id: number): ProductionPlanEditorStateRow | undefined =>
    rows.find((row) => row.productionPlanId === id) ??
    rows.find(
      (row) => row.key === result.saved.find((item) => item.plan.productionPlanId === id)?.key,
    );
  const order = byPlanTime(context.shiftStartOf);
  /* `sort` 는 안정 정렬이다 — 같은 날 · 같은 교대 시작이면 줄 순서 그대로. */
  const confirmOrder = [...toConfirm].sort(([left], [right]) => {
    const a = rowOf(left);
    const b = rowOf(right);
    return a === undefined || b === undefined ? 0 : order(a, b);
  });
  for (const [id, versionNo] of confirmOrder) {
    try {
      const ifMatch = ifMatchOf(versionNo);
      await runRequest(() =>
        client.POST('/planning/production-plans/{productionPlanId}:confirm', {
          params: {
            path: { productionPlanId: id },
            header: { 'Idempotency-Key': createIdempotencyKey(), 'If-Match': ifMatch },
          },
        }),
      );
      result.confirmed += 1;
    } catch (cause) {
      const row =
        rows.find((item) => item.productionPlanId === id) ??
        result.saved.find((item) => item.plan.productionPlanId === id);
      const { errors, message, error } = fieldErrors(cause);
      result.failures.push({
        key: row?.key ?? String(id),
        /* 확정의 칸 오류는 한 칸 겹침만 붙인다 — 다른 확정 거절은 줄 전체의 일이다. */
        errors: error.kind === 'http' && error.lineShift !== undefined ? errors : {},
        message,
        error,
      });
    }
  }
  return result;
};

/** 계획 하나를 지운다(작성 중 계획만). 불러온 시점의 판으로 잠근다. 실패하면 그 오류를 돌려준다. */
export const deletePlan = async (
  client: Client,
  productionPlanId: number,
  versionNo: number | null,
): Promise<ApiError | null> => {
  try {
    const ifMatch = ifMatchOf(versionNo);
    await runRequest(() =>
      client.DELETE('/planning/production-plans/{productionPlanId}', {
        params: {
          path: { productionPlanId },
          header: { 'Idempotency-Key': createIdempotencyKey(), 'If-Match': ifMatch },
        },
      }),
    );
    return null;
  } catch (cause) {
    return toApiError(cause);
  }
};
