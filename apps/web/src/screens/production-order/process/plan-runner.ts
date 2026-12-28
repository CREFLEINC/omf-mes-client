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

type Client = ApiClient['client'];

const DRAFT_FIELDS: readonly ProductionPlanDraftField[] = [
  'planDate',
  'plannedQty',
  'bomId',
  'routingId',
  'plannedLineId',
  'plannedShiftId',
  'setupMinutes',
  'remarks',
];

export interface PlanRowFailure {
  key: string;
  errors: ProductionPlanDraftErrors;
  message: string | null;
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
  if (error.kind === 'http' && error.lineShift !== undefined) {
    const message = lineShiftOccupiedMessage(error.lineShift);
    errors.plannedShiftId = { message };
    return { errors, message, error };
  }
  return { errors, message: apiErrorText(error), error };
};

const staleToken = (): ApiError => ({
  kind: 'validation',
  errors: [{ scope: 'screen', code: 'STALE_TOKEN', message: messages.save.staleToken }],
});

const ifMatchOf = (versionNo: number | null | undefined): string => {
  if (versionNo === null || versionNo === undefined) throw new ApiRequestError(staleToken());
  return String(versionNo);
};

const byPlanTime =
  (shiftStartOf: ((shiftId: string) => string | undefined) | undefined) =>
  (a: ProductionPlanEditorStateRow, b: ProductionPlanEditorStateRow): number => {
    const start = (row: ProductionPlanEditorStateRow): string =>
      shiftStartOf?.(row.draft.plannedShiftId) ?? '~';
    return a.draft.planDate.localeCompare(b.draft.planDate) || start(a).localeCompare(start(b));
  };

export const runPlanStep = async (
  client: Client,
  rows: readonly ProductionPlanEditorStateRow[],
  context: {
    productionOrderId: number;
    uomId: number;
    shiftStartOf?: (shiftId: string) => string | undefined;
  },
  confirm: boolean,
): Promise<PlanRunResult> => {
  const result: PlanRunResult = { saved: [], failures: [], confirmed: 0 };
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
        message: messages.erpWoPlanning.runner.splitSourceFirst,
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
        errors: error.kind === 'http' && error.lineShift !== undefined ? errors : {},
        message,
        error,
      });
    }
  }
  return result;
};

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
