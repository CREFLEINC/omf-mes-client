import type { WorkerResponse } from './verify';

interface PopBridge {
  cache: {
    get: (key: string) => Promise<string | undefined>;
    put: (key: string, value: string, fetchedAt: string) => Promise<void>;
  };
  outbox: {
    size: () => Promise<number>;
  };
}

export const workerDirectoryKey = (plantId: number | null): string =>
  `worker-directory:${plantId ?? 'all'}`;

const bridge = (): PopBridge | null => {
  const pop = (globalThis as { pop?: unknown }).pop;

  return isBridge(pop) ? pop : null;
};

const isBridge = (value: unknown): value is PopBridge => {
  if (typeof value !== 'object' || value === null) return false;

  const candidate = value as Partial<PopBridge>;

  return (
    typeof candidate.cache?.get === 'function' &&
    typeof candidate.cache?.put === 'function' &&
    typeof candidate.outbox?.size === 'function'
  );
};

export const readWorkerDirectory = async (
  plantId: number | null,
): Promise<WorkerResponse[] | null> => {
  const pop = bridge();

  if (pop === null) return null;

  try {
    const raw = await pop.cache.get(workerDirectoryKey(plantId));

    if (raw === undefined) return null;

    const parsed: unknown = JSON.parse(raw);

    return Array.isArray(parsed) ? (parsed as WorkerResponse[]) : null;
  } catch {
    return null;
  }
};

export const writeWorkerDirectory = async (
  plantId: number | null,
  workers: readonly WorkerResponse[],
  fetchedAt: string,
): Promise<boolean> => {
  const pop = bridge();

  if (pop === null) return false;

  try {
    await pop.cache.put(workerDirectoryKey(plantId), JSON.stringify(workers), fetchedAt);

    return true;
  } catch {
    return false;
  }
};

export const readOutboxSize = async (): Promise<number> => {
  const pop = bridge();

  if (pop === null) return 0;

  try {
    return await pop.outbox.size();
  } catch {
    return 0;
  }
};
