import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { PAGED_SELECT_SIZE, type PagedSource } from '../../patterns/select';

const lookupKeys = {
  openWorkOrders: ['notice-lookups', 'open-work-orders'] as const,
  workOrder: (workOrderId: number | null) => ['notice-lookups', 'work-order', workOrderId] as const,
};

export const useWorkOrderSource = (value: string): PagedSource => {
  const { client } = useApiClient();
  const workOrderId = /^\d+$/.test(value) ? Number(value) : null;
  const selected = useQuery({
    queryKey: lookupKeys.workOrder(workOrderId),
    enabled: workOrderId !== null,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}', {
          params: { path: { workOrderId: workOrderId ?? 0 } },
          signal,
        }),
      );
      return { value: String(data.workOrderId), label: data.workOrderNo };
    },
  });

  return {
    queryKey: lookupKeys.openWorkOrders,
    selectedOption: selected.data ?? null,
    fetchPage: async (q, page) => {
      const data = await runRequest(() =>
        client.GET('/production/work-orders', {
          params: {
            query: { open: true, ...(q === '' ? {} : { q }), page, size: PAGED_SELECT_SIZE },
          },
        }),
      );
      return {
        options: data.items.map((item) => ({
          value: String(item.workOrderId),
          label: item.workOrderNo,
        })),
        total: data.page.total,
      };
    },
  };
};
