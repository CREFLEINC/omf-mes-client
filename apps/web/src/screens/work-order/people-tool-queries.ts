import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

type Mold = components['schemas']['Mold'];
type Worker = components['schemas']['Worker'];
type PageMeta = components['schemas']['PageMeta'];

export interface WorkOrderMoldFact {
  moldId: number;
  plantId: number;
  moldCode: string;
  moldName: string;
  toolTypeCode: string;
  availableShotCount: number | null;
  statusCode: string;
  isActive: boolean;
}

export interface WorkOrderWorkerFact {
  workerId: number;
  workerNo: string;
  workerName: string;
  businessUnitId: number;
  plantId: number;
  departmentId: number | null;
  statusCode: string;
  isActive: boolean;
}

export interface WorkOrderPeopleToolList<TItem> {
  items: TItem[];
  page: PageMeta;
  truncated: boolean;
}

export const workOrderPeopleToolKeys = {
  all: ['work-order-people-tools'] as const,
  molds: (plantId: number | null, page: number) =>
    ['work-order-people-tools', 'molds', plantId, page] as const,
  workers: (plantId: number | null, page: number, term: string, size: number) =>
    ['work-order-people-tools', 'workers', plantId, page, term, size] as const,
  worker: (workerId: number | null) => ['work-order-people-tools', 'worker', workerId] as const,
  mold: (moldId: number | null) => ['work-order-people-tools', 'mold', moldId] as const,
};

export const WORKER_PAGE_SIZE = 200;

export const toWorkOrderMoldFact = (mold: Mold): WorkOrderMoldFact => ({
  moldId: mold.moldId,
  plantId: mold.plantId,
  moldCode: mold.moldCode,
  moldName: mold.moldName,
  toolTypeCode: mold.toolTypeCode,
  availableShotCount: mold.availableShotCount ?? null,
  statusCode: mold.statusCode,
  isActive: mold.isActive,
});

export const toWorkOrderWorkerFact = (worker: Worker): WorkOrderWorkerFact => ({
  workerId: worker.workerId,
  workerNo: worker.workerNo,
  workerName: worker.workerName,
  businessUnitId: worker.businessUnitId,
  plantId: worker.plantId,
  departmentId: worker.departmentId ?? null,
  statusCode: worker.statusCode,
  isActive: worker.isActive,
});

const toPeopleToolList = <TSource, TFact>(
  response: { items: TSource[]; page: PageMeta },
  toFact: (item: TSource) => TFact,
): WorkOrderPeopleToolList<TFact> => ({
  items: response.items.map(toFact),
  page: response.page,
  truncated: response.page.total > response.items.length,
});

export const useWorkOrderMolds = (
  plantId: number | null,
  page: number,
): UseQueryResult<WorkOrderPeopleToolList<WorkOrderMoldFact>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderPeopleToolKeys.molds(plantId, page),
    enabled: plantId !== null,
    queryFn: async ({ signal }) => {
      if (plantId === null) {
        throw new Error('A plant is required to load molds.');
      }

      return toPeopleToolList(
        await runRequest(() =>
          client.GET('/mdm/molds', {
            params: { query: { plantId, toolTypeCode: 'MOLD', includeInactive: true, page } },
            signal,
          }),
        ),
        toWorkOrderMoldFact,
      );
    },
  });
};

export const useWorkOrderWorkers = (
  plantId: number | null,
  page: number,
  term = '',
  size: number = WORKER_PAGE_SIZE,
): UseQueryResult<WorkOrderPeopleToolList<WorkOrderWorkerFact>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderPeopleToolKeys.workers(plantId, page, term, size),
    enabled: plantId !== null,
    queryFn: async ({ signal }) => {
      if (plantId === null) {
        throw new Error('A plant is required to load workers.');
      }

      return toPeopleToolList(
        await runRequest(() =>
          client.GET('/mdm/workers', {
            params: {
              query: {
                plantId,
                ...(term === '' ? {} : { q: term }),
                includeInactive: true,
                page,
                size,
              },
            },
            signal,
          }),
        ),
        toWorkOrderWorkerFact,
      );
    },
  });
};

export const useWorkOrderWorker = (
  workerId: number | null,
): UseQueryResult<WorkOrderWorkerFact> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderPeopleToolKeys.worker(workerId),
    enabled: workerId !== null,
    queryFn: async ({ signal }) => {
      if (workerId === null) {
        throw new Error('A worker is required to load the worker.');
      }

      const detail = await runRequest(() =>
        client.GET('/mdm/workers/{workerId}', { params: { path: { workerId } }, signal }),
      );

      return toWorkOrderWorkerFact(detail.worker);
    },
  });
};

export const useWorkOrderMold = (moldId: number | null): UseQueryResult<WorkOrderMoldFact> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderPeopleToolKeys.mold(moldId),
    enabled: moldId !== null,
    queryFn: async ({ signal }) => {
      if (moldId === null) {
        throw new Error('A mold id is required to load the mold.');
      }

      const detail = await runRequest(() =>
        client.GET('/mdm/molds/{moldId}', { params: { path: { moldId } }, signal }),
      );

      return toWorkOrderMoldFact(detail.mold);
    },
  });
};
