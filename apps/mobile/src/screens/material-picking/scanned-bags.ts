import { skipToken, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';

import { isCartKey } from './cart';
import { pickingKeys } from './queries';

type KeysByOrder = ReadonlyMap<number, ReadonlySet<string>>;

const NO_ORDERS: KeysByOrder = new Map();
const NO_KEYS: ReadonlySet<string> = new Set();

const useKeysByOrder = (queryKey: QueryKey) =>
  useQuery<KeysByOrder>({
    queryKey,
    queryFn: skipToken,
    initialData: NO_ORDERS,
    gcTime: Infinity,
  });

const useKeysOfOrder = (queryKey: QueryKey, orderId: number | null) => {
  const queryClient = useQueryClient();
  const { data } = useKeysByOrder(queryKey);

  const update = (next: (prev: ReadonlySet<string>) => ReadonlySet<string>) => {
    if (orderId === null) return;

    queryClient.setQueryData<KeysByOrder>(queryKey, (prev = NO_ORDERS) =>
      new Map(prev).set(orderId, next(prev.get(orderId) ?? NO_KEYS)),
    );
  };

  return [(orderId === null ? undefined : data?.get(orderId)) ?? NO_KEYS, update] as const;
};

export const useScannedBags = (orderId: number | null, workerNo: string | null) =>
  useKeysOfOrder(pickingKeys.scannedBags(workerNo), orderId);

export const useScannedLotCounts = (workerNo: string | null) => {
  const { data } = useKeysByOrder(pickingKeys.scannedBags(workerNo));

  return (orderId: number): number =>
    [...(data?.get(orderId) ?? NO_KEYS)].filter((key) => !isCartKey(key)).length;
};

export const useMyPickedItems = (orderId: number | null, workerNo: string | null) =>
  useKeysOfOrder(pickingKeys.myPickedItems(workerNo), orderId);
