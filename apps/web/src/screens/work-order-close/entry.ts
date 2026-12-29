import type { WorkOrderCloseFilterValues } from './filter-bar';

const WORK_ORDER_CLOSE_PATH = '/production/work-order-close';
const ENTRY_STATUS_FILTER = 'IN_PROGRESS,SUSPENDED,CLOSED';
const KEYS = { workOrderId: 'workOrderId', day: 'day', item: 'item' } as const;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ID_PATTERN = /^[1-9]\d*$/;

export interface WorkOrderCloseEntry {
  workOrderId: number;
  filters: WorkOrderCloseFilterValues;
}

export interface WorkOrderCloseEntryTarget {
  workOrderId: number;
  plannedStartAt?: string;
  itemCode: string;
}

const pad = (value: number): string => String(value).padStart(2, '0');

const localDayOf = (instant: string | undefined): string => {
  if (instant === undefined) return '';
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) return '';

  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export const workOrderCloseEntryHref = (target: WorkOrderCloseEntryTarget): string => {
  const params = new URLSearchParams({ [KEYS.workOrderId]: String(target.workOrderId) });
  const day = localDayOf(target.plannedStartAt);
  if (day !== '') params.set(KEYS.day, day);
  if (target.itemCode.trim() !== '') params.set(KEYS.item, target.itemCode.trim());

  return `${WORK_ORDER_CLOSE_PATH}?${params.toString()}`;
};

export const readWorkOrderCloseEntry = (params: URLSearchParams): WorkOrderCloseEntry | null => {
  const idText = params.get(KEYS.workOrderId)?.trim() ?? '';
  if (!ID_PATTERN.test(idText) || !Number.isSafeInteger(Number(idText))) return null;

  const dayText = params.get(KEYS.day)?.trim() ?? '';
  const day = DAY_PATTERN.test(dayText) ? dayText : '';

  return {
    workOrderId: Number(idText),
    filters: {
      productionOrderId: '',
      itemQ: params.get(KEYS.item)?.trim() ?? '',
      plannedStartFrom: day,
      plannedStartTo: day,
      statusCode: ENTRY_STATUS_FILTER,
      judgmentCode: '',
      needsCheckOnly: false,
    },
  };
};

export const withoutWorkOrderCloseEntry = (params: URLSearchParams): URLSearchParams => {
  const next = new URLSearchParams(params);
  for (const key of Object.values(KEYS)) next.delete(key);

  return next;
};
