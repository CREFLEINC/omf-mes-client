import { messages } from '@omf-mes/i18n';

import { formatPlantDateTime } from '../../patterns/plant-time';
import { formatFinalCloseQty, statusCodeOf } from './final-close-model';
import type {
  WorkOrderAutoFinalize,
  WorkOrderAutoFinalizeAttempt,
  WorkOrderAutoFinalizeReason,
} from './queries';

const t = messages.workOrderClose.materialCheck;

export const canFilterByNeedsCheck = (statusCode: string): boolean =>
  statusCode.split(',').some((token) => ['CLOSED', 'CANCELLED'].includes(statusCodeOf(token)));

export interface MaterialCheckCell {
  text: string;
  hint: string | null;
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
  if (first === undefined) return t.needsCheck;
  const text = reasonSummary(first);
  return rest.length === 0 ? text : t.andMore(text, rest.length);
};

export const materialCheckCellOf = (auto: WorkOrderAutoFinalize): MaterialCheckCell | null => {
  if (auto.stateCode === 'BLOCKED')
    return {
      text: blockedText(auto.reasons),
      hint: auto.reasons.map(reasonDetail).join('\n') || null,
    };
  if (auto.stateCode === 'ERROR')
    return { text: t.error, hint: auto.lastAttempt?.errorMessage ?? null };
  return null;
};

export const lastErrorText = (attempt: WorkOrderAutoFinalizeAttempt | undefined): string | null =>
  attempt?.resultCode === 'ERROR'
    ? t.lastError(formatPlantDateTime(attempt.attemptedAt) ?? '', attempt.errorMessage ?? '')
    : null;
