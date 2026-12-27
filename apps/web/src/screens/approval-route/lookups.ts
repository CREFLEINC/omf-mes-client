import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { ApproverDisplay, LookupEntry, PageMeta, SelectOption } from './types';

const t = messages.approvalRoute;

export interface ReferenceSource {
  entries: readonly LookupEntry[];
  isError: boolean;
  isLoading: boolean;
  truncated: boolean;
}

export interface LookupResult extends ReferenceSource {
  entries: LookupEntry[];
  refetch: () => void;
}

export type ReferenceState =
  { kind: 'named'; label: string } | { kind: 'unknown' } | { kind: 'loading' } | { kind: 'failed' };

export const toReference = (
  source: ReferenceSource,
  id: number | null | undefined,
): ReferenceState => {
  if (source.isError) return { kind: 'failed' };
  if (source.isLoading) return { kind: 'loading' };
  if (id === null || id === undefined) return { kind: 'unknown' };

  const label = source.entries.find((entry) => entry.value === String(id))?.label;

  return label === undefined ? { kind: 'unknown' } : { kind: 'named', label };
};

export const describeReference = (state: ReferenceState): string => {
  switch (state.kind) {
    case 'named':
      return state.label;
    case 'unknown':
      return t.values.unknown;
    case 'loading':
      return t.values.referenceLoading;
    case 'failed':
      return t.values.referenceFailed;
  }
};

export type BusinessUnitState = ReferenceState | { kind: 'allUnits' };

export const toBusinessUnit = (
  source: ReferenceSource,
  businessUnitId: number | null,
): BusinessUnitState =>
  businessUnitId === null ? { kind: 'allUnits' } : toReference(source, businessUnitId);

export const describeBusinessUnit = (state: BusinessUnitState): string =>
  state.kind === 'allUnits' ? t.values.allBusinessUnits : describeReference(state);

export const lookupNote = (lookup: LookupResult): string | undefined => {
  if (lookup.isError) return t.filters.lookupFailed;
  if (lookup.truncated) return t.filters.lookupTruncated;

  return undefined;
};

export const toBusinessUnitOptions = (entries: readonly LookupEntry[]): SelectOption[] =>
  entries.map((entry) => ({
    value: entry.value,
    label: entry.isActive ? entry.label : `${entry.label}${t.values.inactiveSuffix}`,
  }));

export const describeApprover = (step: ApproverDisplay): string => {
  if (step.approverName === null) return t.values.approverUnknown;

  return step.approverDepartmentName === null
    ? step.approverName
    : `${step.approverName} · ${step.approverDepartmentName}`;
};

const EMPTY_ENTRIES: LookupEntry[] = [];

const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export const lookupKeys = {
  businessUnits: ['approval-route-lookups', 'business-units'] as const,
};

export const useBusinessUnitLookup = (): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.businessUnits,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/business-units', { params: { query: { includeInactive: true } }, signal }),
      ),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.businessUnitId),
        label: `${item.businessUnitCode} · ${item.businessUnitName}`,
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
