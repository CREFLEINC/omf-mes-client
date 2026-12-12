import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { createIdempotencyKey, type OutboxDraft } from '../../patterns/outbox';

export type InboundReceipt = components['schemas']['InboundReceipt'];
export type InboundReceiptLine = components['schemas']['InboundReceiptLine'];
export type InboundVariance = components['schemas']['InboundVariance'];
export type InboundVarianceCreate = components['schemas']['InboundVarianceCreate'];

export type QtyProblem = 'empty' | 'notNumber' | 'notPositive';

export const qtyProblem = (text: string): QtyProblem | null => {
  const trimmed = text.trim();

  if (trimmed === '') {
    return 'empty';
  }

  const value = Number(trimmed);

  if (!Number.isFinite(value)) {
    return 'notNumber';
  }

  return value <= 0 ? 'notPositive' : null;
};

export interface VarianceDraft {
  line: InboundReceiptLine | null;
  varianceTypeCode: string;
  varianceQty: string;
  reasonCode: string;
}

export const canSubmit = (draft: VarianceDraft, hasWorker: boolean): boolean =>
  hasWorker &&
  draft.line !== null &&
  draft.varianceTypeCode !== '' &&
  qtyProblem(draft.varianceQty) === null;

export const toOutboxDraft = (
  draft: VarianceDraft,
  line: InboundReceiptLine,
  now: Date,
  workerNo: string,
): OutboxDraft => {
  const body: InboundVarianceCreate = {
    varianceTypeCode: draft.varianceTypeCode,
    varianceQty: Number(draft.varianceQty.trim()),
    uomId: line.uomId,
    reasonCode: draft.reasonCode === '' ? null : draft.reasonCode,
  };

  return {
    label: messages.inboundVariance.record,
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: `/logistics/inbound-receipt-lines/${String(line.inboundReceiptLineId)}/variances`,
    body,
    occurredAt: now.toISOString(),
    confirmation: 'pending',
  };
};
