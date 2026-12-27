import type { components } from '@omf-mes/api-client';
import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { masterName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';
import type { CloseAdjustment, IssuedLotRow, TransferTargets } from './lines';

type WorkOrder = components['schemas']['WorkOrder'];

export const fieldReturnKeys = {
  all: ['field-return'] as const,
  workOrders: (q: string) => ['field-return', 'work-orders', q] as const,
  workOrder: (workOrderId: number) => ['field-return', 'work-order', workOrderId] as const,
  lots: (workOrderId: number) => ['field-return', 'lots', workOrderId] as const,
  transferTargets: (workOrderId: number, lotId: number) =>
    ['field-return', 'transfer-targets', workOrderId, lotId] as const,
  transfers: (workOrderId: number) => ['field-return', 'transfers', workOrderId] as const,
  scrapReasons: ['field-return', 'scrap-reasons'] as const,
};

export const SCRAP_REASON_GROUP_CODE = 'SCRAP_REASON';
const SCRAP_REASON_SIZE = 50;
const SCRAP_REASON_STALE_MS = 5 * 60 * 1000;

export interface ScrapReason {
  code: string;
  name: string;
}

export const useScrapReasons = (enabled: boolean) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: fieldReturnKeys.scrapReasons,
    enabled,
    staleTime: SCRAP_REASON_STALE_MS,
    queryFn: async ({ signal }): Promise<ScrapReason[]> => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode: SCRAP_REASON_GROUP_CODE, size: SCRAP_REASON_SIZE } },
          signal,
        }),
      );
      return data.items.map((item) => ({ code: item.code, name: masterName(item, item.codeName) }));
    },
  });
};

const WORK_ORDER_PAGE_SIZE = 20;

export interface FieldReturnWorkOrderList {
  items: WorkOrder[];
  partial: boolean;
}

export const useFieldReturnWorkOrders = (q: string) => {
  const { client } = useApiClient();
  const query = q.trim();

  return useQuery({
    queryKey: fieldReturnKeys.workOrders(query),
    queryFn: async ({ signal }): Promise<FieldReturnWorkOrderList> => {
      const common = {
        ...(query === '' ? {} : { q: query }),
        fieldReturn: true,
        page: 1,
        size: WORK_ORDER_PAGE_SIZE,
      };
      const settled = await Promise.allSettled([
        runRequest(() =>
          client.GET('/production/work-orders', {
            params: { query: { statusCode: 'CLOSED', finalized: false, ...common } },
            signal,
          }),
        ),
        runRequest(() =>
          client.GET('/production/work-orders', {
            params: { query: { open: true, ...common } },
            signal,
          }),
        ),
      ]);
      const read = settled.flatMap((result) =>
        result.status === 'fulfilled' ? [result.value.items] : [],
      );
      if (read.length === 0) {
        const [first] = settled;
        throw first.status === 'rejected' ? first.reason : new Error('No work order list read.');
      }
      const seen = new Set<number>();
      const items = read.flat().filter((item) => {
        if (seen.has(item.workOrderId)) return false;
        seen.add(item.workOrderId);
        return true;
      });
      return { items, partial: read.length < settled.length };
    },
  });
};

export const useFieldReturnWorkOrder = (workOrderId: number | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: fieldReturnKeys.workOrder(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}', {
          params: { path: { workOrderId: workOrderId ?? 0 } },
          signal,
        }),
      ),
  });
};

export const useFieldReturnLots = (workOrderId: number | null, enabled: boolean) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: fieldReturnKeys.lots(workOrderId ?? 0),
    enabled: enabled && workOrderId !== null,
    queryFn: async ({ signal }): Promise<IssuedLotRow[]> => {
      const data = await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/issued-lots', {
          params: { path: { workOrderId: workOrderId ?? 0 } },
          signal,
        }),
      );
      return data.items;
    },
  });
};

export const useTransferTargets = (workOrderId: number, lotId: number) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: fieldReturnKeys.transferTargets(workOrderId, lotId),
    queryFn: ({ signal }): Promise<TransferTargets> =>
      runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/transfer-targets', {
          params: { path: { workOrderId }, query: { lotId } },
          signal,
        }),
      ),
  });
};

export const useTransferTargetsOfLots = (workOrderId: number, lotIds: readonly number[]) => {
  const { client } = useApiClient();

  return useQueries({
    queries: lotIds.map((lotId) => ({
      queryKey: fieldReturnKeys.transferTargets(workOrderId, lotId),
      queryFn: ({ signal }): Promise<TransferTargets> =>
        runRequest(() =>
          client.GET('/production/work-orders/{workOrderId}/transfer-targets', {
            params: { path: { workOrderId }, query: { lotId } },
            signal,
          }),
        ),
    })),
  });
};

export const useFieldReturnTransfers = (workOrderId: number) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: fieldReturnKeys.transfers(workOrderId),
    retry: false,
    queryFn: async ({ signal }): Promise<CloseAdjustment[]> => {
      const data = await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/close-adjustments', {
          params: { path: { workOrderId }, query: { workHistory: true, kind: 'TRANSFER' } },
          signal,
        }),
      );
      return data.items;
    },
  });
};
