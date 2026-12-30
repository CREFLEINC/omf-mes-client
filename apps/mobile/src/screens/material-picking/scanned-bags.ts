import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';

import { pickingKeys } from './queries';

type BagsByOrder = ReadonlyMap<number, ReadonlySet<string>>;

const NO_ORDERS: BagsByOrder = new Map();
const NO_BAGS: ReadonlySet<string> = new Set();

export const useScannedBags = (orderId: number | null, workerNo: string | null) => {
  const queryClient = useQueryClient();
  const queryKey = pickingKeys.scannedBags(workerNo);
  const { data } = useQuery<BagsByOrder>({
    queryKey,
    queryFn: skipToken,
    initialData: NO_ORDERS,
    gcTime: Infinity,
  });

  const update = (next: (prev: ReadonlySet<string>) => ReadonlySet<string>) => {
    if (orderId === null) return;

    queryClient.setQueryData<BagsByOrder>(queryKey, (prev = NO_ORDERS) =>
      new Map(prev).set(orderId, next(prev.get(orderId) ?? NO_BAGS)),
    );
  };

  return [(orderId === null ? undefined : data?.get(orderId)) ?? NO_BAGS, update] as const;
};
