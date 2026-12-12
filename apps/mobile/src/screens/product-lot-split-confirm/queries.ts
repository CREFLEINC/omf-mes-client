import type { components } from '@omf-mes/api-client';
import { useMutation } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

export type ProductLotSplit = components['schemas']['ProductLotSplit'];

export const useFindSplit = () => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: async (lotNo: string): Promise<ProductLotSplit | null> => {
      const data = await runRequest(() =>
        client.GET('/logistics/product-lot-splits', { params: { query: { lotNo } } }),
      );

      return data.items[0] ?? null;
    },
  });
};

export interface ConfirmVariables {
  split: ProductLotSplit;
  lotIds: [number, number];
  workerNo: string;
  idempotencyKey: string;
}

export const useConfirmSplit = () => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: ({ split, lotIds, workerNo, idempotencyKey }: ConfirmVariables) =>
      runRequest(() =>
        client.POST('/logistics/product-lot-splits/{productLotSplitId}:confirm', {
          params: {
            path: { productLotSplitId: split.productLotSplitId },
            header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo },
          },
          body: { lotIds },
        }),
      ),
  });
};
