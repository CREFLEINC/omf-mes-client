import type { ApiError, PlanPostponeMove, PlanPostponePreview } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

const t = messages.erpWoPlanning.postpone;

export const POSTPONE_REASON_MAX = 500;

export const parseWorkingDays = (text: string): number | null => {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const days = Number(trimmed);
  return days >= 1 && days <= 30 ? days : null;
};

export const moveChecks = (move: PlanPostponeMove): string =>
  [
    ...(move.dueDateExceeded ? [t.dueExceeded] : []),
    ...(move.materialIssued ? [t.materialIssued] : []),
  ].join(', ');

export const canPostpone = (
  preview: PlanPostponePreview | null,
  previewedDays: number | null,
  daysText: string,
  reason: string,
): boolean =>
  preview !== null &&
  previewedDays !== null &&
  previewedDays === parseWorkingDays(daysText) &&
  preview.blockers.length === 0 &&
  preview.plans.length > 0 &&
  reason.trim() !== '' &&
  reason.length <= POSTPONE_REASON_MAX;

export const postponeBody = (preview: PlanPostponePreview, reason: string) => ({
  workingDays: preview.workingDays,
  reason: reason.trim(),
  plans: preview.plans.map(({ productionPlanId, versionNo }) => ({ productionPlanId, versionNo })),
});

export const isVersionConflict = (error: ApiError): boolean =>
  error.kind === 'conflict' && error.code === 'VERSION_CONFLICT';

export const keepsIdempotencyKey = (error: ApiError): boolean =>
  error.kind === 'network' || (error.kind === 'conflict' && error.cause === 'workerLease');

export const canOfferPostpone = (row: {
  productionPlanId: number | null;
  statusCode: string;
  isDirty: boolean;
  draft: { plannedLineId: string; plannedShiftId: string };
}): boolean =>
  row.productionPlanId !== null &&
  !row.isDirty &&
  (row.statusCode === 'DRAFT' || row.statusCode === 'CONFIRMED') &&
  row.draft.plannedLineId !== '' &&
  row.draft.plannedShiftId !== '';
