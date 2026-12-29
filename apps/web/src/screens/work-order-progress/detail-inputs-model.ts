import type { WorkOrderIssueRequest } from './detail-tab-queries';

export const distinctLotIds = (consumptions: readonly { lotId: number }[]): number[] => [
  ...new Set(consumptions.map((row) => row.lotId)),
];

type ShortageFact = Pick<WorkOrderIssueRequest, 'dynamicShortageQtyTotal' | 'shortageQtyTotal'>;

export const requestShortageQty = (request: ShortageFact): number =>
  (request.shortageQtyTotal ?? 0) + (request.dynamicShortageQtyTotal ?? 0);

export const hasShortage = (
  requests: readonly (ShortageFact & Pick<WorkOrderIssueRequest, 'displayStatus'>)[],
): boolean =>
  requests.some(
    (request) =>
      request.displayStatus !== 'DONE' &&
      request.displayStatus !== 'CANCELLED' &&
      requestShortageQty(request) > 0,
  );
