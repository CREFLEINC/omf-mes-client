import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

type BomComponentDetailResponse = components['schemas']['BomComponentDetailResponse'];

export const bomKeys = {
  all: ['item-extended-attrs-boms'] as const,
  components: (bomId: number) => ['item-extended-attrs-boms', 'components', bomId] as const,
  component: (bomId: number, bomComponentId: number) =>
    ['item-extended-attrs-boms', 'components', bomId, bomComponentId] as const,
};

export const bomComponentDetailPath = (bomId: number, bomComponentId: number): string =>
  `/planning/boms/${String(bomId)}/components/${String(bomComponentId)}`;

export const useBomComponentDetail = (
  bomId: number | null,
  bomComponentId: number | null,
): UseQueryResult<BomComponentDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: bomKeys.component(bomId ?? 0, bomComponentId ?? 0),
    enabled: bomId !== null && bomComponentId !== null,
    queryFn: ({ signal }) => {
      if (bomId === null || bomComponentId === null) {
        throw new Error('편집 창을 열기 전에는 구성품 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/planning/boms/{bomId}/components/{bomComponentId}', {
          params: { path: { bomId, bomComponentId } },
          signal,
        }),
      );
    },
  });
};
