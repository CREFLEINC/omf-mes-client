import type { components } from '@omf-mes/api-client';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import { runRequest } from '../../patterns/request';
import type { XrfMaterial } from './material-form';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

type PageMeta = components['schemas']['PageMeta'];
type CodeValue = components['schemas']['CodeValue'];

export interface XrfMaterialFilters {
  q: string;
  includeInactive: boolean;
}

export const defaultXrfMaterialFilters: XrfMaterialFilters = { q: '', includeInactive: false };

export interface XrfMaterialListResponse {
  items: XrfMaterial[];
  page: PageMeta;
}

export const xrfMaterialKeys = {
  all: ['xrf-materials'] as const,
  list: (filters: XrfMaterialFilters) => ['xrf-materials', 'list', filters] as const,
  detail: (xrfMaterialId: number) => ['xrf-materials', 'detail', xrfMaterialId] as const,
};

export const xrfMaterialDetailPath = (xrfMaterialId: number): string =>
  `/quality/xrf-materials/${String(xrfMaterialId)}`;

export const useXrfMaterialList = (
  filters: XrfMaterialFilters,
  enabled = true,
): UseQueryResult<XrfMaterialListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: xrfMaterialKeys.list(filters),
    enabled,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/quality/xrf-materials', {
            params: {
              query: {
                ...(filters.q.trim() === '' ? {} : { q: filters.q.trim() }),
                includeInactive: filters.includeInactive,
                page,
                size,
              },
            },
            signal,
          }),
        ),
      ),
  });
};

export const useXrfMaterialDetail = (xrfMaterialId: number | null): UseQueryResult<XrfMaterial> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: xrfMaterialKeys.detail(xrfMaterialId ?? 0),
    enabled: xrfMaterialId !== null,
    queryFn: ({ signal }) => {
      if (xrfMaterialId === null) throw new Error('재질을 고르기 전에는 상세를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/quality/xrf-materials/{xrfMaterialId}', {
          params: { path: { xrfMaterialId } },
          signal,
        }),
      );
    },
  });
};

export const XRF_ELEMENT_GROUP = 'XRF_ELEMENT';

export const useXrfElements = (): UseQueryResult<CodeValue[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['code-values', XRF_ELEMENT_GROUP] as const,
    queryFn: (context) =>
      fetchCodeValueList(context, client, {
        codeGroupCode: XRF_ELEMENT_GROUP,
        includeInactive: true,
      }).then((response) => response.items),
  });
};
