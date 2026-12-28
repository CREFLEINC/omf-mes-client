import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchBusinessUnitList } from '../../patterns/business-unit-list';
import type { LookupEntry as SharedLookupEntry, LookupSource } from '../../patterns/lookup-display';
import { fetchPlantList } from '../../patterns/plant-list';
import { runRequest } from '../../patterns/request';
import {
  POLICY_CODES,
  type Mold,
  type OperationPolicy,
  type OperationPolicyEffective,
  type PageMeta,
  type PolicyCode,
  type PolicyFilters,
} from './types';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

export interface PolicyListResponse {
  items: OperationPolicy[];
  page: PageMeta;
}

export const POLICY_PAGE_SIZE = 200;

export const policyKeys = {
  all: ['operation-policies'] as const,
  list: (policyCode: PolicyCode, effectiveOn: string) =>
    ['operation-policies', 'list', policyCode, effectiveOn] as const,
  detail: (operationPolicyId: number) =>
    ['operation-policies', 'detail', operationPolicyId] as const,
  effective: (policyCode: PolicyCode, scope: Record<string, number>, on: string) =>
    ['operation-policies', 'effective', policyCode, scope, on] as const,
};

export const usePolicyList = (
  policyCode: PolicyCode,
  filters: PolicyFilters,
): UseQueryResult<PolicyListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: policyKeys.list(policyCode, filters.effectiveOn),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/operation-policies', {
          params: {
            query: {
              policyCode,
              ...(filters.effectiveOn === '' ? {} : { effectiveOn: filters.effectiveOn }),
              size: POLICY_PAGE_SIZE,
            },
          },
          signal,
        }),
      ),
  });
};

export const useRatioPolicies = (filters: PolicyFilters): UseQueryResult<PolicyListResponse> =>
  usePolicyList(POLICY_CODES.ratio, filters);

export const useEnabledPolicies = (): UseQueryResult<PolicyListResponse> =>
  usePolicyList(POLICY_CODES.enabled, { effectiveOn: '' });

export const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export type LookupEntry = SharedLookupEntry;

export interface LookupResult extends LookupSource<LookupEntry> {
  truncated: boolean;
}

const NO_ENTRIES: LookupEntry[] = [];

interface LookupPage {
  items: readonly unknown[];
  page: PageMeta;
}

const useLookup = (
  key: string,
  path: '/mdm/items' | '/mdm/processes' | '/mdm/plants' | '/mdm/business-units',
  toEntry: (row: never) => LookupEntry,
): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: ['lookups', key] as const,
    queryFn: async (context): Promise<LookupPage> => {
      if (path === '/mdm/plants') {
        return fetchPlantList(context, client, { includeInactive: true });
      }
      if (path === '/mdm/business-units') {
        return fetchBusinessUnitList(context, client, { includeInactive: true });
      }

      return runRequest(() =>
        client.GET(path, { params: { query: { includeInactive: true } }, signal: context.signal }),
      );
    },
  });

  const data = query.data;

  return {
    entries: data?.items.map((row) => toEntry(row as never)) ?? NO_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
  };
};

export const useItemLookup = (): LookupResult =>
  useLookup(
    'items',
    '/mdm/items',
    (row: { itemId: number; itemCode: string; itemName: string; isActive: boolean }) => ({
      value: String(row.itemId),
      label: `${row.itemCode} · ${row.itemName}`,
      isActive: row.isActive,
    }),
  );

export const useProcessLookup = (): LookupResult =>
  useLookup(
    'processes',
    '/mdm/processes',
    (row: {
      processId: number;
      processCode: string;
      processName: string;
      isActive: boolean;
      plantId?: number;
    }) => ({
      value: String(row.processId),
      label: `${row.processCode} · ${row.processName}`,
      isActive: row.isActive,
      plantId: row.plantId,
    }),
  );

export const usePlantLookup = (): LookupResult =>
  useLookup(
    'plants',
    '/mdm/plants',
    (row: { plantId: number; plantName: string; isActive: boolean }) => ({
      value: String(row.plantId),
      label: row.plantName,
      isActive: row.isActive,
    }),
  );

export const usePlantBusinessUnitId = (plantId: number | null): number | null => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: ['lookups', 'plants'] as const,
    queryFn: (context) => fetchPlantList(context, client, { includeInactive: true }),
  });

  if (plantId === null) return null;

  return query.data?.items.find((plant) => plant.plantId === plantId)?.businessUnitId ?? null;
};

export const useBusinessUnitLookup = (): LookupResult =>
  useLookup(
    'business-units',
    '/mdm/business-units',
    (row: { businessUnitId: number; businessUnitName: string; isActive: boolean }) => ({
      value: String(row.businessUnitId),
      label: row.businessUnitName,
      isActive: row.isActive,
    }),
  );

export const useEffectivePolicy = (
  scope: {
    itemId: number | null;
    processId: number | null;
    plantId: number | null;
    businessUnitId: number | null;
  },
  enabled: boolean,
): UseQueryResult<OperationPolicyEffective> => {
  const { client } = useApiClient();
  const query = {
    ...(scope.itemId === null ? {} : { itemId: scope.itemId }),
    ...(scope.processId === null ? {} : { processId: scope.processId }),
    ...(scope.plantId === null ? {} : { plantId: scope.plantId }),
    ...(scope.businessUnitId === null ? {} : { businessUnitId: scope.businessUnitId }),
  };

  return useQuery({
    queryKey: policyKeys.effective(POLICY_CODES.ratio, query, ''),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/operation-policies/effective', {
          params: { query: { policyCode: POLICY_CODES.ratio, ...query } },
          signal,
        }),
      ),
  });
};

export const MOLD_LOOKUP_KEY = ['lookups', 'molds'] as const;

export const useToolLookup = (): UseQueryResult<{ items: Mold[]; page: PageMeta }> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: MOLD_LOOKUP_KEY,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/molds', {
            params: { query: { includeInactive: true, page, size } },
            signal,
          }),
        ),
      ),
  });
};

export const useOperationPolicy = (
  operationPolicyId: number | null,
): UseQueryResult<OperationPolicy> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: policyKeys.detail(operationPolicyId ?? 0),
    enabled: operationPolicyId !== null,
    queryFn: ({ signal }) => {
      if (operationPolicyId === null) {
        throw new Error('정책을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/app/operation-policies/{operationPolicyId}', {
          params: { path: { operationPolicyId } },
          signal,
        }),
      );
    },
  });
};

export const policyDetailPath = (operationPolicyId: number): string =>
  `/app/operation-policies/${String(operationPolicyId)}`;
