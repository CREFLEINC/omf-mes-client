import { messages } from '@omf-mes/i18n';

import {
  popGateDeniedText,
  popGateUnidentifiedText,
  type PopProcessGate,
} from '../../patterns/pop-process-gate';

const t = messages.materialInputScan;

export interface BlockReasonInput {
  gate: PopProcessGate;
  processFailureReason?: string | null;
  hasWorker: boolean;
  hasPending: boolean;
  isNotStarted?: boolean;
}

export const confirmBlockReason = ({
  gate,
  processFailureReason = null,
  hasWorker,
  hasPending,
  isNotStarted = false,
}: BlockReasonInput): string | undefined => {
  switch (gate.verdict) {
    case 'denied':
      return popGateDeniedText(gate, 'canInputMaterial');
    case 'unavailable':
      return t.confirm.reasons.unavailable;
    case 'unidentified':
      return popGateUnidentifiedText(t.confirm.reasons.unidentified, processFailureReason);
    case 'checking':
      return t.confirm.reasons.checking;
    case 'allowed':
      break;
  }

  if (isNotStarted) return t.confirm.reasons.notStarted;

  if (!hasWorker) return t.confirm.reasons.workerMissing;

  if (hasPending) return t.confirm.reasons.qtyMissing;

  return undefined;
};

export const isInputScanOff = (
  gate: PopProcessGate,
  workOrder: { materialInputManaged?: boolean } | undefined,
): boolean => gate.verdict === 'allowed' && workOrder?.materialInputManaged === false;

export type InputScanMode = 'on' | 'wipOnly' | 'off';

export const inputScanModeOf = (
  gate: PopProcessGate,
  workOrder: { materialInputManaged?: boolean; wipReconcile?: boolean } | undefined,
): InputScanMode => {
  if (!isInputScanOff(gate, workOrder)) return 'on';

  return workOrder?.wipReconcile === true ? 'wipOnly' : 'off';
};

export interface RemainingInput {
  blockReason: string | undefined;
  hasWorkOrder: boolean;
  pendingItems: readonly string[];
  hasRecorded: boolean;
  isAllInput?: boolean;
  qtyNeededItem?: string;
}

export const remainingText = ({
  blockReason,
  hasWorkOrder,
  pendingItems,
  hasRecorded,
  isAllInput = false,
  qtyNeededItem,
}: RemainingInput): string => {
  if (!hasWorkOrder) return t.remaining.workOrderMissing;

  const [firstPending] = pendingItems;
  if (blockReason === t.confirm.reasons.qtyMissing && qtyNeededItem !== undefined) {
    return t.remaining.qtyNeeded(qtyNeededItem);
  }
  if (blockReason === t.confirm.reasons.qtyMissing && firstPending !== undefined) {
    return pendingItems.length === 1
      ? t.remaining.record(firstPending)
      : t.remaining.recordMany(pendingItems.length);
  }
  if (blockReason !== undefined) return blockReason;
  if (!hasRecorded) return t.remaining.scan;

  return isAllInput ? t.remaining.done : t.remaining.next;
};
