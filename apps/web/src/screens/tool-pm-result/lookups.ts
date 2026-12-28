import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { LookupEntry, PageMeta } from './types';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

const t = messages.toolPmResult;

export interface LookupResult {
  entries: LookupEntry[];
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
  refetch: () => void;
}

const EMPTY_ENTRIES: LookupEntry[] = [];

const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export const lookupNote = (lookup: LookupResult, failed: string): string | undefined => {
  if (lookup.isError) return failed;
  if (lookup.truncated) return t.tool.lookupTruncated;

  return undefined;
};

export const lookupKeys = {
  tools: ['tool-pm-result-lookups', 'tools'] as const,
  users: ['tool-pm-result-lookups', 'users'] as const,
  orders: (moldId: number | null) => ['tool-pm-result-lookups', 'orders', moldId ?? 0] as const,
};

export const useToolOptions = (): LookupResult => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.tools,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() => client.GET('/mdm/molds', { params: { query: { page, size } }, signal })),
      ),
  });
  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.moldId),
        label: `${item.moldCode} · ${item.moldName}`,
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

export const useOrderOptions = (moldId: number | null): LookupResult => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.orders(moldId),
    enabled: moldId !== null,
    queryFn: ({ signal }) => {
      if (moldId === null) {
        throw new Error('툴을 고르기 전에는 오더를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/maintenance/orders', {
          params: { query: { targetTypeCode: 'MOLD', targetId: moldId, statusCode: 'ISSUED' } },
          signal,
        }),
      );
    },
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
