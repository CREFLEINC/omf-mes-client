import { useEffect, useSyncExternalStore } from 'react';

export type WarehouseHold = 'running' | 'unsaved';

const holds = new Map<symbol, WarehouseHold>();
const listeners = new Set<() => void>();

const notify = (): void => {
  for (const listener of [...listeners]) listener();
};

const currentHold = (): WarehouseHold | null => {
  const kinds = [...holds.values()];

  return kinds.find((kind) => kind === 'running') ?? kinds[0] ?? null;
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useHoldWarehouse = (kind: WarehouseHold, isActive: boolean): void => {
  useEffect(() => {
    if (!isActive) return undefined;

    const id = Symbol(kind);
    holds.set(id, kind);
    notify();

    return () => {
      holds.delete(id);
      notify();
    };
  }, [isActive, kind]);
};

export const useWarehouseHold = (): WarehouseHold | null =>
  useSyncExternalStore(subscribe, currentHold);
