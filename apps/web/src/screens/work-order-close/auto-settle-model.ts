import { messages } from '@omf-mes/i18n';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { formatFinalCloseQty, statusCodeOf } from './final-close-model';
import type {
  AutoFinalizeReasonCode,
  AutoFinalizeStateCode,
  WorkOrderAutoFinalize,
  WorkOrderAutoFinalizeAttempt,
  WorkOrderAutoFinalizeReason,
} from './queries';

const t = messages.workOrderClose.autoSettle;

export const AUTO_SETTLE_STATE_CODES = [
  'BLOCKED',
  'ERROR',
  'SCHEDULED',
  'NEXT_RUN',
  'OFF',
] as const satisfies readonly AutoFinalizeStateCode[];

export const AUTO_SETTLE_REASON_CODES = [
  'CONSUMPTION_SHORTAGE',
  'CONSUMPTION_SURPLUS',
  'UOM_UNCONVERTIBLE',
  'INPUT_UNCONFIRMED',
  'RETURN_NOT_RECEIVED',
  'ISSUE_CANCEL_PENDING',
  'WIP_INPUT_SHORTAGE',
  'OPEN_SESSION',
] as const satisfies readonly AutoFinalizeReasonCode[];

export const canFilterByAutoSettle = (statusCode: string): boolean =>
  statusCode.split(',').some((token) => ['CLOSED', 'CANCELLED'].includes(statusCodeOf(token)));

export const toAutoSettleQuery = (
  value: string,
): {
  autoFinalizeStateCode?: AutoFinalizeStateCode;
  autoFinalizeReasonCode?: AutoFinalizeReasonCode;
} => {
  const state = AUTO_SETTLE_STATE_CODES.find((code) => code === value);
  if (state !== undefined) return { autoFinalizeStateCode: state };
  const reason = AUTO_SETTLE_REASON_CODES.find((code) => code === value);
  return reason === undefined ? {} : { autoFinalizeReasonCode: reason };
};

export const autoSettleFilterOptions = (): { value: string; label: string }[] => [
  { value: 'BLOCKED', label: t.filterStates.BLOCKED },
  ...AUTO_SETTLE_REASON_CODES.map((code) => ({
    value: code,
    label: t.filterReason(t.reasons[code]),
  })),
  ...AUTO_SETTLE_STATE_CODES.filter((code) => code !== 'BLOCKED').map((code) => ({
    value: code,
    label: t.filterStates[code],
  })),
];

export type AutoSettleTone = 'blocked' | 'waiting' | 'off';

export interface AutoSettleCell {
  text: string;
  hint: string | null;
  tone: AutoSettleTone;
}

const reasonSummary = (reason: WorkOrderAutoFinalizeReason): string => {
  const label = t.reasons[reason.reasonCode];
  if (reason.items !== undefined && reason.items.length > 0)
    return t.itemCount(label, reason.items.length);
  if (reason.lotNos !== undefined && reason.lotNos.length > 0)
    return t.lotCount(label, reason.lotNos.length);
  if (reason.qty !== undefined && reason.uomCode !== undefined)
    return `${label} ${formatFinalCloseQty(reason.qty, reason.uomCode)}`;
  if (reason.terminalCodes !== undefined && reason.terminalCodes.length > 0)
    return `${label} ${reason.terminalCodes.join(', ')}`;
  return label;
};

const reasonDetail = (reason: WorkOrderAutoFinalizeReason): string => {
  const label = t.reasons[reason.reasonCode];
  if (reason.items !== undefined && reason.items.length > 0)
    return `${label}: ${reason.items
      .map((item) =>
        item.qty === undefined
          ? item.itemCode
          : `${item.itemCode} ${formatFinalCloseQty(item.qty, item.uomCode)}`,
      )
      .join(', ')}`;
  if (reason.lotNos !== undefined && reason.lotNos.length > 0)
    return `${label}: ${reason.lotNos.join(', ')}`;
  return reasonSummary(reason);
};

const blockedText = (reasons: readonly WorkOrderAutoFinalizeReason[]): string => {
  const [first, ...rest] = reasons;
  if (first === undefined) return t.filterStates.BLOCKED;
  const text = reasonSummary(first);
  return rest.length === 0 ? text : t.andMore(text, rest.length);
};

const shortDate = (date: string): string => date.slice(5);

export const autoSettleCellOf = (auto: WorkOrderAutoFinalize): AutoSettleCell => {
  switch (auto.stateCode) {
    case 'BLOCKED':
      return {
        text: blockedText(auto.reasons),
        hint: auto.reasons.map(reasonDetail).join('\n'),
        tone: 'blocked',
      };
    case 'ERROR':
      return { text: t.error, hint: auto.lastAttempt?.errorMessage ?? null, tone: 'blocked' };
    case 'SCHEDULED':
      return {
        text: auto.dueOn === undefined ? t.filterStates.SCHEDULED : t.dueOn(shortDate(auto.dueOn)),
        hint: null,
        tone: 'waiting',
      };
    case 'NEXT_RUN':
      return { text: t.nextRun, hint: null, tone: 'waiting' };
    case 'OFF':
      return { text: t.off, hint: null, tone: 'off' };
  }
};

export const lastAttemptText = (
  attempt: WorkOrderAutoFinalizeAttempt | undefined,
): string | null => {
  if (attempt === undefined) return null;
  const at = formatPlantDateTime(attempt.attemptedAt) ?? '';
  switch (attempt.resultCode) {
    case 'BLOCKED':
      return t.lastBlocked(at, attempt.reasonCodes.map((code) => t.reasons[code]).join(', '));
    case 'LOCKED':
      return t.lastLocked(at);
    case 'ERROR':
      return t.lastError(at, attempt.errorMessage ?? '');
  }
};
