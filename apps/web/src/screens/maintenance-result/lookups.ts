import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { LookupEntry, PageMeta } from './types';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

const t = messages.maintenanceResult;

export interface LookupResult {
  entries: LookupEntry[];
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
  refetch: () => void;
}

const EMPTY_ENTRIES: LookupEntry[] = [];

const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export const lookupNote = (lookup: LookupResult, name: string): string | undefined => {
  if (lookup.isError) return t.form.lookupFailed(name);
  if (lookup.truncated) return t.form.lookupTruncated;

  return undefined;
};

export const lookupKeys = {
  equipments: ['maintenance-result-lookups', 'equipments'] as const,
  users: ['maintenance-result-lookups', 'users'] as const,
  spareParts: ['maintenance-result-lookups', 'spare-parts'] as const,
  goodsIssues: ['maintenance-result-lookups', 'goods-issues'] as const,
  orders: ['maintenance-result-lookups', 'orders'] as const,
};

export const useEquipmentOptions = (): LookupResult => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.equipments,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/equipments', { params: { query: { page, size } }, signal }),
        ),
      ),
  });
  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.equipmentId),
        label: `${item.equipmentCode} · ${item.equipmentName}`,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};

export const useUserOptions = (): LookupResult => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.users,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() => client.GET('/app/users', { params: { query: { page, size } }, signal })),
      ),
  });
  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.appUserId),
        label: `${item.loginId} · ${item.userName}`,
        isActive: item.statusCode === 'ACTIVE',
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};

export const useSparePartOptions = (): LookupResult => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.spareParts,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/spare-parts', { params: { query: { page, size } }, signal }),
        ),
      ),
  });
  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.sparePartId),
        label: `${item.sparePartCode} · ${item.sparePartName}`,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};

export const useGoodsIssueOptions = (): LookupResult => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.goodsIssues,
    queryFn: ({ signal }) =>
      runRequest(() => client.GET('/logistics/goods-issues', { params: { query: {} }, signal })),
  });
  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.goodsIssueId),
        label: item.goodsIssueNo,
        isActive: true,
      })) ?? EMPTY_ENTRIES,
    truncated: data?.page !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};

export const useOrderOptions = (): LookupResult => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.orders,
    queryFn: ({ signal }) =>
      runRequest(() => client.GET('/maintenance/orders', { params: { query: {} }, signal })),
  });
  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.maintenanceOrderId),
        label: item.maintenanceOrderNo ?? String(item.maintenanceOrderId),
        isActive: true,
      })) ?? EMPTY_ENTRIES,
    truncated: data?.page !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};
