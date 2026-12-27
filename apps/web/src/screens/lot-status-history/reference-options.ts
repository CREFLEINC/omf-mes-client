import { getItem, type ApiClient, type components } from '@omf-mes/api-client';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { activeLocale, messages } from '@omf-mes/i18n';

import { useApiClient } from '../../patterns/api-context';
import {
  lookupDisplayLabel,
  toLookupDisplayState,
  type LookupSource,
} from '../../patterns/lookup-display';
import { runRequest, toApiError } from '../../patterns/request';
import type { SharedMasterReader } from '../../patterns/shared-master-list';
import { fetchWarehouseList } from '../../patterns/warehouse-list';
import { locationOptionLabel } from '../../patterns/location-label';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

export interface ReferenceOption {
  value: string;
  label: string;
  isActive: boolean;
  plantId?: number;
  code?: string;
  name?: string;
}

export interface ReferenceOptionsResult {
  entries: readonly ReferenceOption[];
  isTruncated: boolean;
}

export const referenceOptionKeys = {
  warehouses: ['lot-status-history', 'reference-options', 'warehouses'] as const,
  items: ['lot-status-history', 'reference-options', 'items'] as const,
  itemDetail: (itemId: number) =>
    ['lot-status-history', 'reference-options', 'item', itemId] as const,
  locations: (warehouseId: number | null) =>
    ['lot-status-history', 'reference-options', 'locations', warehouseId] as const,
};

type Client = ApiClient['client'];
type PageMeta = components['schemas']['PageMeta'];

const toResult = <Value>(
  values: readonly Value[],
  page: PageMeta,
  toOption: (value: Value) => ReferenceOption,
): ReferenceOptionsResult => ({
  entries: values.map(toOption),
  isTruncated: page.total > values.length,
});

const fetchWarehouseOptions = async (
  reader: SharedMasterReader,
  client: Client,
): Promise<ReferenceOptionsResult> => {
  const data = await fetchWarehouseList(reader, client, { includeInactive: true });

  return toResult(data.items, data.page, (value) => ({
    value: String(value.warehouseId),
    label: `${value.warehouseCode} · ${value.warehouseName}`,
    isActive: value.isActive,
    plantId: value.plantId,
  }));
};

export const useWarehouseReferenceOptions = (): UseQueryResult<ReferenceOptionsResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: referenceOptionKeys.warehouses,
    queryFn: (context) => fetchWarehouseOptions(context, client),
  });
};

const fetchItemOptions = async (
  client: Client,
  signal?: AbortSignal,
): Promise<ReferenceOptionsResult> => {
  const data = await runRequest(() =>
    client.GET('/mdm/items', { params: { query: { includeInactive: true } }, signal }),
  );

  return toResult(data.items, data.page, (value) => ({
    value: String(value.itemId),
    label: `${value.itemCode} · ${value.itemName}`,
    isActive: value.isActive,
  }));
};

export const useItemReferenceOptions = (): UseQueryResult<ReferenceOptionsResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: referenceOptionKeys.items,
    queryFn: ({ signal }) => fetchItemOptions(client, signal),
  });
};

const isNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 404;
};

export const useItemNameSources = (
  itemIds: readonly number[],
): ReadonlyMap<number, LookupSource<ReferenceOption>> => {
  const { client } = useApiClient();
  const uniqueIds = [...new Set(itemIds)];

  const results = useQueries({
    queries: uniqueIds.map((itemId) => ({
      queryKey: referenceOptionKeys.itemDetail(itemId),
      queryFn: () => runRequest(() => getItem(client, itemId)),
    })),
  });

  return new Map(
    uniqueIds.map((itemId, index): [number, LookupSource<ReferenceOption>] => {
      const result = results[index];
      const item = result?.data?.item;

      return [
        itemId,
        {
          entries:
            item === undefined
              ? []
              : [
                  {
                    value: String(itemId),
                    label: `${item.itemCode} · ${item.itemName}`,
                    isActive: item.isActive,
                    code: item.itemCode,
                    name: item.itemName,
                  },
                ],
          isError: result?.isError === true && !isNotFound(result.error),
          isLoading: result === undefined || result.isPending,
        },
      ];
    }),
  );
};

export const itemCodeAndName = (
  source: LookupSource<ReferenceOption>,
  itemId: number,
): { code: string; name: string } => {
  const entry =
    toLookupDisplayState(source, itemId).kind === 'named'
      ? source.entries.find((each) => each.value === String(itemId))
      : undefined;
  if (entry === undefined) {
    return { code: lookupDisplayLabel(source, itemId), name: messages.common.reference.empty };
  }
  const name = entry.name ?? entry.label;
  return {
    code: entry.code ?? entry.label,
    name: entry.isActive ? name : `${name}${messages.common.reference.inactiveSuffix}`,
  };
};

const validIdentifier = (value: number | null): value is number =>
  value !== null && Number.isSafeInteger(value) && value >= 1;

/** 시스템 위치(창고 전체·적치 대기)는 베트남어 화면에서 이름을 번역해 보인다. 한국어는 종전 표기 그대로(omf-all-around#501). */
export const systemLocationLabel = (value: {
  locationCode: string;
  locationName?: string | null;
  aliasName?: string | null;
  systemRoleCode?: string | null;
}): string => {
  const roles: Readonly<Record<string, string>> = messages.warehouseLocation.values.systemRoles;
  const role = value.systemRoleCode == null ? undefined : roles[value.systemRoleCode];
  return activeLocale() !== 'ko' && role !== undefined
    ? `${value.locationCode} · ${role}` // ui-check-ignore: C-13 승인 계약 §1 표기(#267)
    : locationOptionLabel(value);
};

const fetchLocationOptions = async (
  client: Client,
  warehouseId: number,
  signal?: AbortSignal,
): Promise<ReferenceOptionsResult> => {
  const data = await fetchAllPages((page, size) =>
    runRequest(() =>
      client.GET('/mdm/locations', {
        params: { query: { warehouseId, includeInactive: true, page, size } },
        signal,
      }),
    ),
  );

  return toResult(data.items, data.page, (value) => ({
    value: String(value.locationId),
    label: systemLocationLabel(value),
    isActive: value.isActive,
  }));
};

export const useLocationReferenceOptions = (
  warehouseId: number | null,
): UseQueryResult<ReferenceOptionsResult> => {
  const { client } = useApiClient();
  const enabled = validIdentifier(warehouseId);

  return useQuery({
    queryKey: referenceOptionKeys.locations(warehouseId),
    enabled,
    queryFn: ({ signal }) => {
      if (!validIdentifier(warehouseId)) {
        throw new Error('창고를 고르기 전에는 위치 목록을 조회하지 않습니다.');
      }
      return fetchLocationOptions(client, warehouseId, signal);
    },
  });
};

export const useLocationNameSources = (
  warehouseIds: readonly number[],
): ReadonlyMap<number, { data?: ReferenceOptionsResult; isPending: boolean; isError: boolean }> => {
  const { client } = useApiClient();
  const uniqueIds = [...new Set(warehouseIds)].filter(validIdentifier);

  const results = useQueries({
    queries: uniqueIds.map((warehouseId) => ({
      queryKey: referenceOptionKeys.locations(warehouseId),
      queryFn: ({ signal }) => fetchLocationOptions(client, warehouseId, signal),
    })),
  });

  return new Map(
    uniqueIds.map((warehouseId, index) => {
      const result = results[index];

      return [
        warehouseId,
        {
          data: result?.data,
          isPending: result === undefined || result.isPending,
          isError: result?.isError === true,
        },
      ];
    }),
  );
};
