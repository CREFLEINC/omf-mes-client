import type { ChipStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { toPlantDateTimeParts } from '../../patterns/plant-time';
import type {
  Allocation,
  Candidate,
  FinalizeBlocker,
  MaterialLot,
  ReplacementCandidate,
  WorkRecordLot,
} from './forward-contract';

const t = messages.inboundWorkRecord;

export const VIEWS = ['check', 'ready', 'prog', 'final'] as const;
export type View = (typeof VIEWS)[number];

export const parseView = (value: string | null): View =>
  VIEWS.find((view) => view === value) ?? 'check';

type AutoFinalizable = Pick<WorkRecordLot, 'autoFinalize'>;

export const isManualFinalize = (lot: AutoFinalizable): boolean =>
  (lot.autoFinalize?.stateCode ?? 'OFF') === 'OFF';

const needsCheck = (lot: AutoFinalizable): boolean =>
  isManualFinalize(lot) ||
  lot.autoFinalize?.stateCode === 'BLOCKED' ||
  lot.autoFinalize?.stateCode === 'ERROR';

export const viewOf = (
  lot: Pick<WorkRecordLot, 'statusCode' | 'finalizable' | 'autoFinalize'>,
): View => {
  if (lot.statusCode === 'FINALIZED') return 'final';
  if (!lot.finalizable) return 'prog';
  return needsCheck(lot) ? 'check' : 'ready';
};

const qtyFormatter = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });

export const formatQty = (value: number): string => qtyFormatter.format(value);

export const formatAt = (value: string | null | undefined): string | null => {
  const parts = toPlantDateTimeParts(value);
  if (parts === null) return null;
  return `${parts.date.slice(5)} ${parts.time.slice(0, 5)}`;
};

export const shortDate = (value: string): string => value.slice(5, 10);

export const checkTexts = (lot: AutoFinalizable): string[] => {
  const auto = lot.autoFinalize;
  if (auto === null || auto === undefined || auto.stateCode === 'OFF') return [t.check.manual];
  if (auto.stateCode === 'ERROR') return [t.check.error];
  return auto.reasons.map((reason) =>
    reason.reasonCode === 'UNALLOCATED_REMAINS'
      ? t.check.unallocated(formatQty(reason.qty ?? 0), reason.uomCode ?? '')
      : t.check.reasons[reason.reasonCode],
  );
};

export const hasReason = (
  lot: AutoFinalizable,
  reasonCode: 'CUSTOMS_MULTIPLE' | 'UNALLOCATED_REMAINS',
): boolean => lot.autoFinalize?.reasons.some((reason) => reason.reasonCode === reasonCode) ?? false;

export const isUnallocatedConfirmed = (
  lot: Pick<WorkRecordLot, 'unallocatedQty' | 'unallocatedConfirmed'>,
): boolean => lot.unallocatedQty > 0 && lot.unallocatedConfirmed?.qty === lot.unallocatedQty;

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
  if (lot.goodsReceived === true)
    return inboundStatus === 'FINALIZED'
      ? { label: s.received, status: 'success' }
      : { label: s.awaitingFinal, status: 'info' };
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

type AllocatableLot = Pick<WorkRecordLot, 'receivedQty' | 'returnedQty' | 'replacements'>;

const roundQty = (value: number): number => Number(value.toFixed(6));

export const withoutPoQtyOf = (lot: Pick<WorkRecordLot, 'replacements'>): number =>
  roundQty(
    (lot.replacements ?? []).reduce((sum, line) => (line.withoutPo ? sum + line.qty : sum), 0),
  );

export const allocatableQtyOf = (lot: AllocatableLot): number =>
  roundQty(lot.receivedQty - (lot.returnedQty ?? 0) - withoutPoQtyOf(lot));

export const allocatedQtyOf = (lot: AllocatableLot & Pick<WorkRecordLot, 'unallocatedQty'>) =>
  roundQty(allocatableQtyOf(lot) - Math.max(0, lot.unallocatedQty));

export interface ReplacementError {
  goodsIssueId: number | null;
  text: string;
}

export const checkReplacements = (
  candidates: readonly ReplacementCandidate[],
  values: Readonly<Record<number, string>>,
  lot: AllocatableLot & Pick<WorkRecordLot, 'unallocatedQty' | 'uomCode'>,
): ReplacementError[] => {
  const tr = t.replacement;
  const errors: ReplacementError[] = [];
  let sum = 0;
  let withoutPo = 0;
  for (const candidate of candidates) {
    const { goodsIssueId, goodsIssueNo, maxQty } = candidate;
    const qty = parseQty(values[goodsIssueId] ?? '0');
    if (!Number.isFinite(qty) || qty < 0) {
      errors.push({ goodsIssueId, text: tr.notNumber(goodsIssueNo) });
      continue;
    }
    if (qty > maxQty)
      errors.push({
        goodsIssueId,
        text: tr.overLimit(goodsIssueNo, formatQty(qty), formatQty(maxQty), lot.uomCode),
      });
    sum += qty;
    if (candidate.withoutPo) withoutPo += qty;
  }
  if (roundQty(sum) > lot.receivedQty)
    errors.push({
      goodsIssueId: null,
      text: tr.overReceived(formatQty(roundQty(sum)), formatQty(lot.receivedQty), lot.uomCode),
    });
  const room = roundQty(lot.receivedQty - (lot.returnedQty ?? 0) - withoutPo);
  const allocated = allocatedQtyOf(lot);
  if (withoutPo > withoutPoQtyOf(lot) && allocated > room)
    errors.push({
      goodsIssueId: null,
      text: tr.overAllocated(formatQty(allocated), formatQty(room), lot.uomCode),
    });
  return errors;
};

export const checkAllocations = (
  candidates: readonly Candidate[],
  values: Readonly<Record<number, string>>,
  limitQty: number,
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
  if (sum > limitQty)
    errors.push({
      purchaseOrderLineId: null,
      text: t.editor.overTotal(formatQty(sum), formatQty(limitQty), uom, formatQty(sum - limitQty)),
    });
  return { errors, sum, unallocated: limitQty - sum };
};
