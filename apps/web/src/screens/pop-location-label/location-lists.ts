import type { LocationLabelTargetQuery, LocationLabelZoneQuery } from '@omf-mes/api-client';
import { hashKey, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { keepWhilePaging, usePaused, usePcPage } from '../../patterns/pop-pc';
import { runRequest } from '../../patterns/request';
import type { Period } from '../pop-work-history/period';
import { buildZones } from './location-layout';
import { popLocationLabelKeys, useLocations } from './queries';
import type { LocationUsage } from './types';
import type { LocationLabel } from './use-location-label';
import { scopeQueryOf, zoneNodesFrom } from './zone-tree';

type ListSource = Pick<LocationLabel, 'warehouseId' | 'usage' | 'search' | 'see'>;

export const useLocationTree = ({ warehouseId, usage, search, see }: ListSource) => {
  const locations = useLocations(warehouseId, usage, search);
  const leaves = useMemo(() => locations.data?.leaves ?? [], [locations.data]);
  const zones = useMemo(
    () => buildZones(locations.data?.all ?? [], leaves),
    [locations.data, leaves],
  );

  useEffect(() => {
    see(leaves);
  }, [leaves, see]);

  return { locations, leaves, zones };
};

export const OUTPUTS = ['all', 'unprinted', 'printed'] as const;
export type Output = (typeof OUTPUTS)[number];

const SEARCH_PAUSE_MS = 250;
const USAGE_PARAMS = {
  active: 'ACTIVE',
  inactive: 'INACTIVE',
  all: 'ALL',
} as const satisfies Record<LocationUsage, string>;
const STATE_PARAMS = {
  all: {},
  unprinted: { labelState: 'UNPRINTED' },
  printed: { labelState: 'PRINTED' },
} as const satisfies Record<Output, object>;

export const useLocationPage = (
  { warehouseId, usage, search, see }: ListSource,
  {
    scope,
    output,
    dates,
    onPageChange,
  }: { scope: string; output: Output; dates: Period | null; onPageChange: () => void },
) => {
  const { client } = useApiClient();
  const q = usePaused(search.trim(), SEARCH_PAUSE_MS);
  const zoneQuery: LocationLabelZoneQuery | null =
    warehouseId === null
      ? null
      : { warehouseId, usage: USAGE_PARAMS[usage], ...(q === '' ? {} : { q }) };
  const query: LocationLabelTargetQuery | null =
    zoneQuery === null
      ? null
      : {
          ...zoneQuery,
          ...scopeQueryOf(scope),
          ...STATE_PARAMS[output],
          ...(dates === null ? {} : { lastIssuedDateFrom: dates.from, lastIssuedDateTo: dates.to }),
        };
  const listKey = popLocationLabelKeys.targets(query);
  const page = usePcPage(query, onPageChange);
  const list = useQuery({
    queryKey: [...listKey, page.page, page.size],
    enabled: query !== null,
    placeholderData: keepWhilePaging(listKey),
    queryFn: ({ signal }) => {
      if (query === null) throw new Error('창고를 고르기 전에는 위치를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/app/location-label-targets', {
          params: { query: { ...query, page: page.page, size: page.size } },
          signal,
        }),
      );
    },
  });
  const zones = useQuery({
    queryKey: popLocationLabelKeys.zones(zoneQuery),
    enabled: zoneQuery !== null,
    queryFn: ({ signal }) => {
      if (zoneQuery === null) throw new Error('창고를 고르기 전에는 위치를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/app/location-label-zones', { params: { query: zoneQuery }, signal }),
      );
    },
  });
  const zoneNodes = useMemo(
    () => (zones.data === undefined ? [] : zoneNodesFrom(zones.data)),
    [zones.data],
  );
  const rows = useMemo(() => list.data?.items ?? [], [list.data]);

  useEffect(() => {
    if (warehouseId !== null) see(rows.map(({ location }) => ({ ...location, warehouseId })));
  }, [rows, see, warehouseId]);

  return {
    q,
    page,
    rows,
    total: list.data?.page.total,
    zones: zoneNodes,
    gridKey: hashKey([query, page.page]),
    isPending: list.isPending,
    isError: list.isError,
    isZonesError: zones.isLoadingError,
    refetch: (): void => {
      void list.refetch();
      void zones.refetch();
    },
  };
};
