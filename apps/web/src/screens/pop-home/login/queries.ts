import type { ApiClient } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../../patterns/api-context';
import { runRequest } from '../../../patterns/request';
import type { WorkerResponse } from './verify';

type Client = ApiClient['client'];

const ALL_KEY = ['pop-home-login'] as const;

export const workerAssignmentKeys = {
  all: ALL_KEY,
  worker: (workerNo: string) => [...ALL_KEY, 'worker', workerNo] as const,
  terminal: (terminalId: number) => [...ALL_KEY, 'terminal', terminalId] as const,
  directory: (plantId: number) => [...ALL_KEY, 'directory', plantId] as const,
};

const DIRECTORY_PAGE_SIZE = 500;

const fetchWorkers = (client: Client, workerNo: string): Promise<WorkerResponse[]> =>
  runRequest(() =>
    client.GET('/mdm/workers', {
      params: { query: { workerNo: workerNo.trim(), includeInactive: true, page: 1, size: 2 } },
    }),
  ).then((response) => response.items);

export const useWorkerLookup = (workerNo: string | null): UseQueryResult<WorkerResponse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workerAssignmentKeys.worker(workerNo ?? ''),
    queryFn: () => fetchWorkers(client, workerNo as string),
    enabled: workerNo !== null,
  });
};

const fetchDirectory = (client: Client, plantId: number): Promise<WorkerResponse[]> =>
  runRequest(() =>
    client.GET('/mdm/workers', {
      params: { query: { plantId, includeInactive: false, page: 1, size: DIRECTORY_PAGE_SIZE } },
    }),
  ).then((response) => response.items);

export const useWorkerDirectory = (
  plantId: number | null,
  isOnline: boolean,
): UseQueryResult<WorkerResponse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workerAssignmentKeys.directory(plantId ?? 0),
    queryFn: () => fetchDirectory(client, plantId as number),
    enabled: plantId !== null && isOnline,
  });
};

const fetchTerminal = (client: Client, terminalId: number) =>
  runRequest(() => client.GET('/mdm/terminals/{terminalId}', { params: { path: { terminalId } } }));

export const useTerminal = (terminalId: number | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workerAssignmentKeys.terminal(terminalId ?? 0),
    queryFn: () => fetchTerminal(client, terminalId as number),
    enabled: terminalId !== null,
  });
};
