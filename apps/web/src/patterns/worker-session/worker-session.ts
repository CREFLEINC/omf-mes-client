import { useSyncExternalStore } from 'react';

import type { components } from '@omf-mes/api-client';

import { popWorkWarehouse } from '../pop-work-warehouse';

type WorkerResponse = components['schemas']['Worker'];

export interface WorkerSession {
  worker: WorkerResponse;
  assignedAt: string;
  isOtherPlant: boolean;
  confirmedAtMs?: number;
}

const STORAGE_KEY = 'omf.pop.workerSession';

const restore = (): WorkerSession | null => {
  try {
    const raw: unknown = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? 'null');
    if (typeof raw !== 'object' || raw === null) return null;
    const candidate = raw as Partial<WorkerSession>;
    return typeof candidate.worker?.workerNo === 'string' &&
      typeof candidate.assignedAt === 'string' &&
      typeof candidate.isOtherPlant === 'boolean' &&
      (candidate.confirmedAtMs === undefined || typeof candidate.confirmedAtMs === 'number')
      ? (candidate as WorkerSession)
      : null;
  } catch {
    return null;
  }
};

let session: WorkerSession | null = restore();

const listeners = new Set<() => void>();

const emit = () => {
  for (const listener of listeners) listener();
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

export const setWorkerSession = (next: WorkerSession | null): void => {
  if (next !== null) popWorkWarehouse.startFor(next.worker.workerNo);
  session = next === null ? null : { ...next, confirmedAtMs: next.confirmedAtMs ?? Date.now() };
  try {
    if (session === null) window.sessionStorage.removeItem(STORAGE_KEY);
    else window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {}
  emit();
};

export const confirmWorkerSession = (): void => {
  if (session !== null) setWorkerSession({ ...session, confirmedAtMs: Date.now() });
};

export const useWorkerSession = (): WorkerSession | null =>
  useSyncExternalStore(subscribe, () => session);
