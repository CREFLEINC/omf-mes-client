import type { components, ItemResourceMap } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

type ItemUomConversionListResponse = components['schemas']['ItemUomConversionListResponse'];

export const subsidiaryKeys = {
  uomConversions: (itemId: number) => ['item-extended-attrs-uom-conversions', itemId] as const,
  itemResourceMaps: (itemId: number, plantId: number) =>
    ['item-extended-attrs-item-resource-maps', itemId, plantId] as const,
  itemResourceMapsOfItem: (itemId: number) =>
    ['item-extended-attrs-item-resource-maps', itemId] as const,
};

export const uomConversionsPath = (itemId: number): string =>
  `/mdm/items/${String(itemId)}/uom-conversions`;

export const useUomConversions = (
  itemId: number | null,
  enabled: boolean,
): UseQueryResult<ItemUomConversionListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: subsidiaryKeys.uomConversions(itemId ?? 0),
    enabled: enabled && itemId !== null,
    queryFn: ({ signal }) => {
      if (itemId === null) {
        throw new Error('품목을 고르기 전에는 단위 환산을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/items/{itemId}/uom-conversions', { params: { path: { itemId } }, signal }),
      );
    },
  });
};

export const useItemResourceMaps = (
  itemId: number | null,
  plantId: number | null,
  enabled: boolean,
): UseQueryResult<{ items: ItemResourceMap[] }> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: subsidiaryKeys.itemResourceMaps(itemId ?? 0, plantId ?? 0),
    enabled: enabled && itemId !== null && plantId !== null,
    queryFn: ({ signal }) => {
      if (itemId === null || plantId === null) {
        throw new Error('품목과 공장을 고르기 전에는 설비·금형 매핑을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/item-resource-maps', {
          params: { query: { itemId, plantId, includeInactive: true } },
          signal,
        }),
      );
    },
  });
};
