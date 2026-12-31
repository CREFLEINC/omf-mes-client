import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { createIdempotencyKey } from '../../patterns/outbox';
import type { PickingCart } from '../../patterns/picking-cart';
import { runRequest, toApiError } from '../../patterns/request';

export const useCloseCart = () => {
  const { client } = useApiClient();
  const attempt = useRef<{ pickingCartId: number; key: string } | null>(null);

  return useMutation({
    mutationFn: ({
      pickingCartId,
      workerNo,
    }: {
      pickingCartId: number;
      workerNo: string;
    }): Promise<PickingCart> => {
      const key =
        attempt.current?.pickingCartId === pickingCartId
          ? attempt.current.key
          : createIdempotencyKey();
      attempt.current = { pickingCartId, key };

      return runRequest(() =>
        client.POST('/logistics/picking-carts/{pickingCartId}:close', {
          params: {
            path: { pickingCartId },
            header: { 'Idempotency-Key': key, 'X-Worker-No': workerNo },
          },
        }),
      );
    },
    onSuccess: () => {
      attempt.current = null;
    },
    onError: (cause) => {
      if (toApiError(cause).kind !== 'network') attempt.current = null;
    },
  });
};
