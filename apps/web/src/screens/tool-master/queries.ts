import type { components } from '@omf-mes/api-client';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { Mold, ToolFilters } from './types';

type PageMeta = components['schemas']['PageMeta'];
type CodeValue = components['schemas']['CodeValue'];
type MoldDetailResponse = components['schemas']['MoldDetailResponse'];

export interface ToolListResponse {
  items: Mold[];
  page: PageMeta;
}

export interface ToolPaging {
  page: number;
  size: number;
}

export const toolKeys = {
  all: ['tools'] as const,
  list: (filters: ToolFilters, paging: ToolPaging) => ['tools', 'list', filters, paging] as const,
  detail: (moldId: number) => ['tools', 'detail', moldId] as const,
};

export const toolDetailPath = (moldId: number): string => `/mdm/molds/${String(moldId)}`;

const plantIdQuery = (value: string): { plantId: number } | Record<string, never> => {
  if (value === '') return {};
  const parsed = Number(value);

  return Number.isSafeInteger(parsed) && parsed > 0 ? { plantId: parsed } : {};
};

export const useToolList = (
  filters: ToolFilters,
  paging: ToolPaging,
  enabled = true,
): UseQueryResult<ToolListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: toolKeys.list(filters, paging),
    enabled,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/molds', {
          params: {
            query: {
              ...(filters.q === '' ? {} : { q: filters.q }),
              ...plantIdQuery(filters.plantId),
              ...(filters.toolTypeCode === '' ? {} : { toolTypeCode: filters.toolTypeCode }),
              ...(filters.guaranteedShotCountMissing ? { guaranteedShotCountMissing: true } : {}),
              ...(filters.pmDueOnly ? { pmDueOnly: true } : {}),
              sort: filters.sort,
              includeInactive: filters.includeInactive,
              page: paging.page,
              size: paging.size,
            },
          },
          signal,
        }),
      ),
  });
};

const isListTruncated = (data: { items: unknown[]; page: PageMeta } | undefined): boolean =>
  data !== undefined && data.page.total > data.items.length;

const CODE_VALUES_PAGE_SIZE = 200;

export const codeValueKeys = {
  group: (codeGroupCode: string) => ['code-values', codeGroupCode] as const,
};

export const useCodeValues = (codeGroupCode: string): UseQueryResult<CodeValue[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: codeValueKeys.group(codeGroupCode),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/code-values', {
          params: {
            query: { codeGroupCode, includeInactive: true, page: 1, size: CODE_VALUES_PAGE_SIZE },
          },
          signal,
        }),
      ).then((response) => response.items),
  });
};

export const useToolDetail = (moldId: number | null): UseQueryResult<MoldDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: toolKeys.detail(moldId ?? 0),
    enabled: moldId !== null,
    queryFn: ({ signal }) => {
      if (moldId === null) {
        throw new Error('툴을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/molds/{moldId}', { params: { path: { moldId } }, signal }),
      );
    },
  });
};

export interface PlantLookup {
  value: string;
  label: string;
  isActive: boolean;
}

export interface PlantLookupResult {
  plants: PlantLookup[];
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
}

const NO_PLANTS: PlantLookup[] = [];

export const usePlantLookup = (): PlantLookupResult => {
  const { client } = useApiClient();

  const plants = useQuery({
    queryKey: ['lookups', 'plants'] as const,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/plants', { params: { query: { includeInactive: true } }, signal }),
      ),
  });

  return {
    plants:
      plants.data?.items.map((item) => ({
        value: String(item.plantId),
        label: item.plantName,
        isActive: item.isActive,
      })) ?? NO_PLANTS,
    truncated: isListTruncated(plants.data),
    isError: plants.isError,
    isLoading: plants.isPending,
  };
};
