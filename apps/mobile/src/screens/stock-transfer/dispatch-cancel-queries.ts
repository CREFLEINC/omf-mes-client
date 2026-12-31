import { readEveryPage } from '@omf-mes/api-client';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { pickingKeys } from '../material-picking/queries';
import { withLines, type UnfinishedTransfer } from './queries';

const LIST_SIZE = 100;

export const cancellableKeys = {
  all: ['stock-transfer-cancellable'] as const,
  sentFrom: (warehouseId: number | null) => ['stock-transfer-cancellable', warehouseId] as const,
};

export const useCancellableTransfers = (
  warehouseId: number | null,
): UseQueryResult<UnfinishedTransfer[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: cancellableKeys.sentFrom(warehouseId),
    enabled: warehouseId !== null,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async ({ signal }) => {
      const { rows } = await readEveryPage((page) =>
        runRequest(() =>
          client.GET('/logistics/stock-transfers', {
            params: {
              query: {
                dispatchCancelableOnly: true,
                ...(warehouseId === null ? {} : { fromWarehouseId: warehouseId }),
                page,
                size: LIST_SIZE,
                withLines: true,
              },
            },
            signal,
          }),
        ),
      );

      return withLines(client, rows);
    },
  });
};

export interface CancelDispatchVariables {
  stockTransferId: number;
  versionNo: number;
  cancelReason: string;
  workerNo: string;
  idempotencyKey: string;
}

export const useCancelDispatch = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      stockTransferId,
      versionNo,
      cancelReason,
      workerNo,
      idempotencyKey,
    }: CancelDispatchVariables) =>
      runRequest(() =>
        client.POST('/logistics/stock-transfers/{stockTransferId}:cancel', {
          params: {
            path: { stockTransferId },
            header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo },
          },
          body: { versionNo, cancelReason },
        }),
      ),
    onSuccess: () => queryClient.resetQueries({ queryKey: pickingKeys.stocks() }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: cancellableKeys.all }),
  });
};
