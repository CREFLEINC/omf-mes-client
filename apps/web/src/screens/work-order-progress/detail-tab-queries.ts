import { getLot, type components } from '@omf-mes/api-client';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';

export type WorkOrderIssueRequest = components['schemas']['MaterialIssueRequest'];
export type WorkOrderInspectionRequest = components['schemas']['InspectionRequest'];

export const workOrderDetailTabKeys = {
  issueRequests: (workOrderId: number) =>
    ['work-order-progress', 'detail-tab', 'issue-requests', workOrderId] as const,
  inspections: (workOrderId: number) =>
    ['work-order-progress', 'detail-tab', 'inspections', workOrderId] as const,
};

export const useWorkOrderIssueRequests = (
  workOrderId: number,
): UseQueryResult<WorkOrderIssueRequest[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderDetailTabKeys.issueRequests(workOrderId),
    queryFn: async ({ signal }) =>
      (
        await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/logistics/material-issue-requests', {
              params: { query: { workOrderId, page, size } },
              signal,
            }),
          ),
        )
      ).items,
  });
};

export const useWorkOrderInspections = (
  workOrderId: number,
): UseQueryResult<WorkOrderInspectionRequest[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderDetailTabKeys.inspections(workOrderId),
    queryFn: async ({ signal }) =>
      (
        await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/quality/inspection-requests', {
              params: { query: { workOrderId, page, size } },
              signal,
            }),
          ),
        )
      ).items,
  });
};

export type WorkOrderConsumption = components['schemas']['MaterialConsumption'];

export interface InputLotFact {
  lotNo: string;
  lotTypeCode: string;
}

export const useWorkOrderConsumptions = (
  workOrderId: number,
): UseQueryResult<WorkOrderConsumption[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['work-order-progress', 'detail-tab', 'consumptions', workOrderId] as const,
    queryFn: async ({ signal }) =>
      (
        await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/production/material-consumptions', {
              params: { query: { workOrderId, page, size } },
              signal,
            }),
          ),
        )
      ).items,
  });
};

export const useInputLotFacts = (lotIds: readonly number[]): Map<number, InputLotFact> => {
  const { client } = useApiClient();
  const lots = useQueries({
    queries: lotIds.map((lotId) => ({
      queryKey: ['work-order-progress', 'detail-tab', 'input-lot', lotId] as const,
      queryFn: () =>
        runRequest(() => getLot(client, lotId)).then((detail): InputLotFact => ({
          lotNo: detail.lot.lotNo,
          lotTypeCode: detail.lot.lotTypeCode,
        })),
    })),
  });

  return new Map(
    lotIds.flatMap((lotId, index) => {
      const fact = lots[index]?.data;
      return fact === undefined ? [] : [[lotId, fact] as const];
    }),
  );
};
