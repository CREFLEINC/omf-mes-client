import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { terminalPrinters } from '../../patterns/pop-terminal-printers';
import { runRequest } from '../../patterns/request';
import {
  DOCUMENT_TYPE_CODE,
  LOCATION_PAGE_SIZE,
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

export const popLocationLabelKeys = {
  all: ['pop-location-label'] as const,
  warehouses: ['pop-location-label', 'warehouses'] as const,
  locations: (warehouseId: number, usage: LocationUsage, page: number) =>
    ['pop-location-label', 'locations', warehouseId, usage, page] as const,
  inactiveLocations: (warehouseId: number) =>
    ['pop-location-label', 'locations', warehouseId, 'inactive'] as const,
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
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { includeInactive: false } } }),
      );

      return orderWarehouses(data.items);
    },
  });
};

export interface LocationPage {
  items: Location[];
  total: number;
}

export const useLocations = (
  warehouseId: number | null,
  usage: LocationUsage,
  page: number,
): UseQueryResult<LocationPage> => {
  const { client } = useApiClient();
  const isInactive = usage === 'inactive';

  return useQuery<LocationPage | Location[], Error, LocationPage>({
    queryKey: isInactive
      ? popLocationLabelKeys.inactiveLocations(warehouseId ?? 0)
      : popLocationLabelKeys.locations(warehouseId ?? 0, usage, page),
    enabled: warehouseId !== null,
    queryFn: async () => {
      if (warehouseId === null) {
        throw new Error('창고를 고르기 전에는 위치를 조회하지 않습니다.');
      }

      const fetchPage = (pageNo: number, size: number) =>
        runRequest(() =>
          client.GET('/mdm/locations', {
            params: {
              query: { warehouseId, includeInactive: usage !== 'active', page: pageNo, size },
            },
          }),
        ).then((data) => ({
          items: data.items,
          page: data.page ?? { page: pageNo, size, total: data.items.length },
        }));

      if (isInactive) {
        const all = await fetchAllPages(fetchPage);

        return all.items.filter((location) => !location.isActive);
      }

      const data = await fetchPage(page, LOCATION_PAGE_SIZE);

      return { items: data.items, total: data.page.total };
    },
    select: (data) =>
      Array.isArray(data)
        ? {
            items: data.slice((page - 1) * LOCATION_PAGE_SIZE, page * LOCATION_PAGE_SIZE),
            total: data.length,
          }
        : data,
  });
};

export const usePrinters = (): UseQueryResult<Printer[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: popLocationLabelKeys.printers,
    queryFn: async () => {
      const local = await terminalPrinters();

      if (local !== null) return local;

      const data = await runRequest(() =>
        client.GET('/app/printers', {
          params: { query: { documentTypeCode: DOCUMENT_TYPE_CODE } },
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
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: {
            query: {
              codeGroupCode: REISSUE_REASON_GROUP_CODE,
              page: 1,
              size: REISSUE_REASON_PAGE_SIZE,
            },
          },
        }),
      );

      return withoutSystemReissueReasons(data.items);
    },
  });
};

export const useIssueSummary = (
  targetIds: readonly number[],
  enabled: boolean,
): UseQueryResult<DocumentIssueSummary[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: popLocationLabelKeys.summary(targetIds),
    enabled: enabled && targetIds.length > 0,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/app/document-issues/summary', {
          params: {
            query: {
              targetTypeCode: TARGET_TYPE_CODE,
              targetIds: [...targetIds],
              documentTypeCode: DOCUMENT_TYPE_CODE,
            },
          },
        }),
      );

      return data.items;
    },
  });
};
