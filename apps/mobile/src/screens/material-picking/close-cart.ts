import { useMutation } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { useHeldRequest } from '../../patterns/idempotency';
import { runRequest } from '../../patterns/request';
import type { PickedLotCart } from './cart';
import { businessDateOf } from './picking';

export const useCloseCart = () => {
  const { client } = useApiClient();
  const attempt = useHeldRequest();

  return useMutation({
    mutationFn: ({
      cart: { pickingCartId, qty },
      workerNo,
    }: {
      cart: PickedLotCart;
      workerNo: string;
    }) => {
      const { idempotencyKey, body } = attempt.take(
        `${String(pickingCartId)}:${String(qty)}`,
        () => {
          const now = new Date();

          return { businessDate: businessDateOf(now), occurredAt: now.toISOString() };
        },
      );

      return runRequest(() =>
        client.POST('/logistics/picking-carts/{pickingCartId}:close', {
          params: {
            path: { pickingCartId },
            header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo },
          },
          body,
        }),
      );
    },
    onSuccess: attempt.drop,
    onError: attempt.dropIfRefused,
  });
};
