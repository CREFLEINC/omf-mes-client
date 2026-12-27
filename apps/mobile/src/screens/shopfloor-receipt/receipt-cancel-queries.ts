import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { scannedIssueKey } from './queries';
import type { ShopfloorReceipt } from './receipt-cancel';

const RECENT_SIZE = 100;
const REGISTERED = 'REGISTERED';

const cancellableReceiptsKey = (warehouseId: number) =>
  ['shopfloor-receipt-cancellable', warehouseId] as const;

export const useCancellableReceipts = (warehouseId: number): UseQueryResult<ShopfloorReceipt[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: cancellableReceiptsKey(warehouseId),
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async ({ signal }) =>
      (
        await runRequest(() =>
          client.GET('/logistics/shopfloor-receipts', {
            params: {
              query: {
                destinationWarehouseId: warehouseId,
                statusCode: REGISTERED,
                size: RECENT_SIZE,
              },
            },
            signal,
          }),
        )
      ).items,
  });
};

export interface CancelReceiptVariables {
  shopfloorReceiptId: number;
  versionNo: number;
  cancelReason: string;
  workerNo: string;
  idempotencyKey: string;
}

export const useCancelReceipt = (warehouseId: number) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const queryKey = cancellableReceiptsKey(warehouseId);

  const { mutateAsync, isPending } = useMutation({
    mutationFn: ({
      shopfloorReceiptId,
      versionNo,
      cancelReason,
      workerNo,
      idempotencyKey,
    }: CancelReceiptVariables) =>
      runRequest(() =>
        client.POST('/logistics/shopfloor-receipts/{shopfloorReceiptId}:cancel', {
          params: {
            path: { shopfloorReceiptId },
            header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo },
          },
          body: { versionNo, cancelReason },
        }),
      ),
    onSettled: () => {
      queryClient.removeQueries({ queryKey: scannedIssueKey });
      void queryClient.invalidateQueries({ queryKey: ['putaway-tasks'] });
      return queryClient.invalidateQueries({ queryKey });
    },
  });

  const isKnownGone = (shopfloorReceiptId: number): boolean => {
    const state = queryClient.getQueryState<ShopfloorReceipt[]>(queryKey);

    return (
      state?.status === 'success' &&
      state.data?.every((each) => each.shopfloorReceiptId !== shopfloorReceiptId) === true
    );
  };

  return { cancel: mutateAsync, busy: isPending, isKnownGone };
};
