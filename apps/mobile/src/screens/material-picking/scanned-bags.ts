import { skipToken, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';

import { pickingKeys } from './queries';

export type KeysByOrder = ReadonlyMap<number, ReadonlySet<string>>;

const NO_ORDERS: KeysByOrder = new Map();
const NO_KEYS: ReadonlySet<string> = new Set();

const useKeysOfOrder = (queryKey: QueryKey, orderId: number | null) => {
  const queryClient = useQueryClient();
  const { data } = useQuery<KeysByOrder>({
    queryKey,
    queryFn: skipToken,
    initialData: NO_ORDERS,
    gcTime: Infinity,
  });

  const update = (next: (prev: ReadonlySet<string>) => ReadonlySet<string>) => {
    if (orderId === null) return;

    queryClient.setQueryData<KeysByOrder>(queryKey, (prev = NO_ORDERS) =>
      new Map(prev).set(orderId, next(prev.get(orderId) ?? NO_KEYS)),
    );
  };

  const kept = orderId === null ? undefined : data?.get(orderId);

  return [kept ?? NO_KEYS, update, kept !== undefined] as const;
};

export const useScannedBags = (orderId: number | null, workerNo: string | null) =>
  useKeysOfOrder(pickingKeys.scannedBags(workerNo), orderId);

export const useMyPickedItems = (orderId: number | null, workerNo: string | null) =>
  useKeysOfOrder(pickingKeys.myPickedItems(workerNo), orderId);
