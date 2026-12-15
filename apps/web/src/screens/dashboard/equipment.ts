import type {
  DashboardEquipment,
  DashboardEquipmentItem,
  DashboardEquipmentStatusCode,
} from '@omf-mes/api-client';

import { activeLocale, messages } from '@omf-mes/i18n';

import type { SelectOption } from './types';

/** 대시보드 응답은 코드값 이름을 한국어로만 준다. 베트남어 화면은 코드로 번역표를 찾는다(omf-all-around#501). */
const codeLabel = (group: string, code: string | null, name: string | null): string | null =>
  activeLocale() === 'ko' || code === null
    ? name
    : (messages.codeValueNames[group]?.[code] ?? name);

export const EQUIPMENT_STATUS_ORDER: readonly DashboardEquipmentStatusCode[] = [
  'RUNNING',
  'STOPPED',
  'WAITING',
  'CHANGEOVER',
  'IDLE',
];

export interface EquipmentItemView {
  equipmentId: number;
  equipmentCode: string;
  equipmentName: string;
  tonnage: string | null;
  productionLineId: number | null;
  productionLineName: string | null;
  statusCode: DashboardEquipmentStatusCode;
  statusSince: string | null;
  reasonName: string | null;
  elapsedMinutes: number | null;
  todayTotalQty: number;
  todayNgQty: number;
  defectRate: number | null;
  standardCycleTimeSec: number | null;
  currentWorkOrderNo: string | null;
  currentItemCode: string | null;
  currentItemName: string | null;
}

export interface EquipmentStatusCountView {
  statusCode: DashboardEquipmentStatusCode;
  count: number;
}

export interface EquipmentView {
  asOf: string;
  statusCounts: EquipmentStatusCountView[];
  totalCount: number;
  items: EquipmentItemView[];
}

const parseInstant = (value: string): number | null => {
  const time = Date.parse(value);

  return Number.isNaN(time) ? null : time;
};

export const elapsedMinutesOf = (since: string | null, asOf: string): number | null => {
  if (since === null) return null;

  const start = parseInstant(since);
  const end = parseInstant(asOf);
  if (start === null || end === null || end < start) return null;

  return Math.floor((end - start) / 60_000);
};

const toItemView = (source: DashboardEquipmentItem, asOf: string): EquipmentItemView => ({
  equipmentId: source.equipmentId,
  equipmentCode: source.equipmentCode,
  equipmentName: source.equipmentName,
  tonnage: codeLabel('EQUIPMENT_TYPE', source.equipmentTypeCode, source.equipmentTypeName),
  productionLineId: source.productionLineId,
  productionLineName: source.productionLineName,
  statusCode: source.statusCode,
  statusSince: source.statusSince,
  reasonName: codeLabel('DOWNTIME_REASON', source.statusReasonCode, source.statusReasonName),
  elapsedMinutes: elapsedMinutesOf(source.statusSince, asOf),
  todayTotalQty: source.todayTotalQty,
  todayNgQty: source.todayNgQty,
  defectRate: source.defectRate,
  standardCycleTimeSec: source.standardCycleTimeSec,
  currentWorkOrderNo: source.currentWorkOrderNo,
  currentItemCode: source.currentItemCode,
  currentItemName: source.currentItemName,
});

export const toEquipmentView = (source: DashboardEquipment | undefined): EquipmentView | null => {
  if (source === undefined) return null;

  const statusCounts = EQUIPMENT_STATUS_ORDER.map((statusCode) => ({
    statusCode,
    count: source.statusCounts[statusCode],
  }));

  return {
    asOf: source.asOf,
    statusCounts,
    totalCount: statusCounts.reduce((sum, entry) => sum + entry.count, 0),
    items: source.items.map((item) => toItemView(item, source.asOf)),
  };
};

export const EQUIPMENT_TILE_PREVIEW_COUNT = 8;

export const BOARD_STATUS_PRIORITY: readonly DashboardEquipmentStatusCode[] = [
  'STOPPED',
  'WAITING',
  'CHANGEOVER',
  'IDLE',
  'RUNNING',
];

const codeCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export const compareEquipmentCode = (a: string, b: string): number => codeCollator.compare(a, b);

export const sortForBoard = (items: readonly EquipmentItemView[]): EquipmentItemView[] =>
  [...items].sort(
    (a, b) =>
      BOARD_STATUS_PRIORITY.indexOf(a.statusCode) - BOARD_STATUS_PRIORITY.indexOf(b.statusCode) ||
      codeCollator.compare(a.equipmentCode, b.equipmentCode),
  );

export const ALL_LINES = '';

export const toLineOptions = (items: readonly EquipmentItemView[]): SelectOption[] => {
  const lines = new Map<number, string>();
  for (const item of items) {
    if (item.productionLineId !== null && !lines.has(item.productionLineId)) {
      lines.set(item.productionLineId, item.productionLineName ?? String(item.productionLineId));
    }
  }

  const nameCount = new Map<string, number>();
  for (const name of lines.values()) nameCount.set(name, (nameCount.get(name) ?? 0) + 1);

  return [...lines.entries()]
    .sort(([idA, a], [idB, b]) => a.localeCompare(b) || idA - idB)
    .map(([id, name]) => ({
      value: String(id),
      label: (nameCount.get(name) ?? 0) > 1 ? `${name} · ${String(id)}` : name,
    }));
};

export const filterByLine = (
  items: readonly EquipmentItemView[],
  line: string,
): EquipmentItemView[] =>
  line === ALL_LINES ? [...items] : items.filter((item) => String(item.productionLineId) === line);

export const effectiveLine = (options: readonly SelectOption[], line: string): string =>
  options.some((option) => option.value === line) ? line : ALL_LINES;

export const toStoppedItems = (items: readonly EquipmentItemView[]): EquipmentItemView[] =>
  items
    .filter((item) => item.statusCode !== 'RUNNING')
    .sort((a, b) => (b.elapsedMinutes ?? -1) - (a.elapsedMinutes ?? -1));
