import type {
  DashboardEquipment,
  DashboardEquipmentItem,
  DashboardEquipmentStatusCode,
} from '@omf-mes/api-client';

import { activeLocale, messages } from '@omf-mes/i18n';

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

const codeCollator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export const compareEquipmentCode = (a: string, b: string): number => codeCollator.compare(a, b);

export interface EquipmentCell {
  item: EquipmentItemView;
  label: string;
}

export interface EquipmentGroup {
  key: string;
  name: string | null;
  cells: EquipmentCell[];
}

export const equipmentNameOf = (item: EquipmentItemView): string =>
  item.equipmentName.trim() || item.equipmentCode;

export const extraTypeOf = (item: EquipmentItemView): string | null =>
  item.tonnage === null || item.tonnage === '' || equipmentNameOf(item).includes(item.tonnage)
    ? null
    : item.tonnage;

const sharedPrefixOf = (names: readonly string[]): string => {
  const [first = ''] = names;
  const prefix = first.slice(0, first.indexOf(' ') + 1);

  return names.every((name) => name.startsWith(prefix)) ? prefix : '';
};

export const toEquipmentGroups = (items: readonly EquipmentItemView[]): EquipmentGroup[] => {
  const byType = new Map<string, EquipmentItemView[]>();
  for (const item of items) {
    const key = item.tonnage ?? '';
    byType.set(key, [...(byType.get(key) ?? []), item]);
  }

  return [...byType.entries()]
    .sort(([, a], [, b]) => b.length - a.length)
    .map(([key, members]) => {
      const prefix = sharedPrefixOf(members.map(equipmentNameOf));

      return {
        key,
        name: key === '' ? null : key,
        cells: members
          .map((item) => ({ item, label: equipmentNameOf(item).slice(prefix.length).trim() }))
          .sort(
            (a, b) =>
              codeCollator.compare(a.label, b.label) ||
              codeCollator.compare(a.item.equipmentCode, b.item.equipmentCode),
          ),
      };
    });
};

export const toStoppedItems = (items: readonly EquipmentItemView[]): EquipmentItemView[] =>
  items
    .filter((item) => item.statusCode !== 'RUNNING')
    .sort((a, b) => (b.elapsedMinutes ?? -1) - (a.elapsedMinutes ?? -1));
