import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../api-context';
import { runRequest } from '../request';

export type ResourceKind = 'equipment' | 'mold';

export interface ResourceRow {
  id: number;
  plantId: number;
  code: string;
  name: string;
  productionLineId: number | null;
  isActive: boolean;
}

export interface ResourcePage {
  items: ResourceRow[];
  total: number;
}

export const RESOURCE_PAGE_SIZE = 20;

export const resourcePickerKeys = {
  search: (
    kind: ResourceKind,
    plantId: number | null,
    lineId: number | null,
    term: string,
    page: number,
  ) => ['resource-picker', kind, plantId, lineId, term, page] as const,
};

export const useResourceSearch = (
  kind: ResourceKind,
  plantId: number | null,
  lineId: number | null,
  term: string,
  page: number,
): UseQueryResult<ResourcePage> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: resourcePickerKeys.search(kind, plantId, lineId, term, page),
    enabled: plantId !== null,
    queryFn: async ({ signal }) => {
      if (plantId === null) throw new Error('A plant is required to search resources.');
      const q = term === '' ? {} : { q: term };

      if (kind === 'equipment') {
        const data = await runRequest(() =>
          client.GET('/mdm/equipments', {
            params: {
              query: {
                plantId,
                ...(lineId === null ? {} : { productionLineId: lineId }),
                ...q,
                page,
                size: RESOURCE_PAGE_SIZE,
              },
            },
            signal,
          }),
        );
        return {
          items: data.items.map((item) => ({
            id: item.equipmentId,
            plantId: item.plantId,
            code: item.equipmentCode,
            name: item.equipmentName,
            productionLineId: item.productionLineId ?? null,
            isActive: item.isActive,
          })),
          total: data.page.total,
        };
      }

      const data = await runRequest(() =>
        client.GET('/mdm/molds', {
          params: {
            query: {
              plantId,
              toolTypeCode: 'MOLD',
              ...q,
              page,
              size: RESOURCE_PAGE_SIZE,
            },
          },
          signal,
        }),
      );
      return {
        items: data.items.map((item) => ({
          id: item.moldId,
          plantId: item.plantId,
          code: item.moldCode,
          name: item.moldName,
          productionLineId: null,
          isActive: item.isActive,
        })),
        total: data.page.total,
      };
    },
  });
};
