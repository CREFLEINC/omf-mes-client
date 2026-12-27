import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import type { CodeAdapter } from './adapters';
import type {
  CodeDetailResult,
  CodeFilters,
  CodeListResult,
  HierarchyCode,
  PageMeta,
} from './types';

export const mappingKeys = {
  all: ['defect-process-mappings'] as const,
  defects: ['defect-process-mappings', 'defects'] as const,
  processes: ['defect-process-mappings', 'processes'] as const,
};

export const useCodeList = (
  adapter: CodeAdapter,
  filters: CodeFilters,
): UseQueryResult<CodeListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: adapter.keys.list(filters),
    queryFn: () =>
      filters.inactiveOnly || (!adapter.serverProcessFilter && filters.processId !== '')
        ? fetchFilteredOnScreen(adapter, client, filters)
        : adapter.fetchList(client, filters),
  });
};

const fetchFilteredOnScreen = async (
  adapter: CodeAdapter,
  client: Parameters<CodeAdapter['fetchList']>[0],
  filters: CodeFilters,
): Promise<CodeListResult> => {
  const all = await fetchAllPages((page, size) =>
    adapter.fetchList(client, {
      ...filters,
      includeInactive: filters.includeInactive || filters.inactiveOnly,
      page,
      size,
    }),
  );
  const matched = all.items.filter(
    (item) =>
      (!filters.inactiveOnly || !item.isActive) &&
      (adapter.serverProcessFilter ||
        filters.processId === '' ||
        String(item.processId ?? '') === filters.processId),
  );
  const start = (filters.page - 1) * filters.size;

  return {
    items: matched.slice(start, start + filters.size),
    page: { page: filters.page, size: filters.size, total: matched.length },
  };
};

export const useCodeDetail = (
  adapter: CodeAdapter,
  id: number | null,
): UseQueryResult<CodeDetailResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: adapter.keys.detail(id ?? 0),
    enabled: id !== null,
    queryFn: () => {
      if (id === null) {
        throw new Error('코드를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return adapter.fetchDetail(client, id);
    },
  });
};

export const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export interface CodeOptionsResult {
  items: HierarchyCode[];
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
}

const EMPTY_ITEMS: HierarchyCode[] = [];

export const useCodeOptions = (adapter: CodeAdapter, enabled: boolean): CodeOptionsResult => {
  const { client } = useApiClient();

  const options = useQuery({
    queryKey: adapter.keys.options,
    enabled,
    queryFn: () => adapter.fetchAllForOptions(client),
  });

  const data = options.data;

  return {
    items: data?.items ?? EMPTY_ITEMS,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: options.isError,
    isLoading: enabled && options.isPending,
  };
};

export const useProcessLabels = (): ((processId: number | null | undefined) => string | null) => {
  const { client } = useApiClient();

  const processes = useQuery({
    queryKey: ['defect-cause-code', 'process-labels'],
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/processes', { params: { query: { page, size } }, signal }),
        ),
      ),
  });

  const byId = useMemo(
    () =>
      new Map(
        (processes.data?.items ?? []).map((process) => [
          process.processId,
          `${process.processCode} · ${process.processName}`,
        ]),
      ),
    [processes.data],
  );

  return (processId) => {
    if (processId === null || processId === undefined) return null;
    return byId.get(processId) ?? String(processId);
  };
};

/** 모든 불량코드와 그 사용 건수·연결 공정. */
export const useDefectCodesWithUsage = () => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: mappingKeys.defects,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/quality/defect-codes', {
            params: { query: { includeInactive: true, withUsage: true, page, size } },
            signal,
          }),
        ),
      ),
  });
};

export const useAllProcesses = () => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: mappingKeys.processes,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/processes', { params: { query: { page, size } }, signal }),
        ),
      ),
  });
};
