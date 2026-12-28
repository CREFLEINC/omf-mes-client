import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { useAllPartners } from '../../patterns/all-partners';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
}

export interface LookupResult {
  entries: LookupEntry[];
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
}

const EMPTY_ENTRIES: LookupEntry[] = [];

const isTruncated = (page: { total: number }, shown: number): boolean => page.total > shown;

const lookupKeys = {
  workers: ['shipment-processing-lookups', 'workers'] as const,
};

export const usePartnerLookup = (): LookupResult => {
  const query = useAllPartners();

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.partnerId),
        label: `${item.partnerCode} · ${item.partnerName}`,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data?.truncated === true,
    isError: query.isError,
    isLoading: query.isPending,
  };
};

export const useWorkerLookup = (): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.workers,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/workers', {
            params: { query: { includeInactive: true, page, size } },
            signal,
          }),
        ),
      ),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.workerId),
        label: `${item.workerNo} · ${item.workerName}`,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
  };
};

export const lookupLabel = (
  entries: readonly LookupEntry[],
  value: number | null,
): string | null => {
  if (value === null) return null;

  return entries.find((entry) => entry.value === String(value))?.label ?? null;
};
