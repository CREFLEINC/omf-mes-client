import type { StatusWord } from '../../patterns/status-words';
import type {
  InboundLotProgress,
  InboundScheduleLine,
  IssuedLotProgress,
  InboundStageCode,
  InboundStageCounts,
  InboundStageGroup,
} from './types';

export const STAGE_GROUPS: readonly InboundStageGroup[] = [
  'LABEL',
  'INSPECTION',
  'HELD',
  'RECEIPT',
  'PUTAWAY',
];

const GROUP_OF: Record<InboundStageCode, InboundStageGroup | null> = {
  LABEL_PENDING: 'LABEL',
  INSPECTION_REQUIRED: 'INSPECTION',
  INSPECTION_REQUESTED: 'INSPECTION',
  INSPECTION_IN_PROGRESS: 'INSPECTION',
  INSPECTION_HELD: 'HELD',
  RECEIPT_READY: 'RECEIPT',
  PUTAWAY_PENDING: 'PUTAWAY',
  PUTAWAY_TEMPORARY: 'PUTAWAY',
  COMPLETED: null,
  CANCELLED: null,
};

export const isStageCode = (code: string): code is InboundStageCode => code in GROUP_OF;

export const isStageGroup = (value: string): value is InboundStageGroup =>
  (STAGE_GROUPS as readonly string[]).includes(value);

export const stageGroupOf = (code: string): InboundStageGroup | null =>
  isStageCode(code) ? GROUP_OF[code] : null;

export type StageTone = 'idle' | 'info' | 'success' | 'error' | 'warning';

const TONE_OF: Record<InboundStageCode, StageTone> = {
  LABEL_PENDING: 'idle',
  INSPECTION_REQUIRED: 'warning',
  INSPECTION_REQUESTED: 'warning',
  INSPECTION_IN_PROGRESS: 'warning',
  INSPECTION_HELD: 'error',
  RECEIPT_READY: 'info',
  PUTAWAY_PENDING: 'idle',
  PUTAWAY_TEMPORARY: 'idle',
  COMPLETED: 'success',
  CANCELLED: 'idle',
};

export const stageTone = (code: string): StageTone => (isStageCode(code) ? TONE_OF[code] : 'idle');

const GROUP_TONE: Record<InboundStageGroup, StageTone> = {
  LABEL: 'idle',
  INSPECTION: 'warning',
  HELD: 'error',
  RECEIPT: 'info',
  PUTAWAY: 'idle',
};

export const stageGroupTone = (group: InboundStageGroup): StageTone => GROUP_TONE[group];

export const STAGE_WORDS: Record<InboundStageCode, StatusWord> = {
  LABEL_PENDING: 'Label',
  INSPECTION_REQUIRED: 'Open',
  INSPECTION_REQUESTED: 'Wait',
  INSPECTION_IN_PROGRESS: 'In QC',
  INSPECTION_HELD: 'Hold',
  RECEIPT_READY: 'Stock',
  PUTAWAY_PENDING: 'Putaway',
  PUTAWAY_TEMPORARY: 'Temp',
  COMPLETED: 'Done',
  CANCELLED: 'Canceled',
};

export const stageWord = (code: string): string => (isStageCode(code) ? STAGE_WORDS[code] : code);

export const STAGE_GROUP_WORDS: Record<InboundStageGroup, StatusWord> = {
  LABEL: 'Label',
  INSPECTION: 'Wait',
  HELD: 'Hold',
  RECEIPT: 'Stock',
  PUTAWAY: 'Putaway',
};

export const presentGroups = (counts: InboundStageCounts): InboundStageGroup[] =>
  STAGE_GROUPS.filter((group) => (counts[group] ?? 0) > 0);

export const chipGroups = (
  counts: InboundStageCounts,
  active: InboundStageGroup | '',
): InboundStageGroup[] =>
  STAGE_GROUPS.filter((group) => (counts[group] ?? 0) > 0 || group === active);

export interface StageLead {
  group: InboundStageGroup;
  count: number;
  others: number;
}

export const stageLead = (counts: InboundStageCounts): StageLead | null => {
  const groups = presentGroups(counts);
  const first = groups[0];

  if (first === undefined) return null;

  return { group: first, count: counts[first] ?? 0, others: groups.length - 1 };
};

export const hasLot = (lot: InboundLotProgress): lot is IssuedLotProgress =>
  lot.lotId !== null && lot.lotNo !== null;

export const progressByLine = (
  items: readonly InboundLotProgress[],
): ReadonlyMap<number, InboundLotProgress[]> => {
  const byLine = new Map<number, InboundLotProgress[]>();

  for (const item of items) {
    const bucket = byLine.get(item.purchaseOrderLineId) ?? [];
    bucket.push(item);
    byLine.set(item.purchaseOrderLineId, bucket);
  }

  for (const bucket of byLine.values()) {
    bucket.sort(
      (left, right) =>
        left.receiptDatetime.localeCompare(right.receiptDatetime) ||
        (left.lotNo ?? '').localeCompare(right.lotNo ?? '') ||
        left.inboundReceiptLineId - right.inboundReceiptLineId,
    );
  }

  return byLine;
};

export type LineTableRow =
  | { kind: 'line'; line: InboundScheduleLine; lots: InboundLotProgress[]; isExpanded: boolean }
  | { kind: 'lot'; line: InboundScheduleLine; lot: InboundLotProgress; isLast: boolean };

const NO_LOTS: InboundLotProgress[] = [];

export const toLineTableRows = (
  lines: readonly InboundScheduleLine[],
  lots: ReadonlyMap<number, InboundLotProgress[]> | undefined,
  collapsed: ReadonlySet<number>,
): LineTableRow[] =>
  lines.flatMap((line): LineTableRow[] => {
    const own = lots?.get(line.purchaseOrderLineId) ?? NO_LOTS;
    const isExpanded = own.length > 0 && !collapsed.has(line.purchaseOrderLineId);

    return [
      { kind: 'line', line, lots: own, isExpanded },
      ...(isExpanded
        ? own.map((lot, index): LineTableRow => ({
            kind: 'lot',
            line,
            lot,
            isLast: index === own.length - 1,
          }))
        : []),
    ];
  });

export const lineTableRowId = (row: LineTableRow): string =>
  row.kind === 'line'
    ? String(row.line.purchaseOrderLineId)
    : row.lot.lotId === null
      ? `${String(row.line.purchaseOrderLineId)}:receipt-line:${String(row.lot.inboundReceiptLineId)}`
      : `${String(row.line.purchaseOrderLineId)}:lot:${String(row.lot.lotId)}`;

export const linesWithLots = (
  lines: readonly InboundScheduleLine[],
  lots: ReadonlyMap<number, InboundLotProgress[]> | undefined,
): number[] =>
  lines
    .filter((line) => (lots?.get(line.purchaseOrderLineId)?.length ?? 0) > 0)
    .map((line) => line.purchaseOrderLineId);

export const isMigratedInboundLot = (inboundLotNo: string): boolean =>
  inboundLotNo.startsWith('IL-MIG-');

export const lotRowQtyOf = (lot: {
  inboundLotNo?: string | null;
  allocatedQty: number;
  receivedQty: number;
}): number =>
  lot.inboundLotNo != null && !isMigratedInboundLot(lot.inboundLotNo)
    ? lot.receivedQty
    : lot.allocatedQty;
