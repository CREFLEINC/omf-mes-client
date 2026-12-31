import { useRef } from 'react';

interface Sent {
  idempotencyKey: string;
}

export const useSettlingPicks = <T extends Sent>(
  pending: readonly T[],
  dataUpdatedAt: number,
  isCounted: (idempotencyKey: string) => boolean,
): T[] => {
  const before = useRef({ pending, dataUpdatedAt });
  const settling = useRef<{ entry: T; since: number }[]>([]);
  const { pending: queued, dataUpdatedAt: since } = before.current;
  const left = queued.filter(
    ({ idempotencyKey }) =>
      !pending.some((entry) => entry.idempotencyKey === idempotencyKey) &&
      isCounted(idempotencyKey),
  );

  before.current = { pending, dataUpdatedAt };
  settling.current = [...settling.current, ...left.map((entry) => ({ entry, since }))].filter(
    (each) => each.since === dataUpdatedAt,
  );

  return settling.current.map(({ entry }) => entry);
};
