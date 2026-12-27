import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';

export type Worker = components['schemas']['Worker'];
export type PageMeta = components['schemas']['PageMeta'];

export interface WorkerListResult {
  items: Worker[];
  page: PageMeta;
}

export interface WorkerListQuery {
  q?: string;
  plantId?: number;
  departmentId?: number;
  includeInactive?: boolean;
  page?: number;
  size?: number;
}

export const workerKeys = {
  all: ['erp-employee'] as const,
  list: (query: WorkerListQuery) => ['erp-employee', 'list', query] as const,
  plants: ['erp-employee', 'lookup', 'plants'] as const,
  departments: ['erp-employee', 'lookup', 'departments'] as const,
};

export interface SelectOption {
  value: string;
  label: string;
}

const EMPTY_OPTIONS: SelectOption[] = [];

export const useWorkerList = (query: WorkerListQuery): UseQueryResult<WorkerListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workerKeys.list(query),
    queryFn: ({ signal }) =>
      runRequest(() => client.GET('/mdm/workers', { params: { query }, signal })),
  });
};

export const usePlantOptions = (): SelectOption[] => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: workerKeys.plants,
    queryFn: async ({ signal }) => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/plants', {
            params: { query: { includeInactive: true, page, size } },
            signal,
          }),
        ),
      );
      return data.items.map((item) => ({
        value: String(item.plantId),
        label: `${item.plantCode} · ${item.plantName}`,
      }));
    },
  });
  return query.data ?? EMPTY_OPTIONS;
};

export const useDepartmentOptions = (): SelectOption[] => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: workerKeys.departments,
    queryFn: async ({ signal }) => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/departments', {
            params: { query: { includeInactive: true, page, size } },
            signal,
          }),
        ),
      );
      return data.items.map((item) => ({
        value: String(item.departmentId),
        label: `${item.departmentCode} · ${item.departmentName}`,
      }));
    },
  });
  return query.data ?? EMPTY_OPTIONS;
};
