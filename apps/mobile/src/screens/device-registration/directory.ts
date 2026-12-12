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
  const entries: WorkerEntry[] = [];

  for (let page = 1; ; page += 1) {
    const data = await runRequest(() =>
      client.GET('/mdm/workers', {
        params: { query: { plantId, includeInactive: false, page, size: PAGE_SIZE } },
      }),
    );

    for (const worker of data.items) {
      entries.push({
        workerNo: worker.workerNo,
        workerName: masterName(worker, worker.workerName),
      });
    }

    if (data.items.length === 0 || entries.length >= data.page.total) {
      return entries;
    }
  }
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
