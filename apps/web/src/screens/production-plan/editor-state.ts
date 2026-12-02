import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import {
  buildProductionPlanCreate,
  buildProductionPlanUpdate,
  validateProductionPlanDraft,
  type ProductionPlanCreateContext,
  type ProductionPlanDraft,
  type ProductionPlanDraftErrors,
  type ProductionPlanDraftField,
  type ProductionPlanUpdateBaseline,
} from './editor-model';
import type { ProductionPlanFact } from './types';

type ProductionPlanCreate = components['schemas']['ProductionPlanCreate'];
type ProductionPlanUpdate = components['schemas']['ProductionPlanUpdate'];

/** 생산계획 편집 줄 하나(처리 화면 생산계획 단계). */
export interface ProductionPlanEditorRow {
  key: string;
  displayNo: number;
  planNo: string | null;
  statusCode: string;
  confirmed: boolean;
  isPending: boolean;
  draft: ProductionPlanDraft;
  errors: ProductionPlanDraftErrors;
}

export interface ProductionPlanEditorStateRow extends ProductionPlanEditorRow {
  productionPlanId: number | null;
  /** 분할 원본 저장이 실패하면 새 분할 행 생성도 멈춘다. 서버 저장 필드는 아니다. */
  splitSourceKey?: string;
  baseline: ProductionPlanUpdateBaseline | null;
  /**
   * 이 줄을 편집 세션에 불러온 시점의 판(`versionNo`). 고친 줄은 다시 조회해도 이 값을 그대로 두므로,
   * 그사이 서버가 바뀌었으면 저장이 409로 돌아온다(낙관적 잠금).
   */
  versionNo: number | null;
  isDirty: boolean;
  /** 저장된 줄의 서버 표준 C/T · 기준 수량(서버 #1221). 라인 · Routing 을 고치기 전까지 예상 소요시간이 쓴다. */
  savedCycle?: { seconds: number; qty: number } | null;
}

export interface NewProductionPlanDefaults {
  planDateSourceCode?: 'SYSTEM' | 'USER';
  planDate: string;
  plannedQty: string;
  bomId: string;
  routingId: string;
  plannedLineId?: string;
  plannedShiftId?: string;
}

export type ProductionPlanRowCommand =
  | { kind: 'create'; body: ProductionPlanCreate }
  | { kind: 'update'; productionPlanId: number; body: ProductionPlanUpdate }
  | { kind: 'none' };

export type ProductionPlanRowPreparation =
  | { ok: true; command: ProductionPlanRowCommand }
  | { ok: false; errors: ProductionPlanDraftErrors };

export const draftFromProductionPlan = (plan: ProductionPlanFact): ProductionPlanDraft => ({
  planDate: plan.planDate,
  ...(plan.planDateSourceCode ? { planDateSourceCode: plan.planDateSourceCode } : {}),
  plannedQty: String(plan.plannedQty),
  bomId: String(plan.bomId),
  routingId: String(plan.routingId),
  plannedLineId: plan.plannedLineId === null ? '' : String(plan.plannedLineId),
  plannedShiftId: plan.plannedShiftId === null ? '' : String(plan.plannedShiftId),
  remarks: plan.remarks ?? '',
});

const baselineFromProductionPlan = (plan: ProductionPlanFact): ProductionPlanUpdateBaseline => ({
  planDate: plan.planDate,
  plannedQty: plan.plannedQty,
  bomId: plan.bomId,
  routingId: plan.routingId,
  plannedLineId: plan.plannedLineId,
  plannedShiftId: plan.plannedShiftId,
  remarks: plan.remarks,
});

const rowFromProductionPlan = (
  plan: ProductionPlanFact,
  displayNo: number,
): ProductionPlanEditorStateRow => ({
  key: `plan-${String(plan.productionPlanId)}`,
  displayNo,
  productionPlanId: plan.productionPlanId,
  planNo: plan.planNo,
  statusCode: plan.statusCode,
  confirmed: plan.confirmedAt !== null,
  isPending: false,
  isDirty: false,
  draft: draftFromProductionPlan(plan),
  baseline: baselineFromProductionPlan(plan),
  versionNo: plan.versionNo,
  errors: {},
  ...(plan.standardCycle !== undefined ? { savedCycle: plan.standardCycle } : {}),
});

/**
 * 저장된 줄의 서버 표준 C/T · 기준 수량(서버 #1221 — 금형 공정은 기본 금형의 사용 캐비티 수).
 * 라인이나 Routing 을 고치면 서버 값이 맞지 않으므로 `undefined` — 화면이 받은 Routing 값으로 돌아간다.
 */
export const savedCycleOf = (
  row: ProductionPlanEditorStateRow,
): { seconds: number; qty: number } | null | undefined => {
  if (row.savedCycle === undefined || row.baseline === null) return undefined;
  const { routingId, plannedLineId } = row.baseline;
  return row.draft.routingId === String(routingId) &&
    row.draft.plannedLineId === (plannedLineId === null ? '' : String(plannedLineId))
    ? row.savedCycle
    : undefined;
};

