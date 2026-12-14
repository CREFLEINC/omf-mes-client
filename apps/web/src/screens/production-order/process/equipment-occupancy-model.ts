import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { PLANT_UTC_OFFSET } from '../../../patterns/plant-time';

export type EquipmentAllocation = components['schemas']['WorkOrder'];
const releasedStatuses = new Set(['CANCELLED', 'CLOSED', 'COMPLETED']);

export const allocationInstant = (value: string | null | undefined): number => {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return NaN;
  return Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/.test(value) ? value : value + PLANT_UTC_OFFSET);
};
export const validAllocationWindow = (start: string, end: string): boolean =>
  allocationInstant(start) < allocationInstant(end);

export const activeEquipmentAllocations = (
  rows: readonly EquipmentAllocation[],
  selfId: number,
): EquipmentAllocation[] =>
  rows.filter((row) => row.workOrderId !== selfId && !releasedStatuses.has(row.statusCode));
export const allocationOverlap = (row: EquipmentAllocation, start: string, end: string) => {
  const from = Math.max(allocationInstant(row.plannedStartAt), allocationInstant(start));
  const to = Math.min(allocationInstant(row.plannedEndAt), allocationInstant(end));
  return from < to
    ? {
        start: new Date(from).toISOString(),
        end: new Date(to).toISOString(),
        minutes: (to - from) / 60000,
      }
    : null;
};
export const allocationReview = (
  rows: readonly EquipmentAllocation[],
  start: string,
  end: string,
) => ({
  conflicts: rows.filter((row) => allocationOverlap(row, start, end) !== null),
  unknown: rows.filter(
    (row) => !validAllocationWindow(row.plannedStartAt ?? '', row.plannedEndAt ?? ''),
  ),
});
export const allocationStatus = (
  rows: readonly EquipmentAllocation[],
  start: string,
  end: string,
): string => {
  const words = messages.erpWorkOrderFlow.process.allocation;
  if (!validAllocationWindow(start, end)) return words.checkPlanTime;
  const { conflicts, unknown } = allocationReview(rows, start, end);
  return (
    [
      conflicts.length ? words.overlap(conflicts.length) : '',
      unknown.length ? words.unregistered(unknown.length) : '',
    ]
      .filter(Boolean)
      .join(' · ') || words.clear
  );
};
export const allocationClearLabel = (): string =>
  messages.erpWorkOrderFlow.process.allocation.clear;
