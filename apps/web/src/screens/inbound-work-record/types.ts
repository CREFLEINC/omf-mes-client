import type { ChipStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { toPlantDateTimeParts } from '../../patterns/plant-time';
import type { StatusWord } from '../../patterns/status-words';
import type {
  Allocation,
  Candidate,
  FinalizeBlocker,
  MaterialLot,
  WorkRecordLot,
} from './forward-contract';

const t = messages.inboundWorkRecord;

export const VIEWS = ['ready', 'prog', 'final'] as const;
export type View = (typeof VIEWS)[number];

export const parseView = (value: string | null): View =>
  VIEWS.find((view) => view === value) ?? 'ready';

export const viewOf = (lot: Pick<WorkRecordLot, 'statusCode' | 'finalizable'>): View => {
  if (lot.statusCode === 'FINALIZED') return 'final';
  return lot.finalizable ? 'ready' : 'prog';
};

const qtyFormatter = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });

export const formatQty = (value: number): string => qtyFormatter.format(value);

export const formatAt = (value: string | null | undefined): string | null => {
  const parts = toPlantDateTimeParts(value);
  if (parts === null) return null;
  return `${parts.date.slice(5)} ${parts.time.slice(0, 5)}`;
};

export const shortDate = (value: string): string => value.slice(5, 10);

export const lineLabel = (line: Pick<Allocation, 'purchaseOrderNo' | 'lineNo'>): string => {
  const tail = line.purchaseOrderNo.split('-').pop() ?? line.purchaseOrderNo;
  return `${tail}/${String(line.lineNo)}`;
};

export const blockerText = (blocker: FinalizeBlocker): string =>
  t.blockers[blocker.code](blocker.lotNos.length);

export const blockersText = (blockers: readonly FinalizeBlocker[] | undefined): string | null =>
  blockers === undefined || blockers.length === 0
    ? null
    : blockers.map(blockerText).join(t.list.separator);

const BLOCKER_WORDS: Partial<Record<FinalizeBlocker['code'], StatusWord>> = {
  IQC_IN_PROGRESS: 'Active',
  DISPOSITION_IN_PROGRESS: 'Active',
  RECEIPT_CANCEL_PENDING: 'Cxl Req',
};

const blockerWord = (blocker: FinalizeBlocker): string => {
  const word = BLOCKER_WORDS[blocker.code];
  return word === undefined ? blockerText(blocker) : `${word} ${String(blocker.lotNos.length)}`;
};

export const reasonWord = (lot: Pick<WorkRecordLot, 'statusCode' | 'finalizeBlockers'>): string => {
  if (lot.statusCode === 'RECEIVING') return t.list.receiving;
  const blockers = lot.finalizeBlockers;
  return blockers === undefined || blockers.length === 0
    ? t.list.blockedUnknown
    : blockers.map(blockerWord).join(t.list.separator);
};

export const reasonOf = (
  lot: Pick<WorkRecordLot, 'statusCode' | 'finalizeBlockers'>,
  blockers?: readonly FinalizeBlocker[],
): string => {
  if (lot.statusCode === 'RECEIVING') return t.list.receiving;
  return blockersText(blockers ?? lot.finalizeBlockers) ?? t.list.blockedUnknown;
};

export const materialLotStatus = (
  lot: MaterialLot,
  inboundStatus: WorkRecordLot['statusCode'],
  blockers: readonly FinalizeBlocker[] = [],
): { label: string; status: ChipStatus } => {
  const s = t.detail.lotStatus;
  if (lot.dispositionStatusCode === 'RETURNED') return { label: s.returned, status: 'idle' };
  if (lot.dispositionStatusCode === 'DISPOSED') return { label: s.disposed, status: 'idle' };
  if (
    blockers.some(
      (blocker) => blocker.code === 'RECEIPT_CANCEL_PENDING' && blocker.lotNos.includes(lot.lotNo),
    )
  )
    return { label: s.receiptCancelPending, status: 'warning' };
  if (lot.goodsReceived === true) return { label: s.received, status: 'success' };
  if (lot.dispositionStatusCode === 'IN_PROGRESS')
    return { label: s.dispositionInProgress, status: 'warning' };
  if (lot.statusCode === 'INSPECTION_PENDING')
    return inboundStatus === 'RECEIVING'
      ? { label: s.inspectionHold, status: 'warning' }
      : { label: s.iqcInProgress, status: 'warning' };
  return { label: s.waitingReceipt, status: 'warning' };
};

export const previousOf = (candidate: Candidate): number =>
  candidate.receivedQty - candidate.thisLotQty;

export const excessOf = (candidate: Candidate, qty: number): number =>
  Math.max(0, qty - (candidate.orderedQty - previousOf(candidate)));

export const parseQty = (value: string): number => {
  const trimmed = value.replace(/,/g, '').trim();
  return trimmed === '' ? Number.NaN : Number(trimmed);
};

export interface EditorError {
  purchaseOrderLineId: number | null;
  text: string;
}

export const overLimitText = (
  candidate: Candidate,
  qty: number,
  limit: number,
  uom: string,
): string =>
  t.editor.overLimit(
    lineLabel(candidate),
    formatQty(qty),
    formatQty(limit),
    uom,
    formatQty(candidate.orderedQty),
    formatQty(candidate.toleranceQty),
    formatQty(previousOf(candidate)),
  );

export const checkAllocations = (
  candidates: readonly Candidate[],
  values: Readonly<Record<number, string>>,
  receivedQty: number,
  uom: string,
): { errors: EditorError[]; sum: number; unallocated: number } => {
  const errors: EditorError[] = [];
  let sum = 0;
  for (const candidate of candidates) {
    const qty = parseQty(values[candidate.purchaseOrderLineId] ?? '0');
    if (!Number.isFinite(qty) || qty < 0) {
      errors.push({
        purchaseOrderLineId: candidate.purchaseOrderLineId,
        text: t.editor.notNumber(lineLabel(candidate)),
      });
      continue;
    }
    sum += qty;
    if (qty > candidate.maxQty)
      errors.push({
        purchaseOrderLineId: candidate.purchaseOrderLineId,
        text: overLimitText(candidate, qty, candidate.maxQty, uom),
      });
  }
  if (sum > receivedQty)
    errors.push({
      purchaseOrderLineId: null,
      text: t.editor.overTotal(
        formatQty(sum),
        formatQty(receivedQty),
        uom,
        formatQty(sum - receivedQty),
      ),
    });
  return { errors, sum, unallocated: receivedQty - sum };
};