export const reconcileProductionPlanRows = (
  current: ProductionPlanEditorStateRow[],
  plans: readonly ProductionPlanFact[],
): ProductionPlanEditorStateRow[] => {
  const previousById = new Map(
    current.flatMap((row) =>
      row.productionPlanId === null ? [] : ([[row.productionPlanId, row]] as const),
    ),
  );
  const reserved = new Set(current.map((row) => row.displayNo));
  let candidate = 1;
  const nextDisplayNo = () => {
    while (reserved.has(candidate)) candidate += 1;
    reserved.add(candidate);
    return candidate;
  };
  const serverRows = plans.map((plan) => {
    const previous = previousById.get(plan.productionPlanId);
    const displayNo = previous?.displayNo ?? nextDisplayNo();
    if (
      previous !== undefined &&
      (previous.isDirty || previous.isPending) &&
      plan.confirmedAt === null
    ) {
      return { ...previous, planNo: plan.planNo, statusCode: plan.statusCode };
    }
    return rowFromProductionPlan(plan, displayNo);
  });
  return [...serverRows, ...current.filter((row) => row.productionPlanId === null)];
};

export const appendProductionPlanRow = (
  current: ProductionPlanEditorStateRow[],
  key: string,
  defaults: NewProductionPlanDefaults,
): ProductionPlanEditorStateRow[] => [
  ...current,
  {
    key,
    displayNo: Math.max(0, ...current.map((row) => row.displayNo)) + 1,
    productionPlanId: null,
    planNo: null,
    statusCode: messages.productionPlan.editor.newStatus,
    confirmed: false,
    isPending: false,
    isDirty: true,
    draft: {
      planDate: defaults.planDate,
      ...(defaults.planDateSourceCode ? { planDateSourceCode: defaults.planDateSourceCode } : {}),
      plannedQty: defaults.plannedQty,
      bomId: defaults.bomId,
      routingId: defaults.routingId,
      plannedLineId: defaults.plannedLineId ?? '',
      plannedShiftId: defaults.plannedShiftId ?? '',
      remarks: '',
    },
    baseline: null,
    versionNo: null,
    errors: {},
  },
];

export const changeProductionPlanRow = (
  current: ProductionPlanEditorStateRow[],
  key: string,
  field: ProductionPlanDraftField,
  value: string,
): ProductionPlanEditorStateRow[] =>
  current.map((row) => {
    if (row.key !== key) return row;
    const errors = { ...row.errors };
    delete errors[field];
    const draft = {
      ...row.draft,
      [field]: value,
      ...(field === 'planDate' &&
      value !== row.draft.planDate &&
      row.draft.planDateSourceCode !== undefined
        ? { planDateSourceCode: 'USER' as const }
        : {}),
    } as ProductionPlanDraft;
    const update = row.baseline === null ? null : buildProductionPlanUpdate(draft, row.baseline);
    const isDirty = update === null || !update.ok || Object.keys(update.body).length > 0;
    return { ...row, draft, errors, isDirty };
  });

export const markProductionPlanRowPending = (
  current: ProductionPlanEditorStateRow[],
  key: string,
  isPending: boolean,
): ProductionPlanEditorStateRow[] =>
  current.map((row) => (row.key === key ? { ...row, isPending } : row));

export const setProductionPlanRowErrors = (
  current: ProductionPlanEditorStateRow[],
  key: string,
  errors: ProductionPlanDraftErrors,
): ProductionPlanEditorStateRow[] =>
  current.map((row) => (row.key === key ? { ...row, errors } : row));

export const removeProductionPlanRow = (
  current: ProductionPlanEditorStateRow[],
  key: string,
): ProductionPlanEditorStateRow[] => current.filter((row) => row.key !== key);

export const settleProductionPlanRow = (
  current: ProductionPlanEditorStateRow[],
  key: string,
  plan: ProductionPlanFact,
): ProductionPlanEditorStateRow[] =>
  current.map((row) => (row.key === key ? rowFromProductionPlan(plan, row.displayNo) : row));

export const prepareProductionPlanRow = (
  row: ProductionPlanEditorStateRow,
  context: ProductionPlanCreateContext,
): ProductionPlanRowPreparation => {
  const errors = validateProductionPlanDraft(row.draft);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  if (row.productionPlanId === null) {
    const result = buildProductionPlanCreate(row.draft, context);
    return result.ok ? { ok: true, command: { kind: 'create', body: result.body } } : result;
  }
  if (row.baseline === null) throw new Error('기존 생산계획 행에는 기준값이 필요합니다.');
  const result = buildProductionPlanUpdate(row.draft, row.baseline);
  if (!result.ok) return result;
  return {
    ok: true,
    command:
      Object.keys(result.body).length === 0
        ? { kind: 'none' }
        : { kind: 'update', productionPlanId: row.productionPlanId, body: result.body },
  };
};
