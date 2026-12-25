import { messages } from '@omf-mes/i18n';

import { formatBaseQty } from '../../patterns/package-qty';
import { dispositionTypeLabel, returnPlanLabel } from '../disposition-decision/disposition-codes';
import type { IncomingRejection, IncomingRejectionEvent, OriginCode, StageCode } from './filters';

const t = messages.incomingRejection;
const INTERPLANT_ORIGIN: OriginCode = 'TRANSFER';

export const STAGE_TONE: Record<StageCode, 'warning' | 'info' | 'success'> = {
  AWAITING_DISPOSITION: 'warning',
  AWAITING_EXECUTION: 'warning',
  AWAITING_REPLACEMENT: 'info',
  DONE: 'success',
};

const dispositionLabel = (
  typeCode: string,
  planCode: string | null,
  originCode: OriginCode,
): string => {
  const type =
    typeCode === 'RETURN' && originCode === INTERPLANT_ORIGIN
      ? messages.dispositionDecision.values.interplantReturn
      : dispositionTypeLabel(typeCode);
  const plan = returnPlanLabel(planCode);
  return plan === null ? type : `${type}(${plan})`;
};

export const dispositionsText = (row: IncomingRejection, uomCode: string | null): string => {
  if (row.dispositions.length === 0) return t.detail.noDisposition;
  return row.dispositions
    .map(
      (each) =>
        `${dispositionLabel(each.dispositionTypeCode, each.returnPlanCode, row.originCode)} ${formatBaseQty(each.decisionQty, uomCode)}`,
    )
    .join(', ');
};

export const eventText = (event: IncomingRejectionEvent, originCode: OriginCode): string => {
  if (event.eventCode !== 'DISPOSITION_DECIDED' || event.detailCode === null) {
    return t.history.events[event.eventCode] ?? event.eventCode;
  }
  const [typeCode = '', planCode] = event.detailCode.split(':');
  return t.history.decided(dispositionLabel(typeCode, planCode ?? null, originCode));
};
