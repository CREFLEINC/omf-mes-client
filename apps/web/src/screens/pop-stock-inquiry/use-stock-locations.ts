import type { LocationStock, LocationStockQuery, LocationStockZoneList } from '@omf-mes/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { keepWhilePaging, usePcPage } from '../../patterns/pop-pc';
import { runRequest } from '../../patterns/request';
import { WHOLE_WAREHOUSE, scopeQueryOf, zoneNodesFrom } from '../pop-location-label/zone-tree';
import { popStockKeys } from './queries';

export const LOCATION_STOCKS = ['all', 'stocked', 'empty'] as const;
export type LocationStockChoice = (typeof LOCATION_STOCKS)[number];

const STOCK_PARAMS = { all: 'ALL', stocked: 'STOCKED', empty: 'EMPTY' } as const;

export interface LocationStockRow extends LocationStock {
  isRackStart: boolean;
}

const rackKeyOf = ({ zone, rack }: LocationStock): number | null =>
  (rack ?? zone)?.locationId ?? null;

const withRackStarts = (items: readonly LocationStock[]): LocationStockRow[] =>
  items.map((item, index) => {
    const before = items[index - 1];

    return { ...item, isRackStart: before !== undefined && rackKeyOf(before) !== rackKeyOf(item) };
  });

const useZonesQuery = () => {
  const { client } = useApiClient();

  return (warehouseId: number | null, text: string | null) => ({
    queryKey: popStockKeys.locationZones(warehouseId, text),
    queryFn: async (): Promise<LocationStockZoneList> => {
      if (warehouseId === null) throw new Error('창고를 고르기 전에는 위치를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/inventory/location-stock-zones', {
          params: { query: { warehouseId, ...(text === null ? {} : { q: text }) } },
        }),
      );
    },
  });
};

export const useStockLocations = ({
  warehouseId,
  qualityStatusCode,
  text,
  onPageChange,
}: {
  warehouseId: number | null;
  qualityStatusCode: string | null;
  text: string | null;
  onPageChange: () => void;
}) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const zonesQuery = useZonesQuery();
  const [scope, setScope] = useState(WHOLE_WAREHOUSE);
  const [choice, setChoice] = useState<LocationStockChoice>('all');

  const query: LocationStockQuery | null =
    warehouseId === null
      ? null
      : {
          warehouseId,
          stock: STOCK_PARAMS[choice],
          ...scopeQueryOf(scope),
          ...(qualityStatusCode === null ? {} : { qualityStatusCode }),
          ...(text === null ? {} : { q: text }),
        };
  const listKey = popStockKeys.locationStocks(query);
  const page = usePcPage(query, onPageChange);
  const list = useQuery({
    queryKey: [...listKey, page.page, page.size],
    enabled: query !== null,
    placeholderData: keepWhilePaging(listKey),
    queryFn: ({ signal }) => {
      if (query === null) throw new Error('창고를 고르기 전에는 재고를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/inventory/location-stocks', {
          params: { query: { ...query, page: page.page, size: page.size } },
          signal,
        }),
      );
    },
  });
  const zones = useQuery({ ...zonesQuery(warehouseId, text), enabled: warehouseId !== null });
  const zoneNodes = useMemo(
    () => (zones.data === undefined ? [] : zoneNodesFrom(zones.data)),
    [zones.data],
  );
  const rows = useMemo(() => withRackStarts(list.data?.items ?? []), [list.data]);

  return {
    zones: zoneNodes,
    scope,
    choice,
    page,
    rows,
    total: list.data?.page.total,
    summary: list.data?.summary,
    isPending: list.isPending,
    isError: list.isError,
    isZonesError: zones.isLoadingError,
    changeScope: setScope,
    changeChoice: setChoice,
    restart: (): void => {
      setScope(WHOLE_WAREHOUSE);
      page.onPage(1);
    },
    hasLocation: async (value: string): Promise<boolean> => {
      const found = await queryClient.fetchQuery(zonesQuery(warehouseId, value));

      return found.locationCount > 0;
    },
    refetch: (): void => {
      void list.refetch();
      void zones.refetch();
    },
  };
};
