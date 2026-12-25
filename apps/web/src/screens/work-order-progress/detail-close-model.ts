import type { components } from '@omf-mes/api-client';

type FinalClosePreview = components['schemas']['WorkOrderFinalClosePreview'];

export type CloseBlockerCode = FinalClosePreview['blockers'][number];

export type ClosePreviewFacts = Pick<
  FinalClosePreview,
  | 'closed'
  | 'finalized'
  | 'openSessionCount'
  | 'blockers'
  | 'issueCancelPendingLotNos'
  | 'returnNotReceivedLotNos'
>;

export interface CloseBlockerLine {
  code: CloseBlockerCode;
  lotNos: readonly string[];
}

const WORK_ORDER_CLOSE_LISTED_STATUSES: readonly string[] = ['IN_PROGRESS', 'SUSPENDED', 'CLOSED'];

export const isListedInWorkOrderClose = (statusCode: string): boolean =>
  WORK_ORDER_CLOSE_LISTED_STATUSES.includes(statusCode);

export const awaitsSettlement = (workOrder: {
  statusCode: string;
  finalizedAt?: string | null;
}): boolean =>
  workOrder.statusCode === 'CLOSED' &&
  (workOrder.finalizedAt === undefined || workOrder.finalizedAt === null);

const lotNosOf = (preview: ClosePreviewFacts, code: CloseBlockerCode): readonly string[] => {
  if (code === 'ISSUE_CANCEL_PENDING') return preview.issueCancelPendingLotNos;
  if (code === 'RETURN_NOT_RECEIVED') return preview.returnNotReceivedLotNos;
  return [];
};

export const closeBlockerLines = (preview: ClosePreviewFacts): CloseBlockerLine[] =>
  preview.finalized
    ? []
    : preview.blockers.map((code) => ({ code, lotNos: lotNosOf(preview, code) }));

export const closeCheckCount = (preview: ClosePreviewFacts | undefined): number => {
  if (preview === undefined || preview.finalized || !preview.closed) return 0;

  return preview.blockers.length + (preview.openSessionCount > 0 ? 1 : 0);
};
