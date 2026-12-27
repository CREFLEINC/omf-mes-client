import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { LookupEntry, PageMeta } from './types';

const t = messages.notice;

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
  if (lookup.truncated) return t.form.lookupTruncated;

  return undefined;
};

export const lookupKeys = {
  workOrders: ['notice-lookups', 'work-orders'] as const,
};

export const useWorkOrderOptions = (): LookupResult => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.workOrders,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/production/work-orders', { params: { query: { open: true } }, signal }),
      ),
  });
  const data = query.data;
  const page = data?.page;

  return {
    entries:
      data?.items?.map((item) => ({
        value: String(item.workOrderId),
        label: item.workOrderNo,
        isActive: true,
      })) ?? EMPTY_ENTRIES,
    truncated: page !== undefined && isTruncated(page, data?.items?.length ?? 0),
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};
