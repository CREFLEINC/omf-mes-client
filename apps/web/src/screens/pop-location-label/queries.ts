import type { LocationLabelTargetQuery, LocationLabelZoneQuery } from '@omf-mes/api-client';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { terminalPrinters } from '../../patterns/pop-terminal-printers';
import { runRequest } from '../../patterns/request';
import { searchLocations } from './location-search';
import {
  DOCUMENT_TYPE_CODE,
  REISSUE_REASON_GROUP_CODE,
  TARGET_TYPE_CODE,
  type CodeValue,
  type DocumentIssueSummary,
  type Location,
  type Printer,
  type LocationUsage,
  type Warehouse,
} from './types';
import { withoutSystemReissueReasons } from '../../patterns/reissue-reasons';
import { fetchWarehouseList } from '../../patterns/warehouse-list';

export const popLocationLabelKeys = {
  all: ['pop-location-label'] as const,
  warehouses: ['pop-location-label', 'warehouses'] as const,
  locations: (warehouseId: number, usage: LocationUsage) =>
    ['pop-location-label', 'locations', warehouseId, usage] as const,
  allTargets: ['pop-location-label', 'targets'] as const,
  targets: (query: LocationLabelTargetQuery | null) =>
    ['pop-location-label', 'targets', query] as const,
  zones: (query: LocationLabelZoneQuery | null) => ['pop-location-label', 'zones', query] as const,
  printers: ['pop-location-label', 'printers'] as const,
  reissueReasons: ['pop-location-label', 'reissue-reasons'] as const,
  summaries: ['pop-location-label', 'summary'] as const,
  summary: (targetIds: readonly number[]) =>
    ['pop-location-label', 'summary', [...targetIds].sort((a, b) => a - b).join(',')] as const,
};

const isOutsideWarehouse = (warehouse: Warehouse): boolean =>
  warehouse.isExternal || warehouse.warehouseCode.startsWith('OH');

export const orderWarehouses = (warehouses: readonly Warehouse[]): Warehouse[] =>
  [...warehouses].sort(
    (left, right) =>
      Number(isOutsideWarehouse(left)) - Number(isOutsideWarehouse(right)) ||
      left.warehouseCode.localeCompare(right.warehouseCode),
  );

export const useWarehouses = (): UseQueryResult<Warehouse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: popLocationLabelKeys.warehouses,
    queryFn: async (context) => {
      const data = await fetchWarehouseList(context, client, { includeInactive: false });

      return orderWarehouses(data.items);
    },
  });
};

export interface LocationList {
  all: Location[];
  leaves: Location[];
}

export const useLocations = (
  warehouseId: number | null,
  usage: LocationUsage,
  search: string,
): UseQueryResult<LocationList> => {
  const { client } = useApiClient();
  const select = useCallback(
    (data: LocationList): LocationList => ({
      all: data.all,
      leaves: searchLocations(data.leaves, search),
    }),
    [search],
  );

  return useQuery({
    queryKey: popLocationLabelKeys.locations(warehouseId ?? 0, usage),
    enabled: warehouseId !== null,
    queryFn: async ({ signal }): Promise<LocationList> => {
      if (warehouseId === null) {
        throw new Error('창고를 고르기 전에는 위치를 조회하지 않습니다.');
      }

      const { items } = await fetchAllPages((pageNo, size) =>
        runRequest(() =>
          client.GET('/mdm/locations', {
            params: {
              query: { warehouseId, includeInactive: usage !== 'active', page: pageNo, size },
            },
            signal,
          }),
        ).then((data) => ({
          items: data.items,
          page: data.page ?? { page: pageNo, size, total: data.items.length },
        })),
      );

      const parentIds = new Set(items.map((location) => location.parentLocationId));

      return {
        all: items,
        leaves: items.filter(
          (location) =>
            location.isLeaf &&
            !parentIds.has(location.locationId) &&
            (usage !== 'inactive' || !location.isActive),
        ),
      };
    },
    select,
  });
};

export const usePrinters = (): UseQueryResult<Printer[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: popLocationLabelKeys.printers,
    queryFn: async ({ signal }) => {
      const local = await terminalPrinters();

      if (local !== null) return local;

      const data = await runRequest(() =>
        client.GET('/app/printers', {
          params: { query: { documentTypeCode: DOCUMENT_TYPE_CODE } },
          signal,
        }),
      );

      return data.items;
    },
  });
};

const REISSUE_REASON_PAGE_SIZE = 100;

export const useReissueReasons = (enabled: boolean): UseQueryResult<CodeValue[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: popLocationLabelKeys.reissueReasons,
    enabled,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: {
            query: {
              codeGroupCode: REISSUE_REASON_GROUP_CODE,
              page: 1,
              size: REISSUE_REASON_PAGE_SIZE,
            },
          },
          signal,
        }),
      );

      return withoutSystemReissueReasons(data.items);
    },
  });
};

const SUMMARY_BATCH = 100;

export interface IssueCounts {
  countOf: ReadonlyMap<number, number>;
  summaryOf: ReadonlyMap<number, DocumentIssueSummary>;
  isPending: boolean;
  isError: boolean;
  refetch: () => void;
}

export const useIssueCounts = (targetIds: readonly number[]): IssueCounts => {
  const { client } = useApiClient();
  const batches = Array.from({ length: Math.ceil(targetIds.length / SUMMARY_BATCH) }, (_, index) =>
    targetIds.slice(index * SUMMARY_BATCH, (index + 1) * SUMMARY_BATCH),
  );
  const results = useQueries({
    queries: batches.map((ids) => ({
      queryKey: popLocationLabelKeys.summary(ids),
      queryFn: async ({ signal }): Promise<DocumentIssueSummary[]> => {
        const data = await runRequest(() =>
          client.GET('/app/document-issues/summary', {
            params: {
              query: {
                targetTypeCode: TARGET_TYPE_CODE,
                targetIds: ids,
                documentTypeCode: DOCUMENT_TYPE_CODE,
              },
            },
            signal,
          }),
        );

        return data.items;
      },
    })),
  });

  const summaries = results.flatMap((each) => each.data ?? []);

  return {
    countOf: new Map(summaries.map((each) => [each.targetId, each.issueCount])),
    summaryOf: new Map(summaries.map((each) => [each.targetId, each])),
    isPending: results.some((each) => each.isPending),
    isError: results.some((each) => each.isError),
    refetch: () => {
      for (const each of results) if (each.isError) void each.refetch();
    },
  };
};
