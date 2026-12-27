import { readEveryPage } from '@omf-mes/api-client';
import { readLocal, writeLocal } from '../../patterns/local-store';
import type { useApiClient } from '../../patterns/api-context';
import { masterName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';

type Client = ReturnType<typeof useApiClient>['client'];

export interface WorkerEntry {
  workerNo: string;
  workerName: string;
}

export const WORKER_DIRECTORY_KEY = 'worker-directory';

const PAGE_SIZE = 100;

export const fetchWorkerDirectory = async (
  client: Client,
  plantId: number,
): Promise<WorkerEntry[]> => {
  const { rows } = await readEveryPage((page) =>
    runRequest(() =>
      client.GET('/mdm/workers', {
        params: { query: { plantId, includeInactive: false, page, size: PAGE_SIZE } },
      }),
    ),
  );

  return rows.map((worker) => ({
    workerNo: worker.workerNo,
    workerName: masterName(worker, worker.workerName),
  }));
};

export const saveWorkerDirectory = async (entries: WorkerEntry[]): Promise<void> => {
  await writeLocal(WORKER_DIRECTORY_KEY, JSON.stringify(entries));
};

export const loadWorkerDirectory = async (): Promise<WorkerEntry[] | null> => {
  const stored = await readLocal(WORKER_DIRECTORY_KEY);

  if (stored === null) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) ? (parsed as WorkerEntry[]) : null;
  } catch {
    return null;
  }
};
