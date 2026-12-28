import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { LookupEntry, PageMeta } from './types';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

const t = messages.gaugeCalibration;

export interface LookupResult {
  entries: LookupEntry[];
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
  refetch: () => void;
}

const EMPTY_ENTRIES: LookupEntry[] = [];

const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export const equipmentNote = (lookup: LookupResult): string | undefined => {
  if (lookup.isError) return t.filters.equipmentLookupFailed;
  if (lookup.truncated) return t.filters.equipmentLookupTruncated;

  return undefined;
};

export const lookupKeys = {
  equipments: ['gauge-calibration-lookups', 'equipments'] as const,
};

export const useEquipmentOptions = (): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.equipments,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/equipments', {
            params: { query: { calibrationRequired: true, page, size } },
            signal,
          }),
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
