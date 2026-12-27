import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import type { LookupEntry, PageMeta } from './types';
import { useAllPartners } from '../../patterns/all-partners';

const t = messages.shipmentSchedule;

export interface ReferenceSource {
  entries: readonly LookupEntry[];
  isError: boolean;
  isLoading: boolean;
}

export interface LookupResult extends ReferenceSource {
  entries: LookupEntry[];
  truncated: boolean;
  refetch: () => void;
}

export type ReferenceState =
  | { kind: 'named'; label: string }
  | { kind: 'empty' }
  | { kind: 'unknown' }
  | { kind: 'loading' }
  | { kind: 'failed' };

export const toReference = (
  source: ReferenceSource,
  id: number | null | undefined,
): ReferenceState => {
  if (source.isError) return { kind: 'failed' };
  if (source.isLoading) return { kind: 'loading' };
  if (id === null || id === undefined) return { kind: 'empty' };

  const label = source.entries.find((entry) => entry.value === String(id))?.label;

  return label === undefined ? { kind: 'unknown' } : { kind: 'named', label };
};

export const describeReference = (state: ReferenceState): string => {
  switch (state.kind) {
    case 'named':
      return state.label;
    case 'empty':
      return t.values.empty;
    case 'unknown':
      return t.values.unknown;
    case 'loading':
      return t.values.referenceLoading;
    case 'failed':
      return t.values.referenceFailed;
  }
};

const EMPTY_ENTRIES: LookupEntry[] = [];

export const lookupNote = (lookup: LookupResult): string | undefined => {
  if (lookup.isError) return t.filters.lookupFailed;
  if (lookup.truncated) return t.filters.lookupTruncated;

  return undefined;
};

export const lookupKeys = {
  businessUnits: ['shipment-schedule-lookups', 'business-units'] as const,
};

const toLookupResult = (
  data:
    | {
        items: { partnerId: number; partnerCode: string; partnerName: string; isActive: boolean }[];
        page: PageMeta;
        truncated: boolean;
      }
    | undefined,
  isError: boolean,
  isLoading: boolean,
  refetch: () => void,
): LookupResult => ({
  entries:
    data?.items.map((item) => ({
      value: String(item.partnerId),
      label: `${item.partnerCode} · ${item.partnerName}`,
      isActive: item.isActive,
    })) ?? EMPTY_ENTRIES,
  truncated: data?.truncated === true,
  isError,
  isLoading,
  refetch,
});

export const useCustomerOptions = (): LookupResult => {
  const query = useAllPartners();

  return toLookupResult(query.data, query.isError, query.isPending, () => {
    void query.refetch();
  });
};

export const useShipToPartnerOptions = (): LookupResult => {
  const query = useAllPartners();

  return toLookupResult(query.data, query.isError, query.isPending, () => {
    void query.refetch();
  });
};

export interface DataScope {
  businessUnitId: number;
  plantId?: number;
}

export const useBusinessUnitOptions = (scopes: readonly DataScope[]): LookupResult => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.businessUnits,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/business-units', { params: { query: { page, size } }, signal }),
        ),
      ),
  });
  const data = query.data;
  return {
    entries:
      data?.items
        .filter(
          (unit) =>
            unit.isActive &&
            (scopes.length === 0 ||
              scopes.some((scope) => scope.businessUnitId === unit.businessUnitId)),
        )
        .map((unit) => ({
          value: String(unit.businessUnitId),
          label: unit.businessUnitName,
          isActive: unit.isActive,
        })) ?? EMPTY_ENTRIES,
    truncated: data?.truncated === true,
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};
