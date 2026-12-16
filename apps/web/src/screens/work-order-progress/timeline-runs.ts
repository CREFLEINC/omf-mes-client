import { CANCELLED_STATUS } from './filters';
import { qtyText, rateText, type WorkOrderRow } from './row-view';

export interface TimelineRun {
  rows: readonly [WorkOrderRow, ...WorkOrderRow[]];
  lead: WorkOrderRow;
  isMerged: boolean;
  isDelayed: boolean;
  shiftIdTexts: string[];
  orderQtyText: string;
  defectQtyText: string;
  achievementRateText: string;
  lastEndRow: WorkOrderRow | null;
}

const RUNNING_STATUSES = new Set(['IN_PROGRESS', 'SUSPENDED']);

const stationKey = (row: WorkOrderRow): string | null => {
  if (row.statusCode === CANCELLED_STATUS || row.plannedStartAt === undefined) return null;
  if (row.productionLineIdText === null && row.plannedEquipmentIdText === null) return null;

  return `${row.productionLineIdText ?? ''}/${row.plannedEquipmentIdText ?? ''}`;
};

const productKey = (row: WorkOrderRow): string =>
  `${row.itemIdText}/${row.processKey}/${row.workOrderTypeCode}`;

const sumOf = (values: readonly (number | null)[]): number | undefined => {
  const known = values.filter((value): value is number => value !== null);

  return known.length === 0 ? undefined : known.reduce((total, value) => total + value, 0);
};

const endMs = (row: WorkOrderRow): number | null => {
  if (row.plannedEndAt === undefined || row.plannedEndAt === '') return null;

  const parsed = Date.parse(row.plannedEndAt);
  return Number.isNaN(parsed) ? null : parsed;
};

const lastEndRowOf = (rows: readonly WorkOrderRow[]): WorkOrderRow | null =>
  rows.reduce<WorkOrderRow | null>((latest, row) => {
    const end = endMs(row);
    if (end === null) return latest;

    return latest === null || end >= (endMs(latest) ?? end) ? row : latest;
  }, null);

const toRun = (rows: readonly [WorkOrderRow, ...WorkOrderRow[]]): TimelineRun => {
  const [first] = rows;
  const lead =
    rows.find((row) => RUNNING_STATUSES.has(row.statusCode)) ??
    rows.find((row) => !row.isFinished) ??
    rows[rows.length - 1] ??
    first;
  const shiftIdTexts = [
    ...new Set(rows.flatMap((row) => (row.shiftIdText == null ? [] : [row.shiftIdText]))),
  ];
  const isDelayed = rows.some((row) => row.delay === 'delayed');
  const lastEndRow = lastEndRowOf(rows);

  if (rows.length === 1) {
    return {
      rows,
      lead,
      isMerged: false,
      isDelayed,
      shiftIdTexts,
      orderQtyText: first.orderQtyText,
      defectQtyText: first.defectQtyText,
      achievementRateText: first.achievementRateText,
      lastEndRow,
    };
  }

  const orderQty = sumOf(rows.map((row) => row.orderQty)) ?? 0;
  const goodQty = sumOf(rows.map((row) => row.goodQty));

  return {
    rows,
    lead,
    isMerged: true,
    isDelayed,
    shiftIdTexts,
    orderQtyText: qtyText(orderQty),
    defectQtyText: qtyText(sumOf(rows.map((row) => row.defectQty))),
    achievementRateText: rateText(
      goodQty === undefined || orderQty === 0 ? undefined : goodQty / orderQty,
    ),
    lastEndRow,
  };
};

export const toTimelineRuns = (rowsByPlannedStart: readonly WorkOrderRow[]): TimelineRun[] => {
  const groups: WorkOrderRow[][] = [];
  const openByStation = new Map<string, WorkOrderRow[]>();

  for (const row of rowsByPlannedStart) {
    const station = stationKey(row);
    const open = station === null ? undefined : openByStation.get(station);
    const openFirst = open?.[0];

    if (
      open !== undefined &&
      openFirst !== undefined &&
      productKey(openFirst) === productKey(row)
    ) {
      open.push(row);
      continue;
    }

    const group = [row];
    groups.push(group);
    if (station !== null) openByStation.set(station, group);
  }

  return groups.flatMap((group) => {
    const [first, ...rest] = group;
    return first === undefined ? [] : [toRun([first, ...rest])];
  });
};
