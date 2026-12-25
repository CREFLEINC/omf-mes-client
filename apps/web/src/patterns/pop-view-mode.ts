import { useSyncExternalStore } from 'react';

export type PopViewMode = 'pc' | 'pop';

export const POP_VIEW_MODES: readonly PopViewMode[] = ['pc', 'pop'];

const STORAGE_KEY = 'omf-mes.pop.view-mode';

const listeners = new Set<() => void>();

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

const isViewMode = (value: string | null): value is PopViewMode =>
  POP_VIEW_MODES.some((mode) => mode === value);

export const popViewMode = (warehouseId: number | null | undefined): PopViewMode => {
  const fallback: PopViewMode = warehouseId == null ? 'pop' : 'pc';

  try {
    const stored = globalThis.localStorage.getItem(STORAGE_KEY);

    return isViewMode(stored) ? stored : fallback;
  } catch {
    return fallback;
  }
};

export const rememberPopViewMode = (mode: PopViewMode): void => {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, mode);
  } catch {}
  listeners.forEach((listener) => {
    listener();
  });
};

export const usePopViewMode = (warehouseId: number | null | undefined): PopViewMode =>
  useSyncExternalStore(subscribe, () => popViewMode(warehouseId));
