import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { departmentKeys } from './department-queries';
import type { LookupEntry, PageMeta } from './types';

export interface LookupResult {
  entries: LookupEntry[];
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
}

const EMPTY_ENTRIES: LookupEntry[] = [];

const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

const lookupKeys = {
  businessUnits: ['common-code-lookups', 'business-units'] as const,
  plants: ['common-code-lookups', 'plants'] as const,
  processes: ['common-code-lookups', 'processes'] as const,
  activeUsers: ['common-code-lookups', 'active-users'] as const,
};

export const useBusinessUnitOptions = (enabled: boolean): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.businessUnits,
    enabled,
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
  };
};

export const useDepartmentOptions = (enabled: boolean): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: departmentKeys.options,
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/departments', { params: { query: { includeInactive: true } }, signal }),
      ),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.departmentId),
        label: `${item.departmentCode} · ${item.departmentName}`,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
  };
};

export const usePlantOptions = (enabled: boolean): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.plants,
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/plants', { params: { query: { includeInactive: true } }, signal }),
      ),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.plantId),
        label: item.plantName,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
  };
};

export const useProcessOptions = (enabled: boolean): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.processes,
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/processes', { params: { query: { includeInactive: true } }, signal }),
      ),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.processId),
        label: item.processName,
        isActive: item.isActive,
        plantId: item.plantId,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
  };
};

export const useActiveUserOptions = (enabled: boolean): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.activeUsers,
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/users', {
          params: { query: { includeInactive: false, size: 200 } },
          signal,
        }),
      ),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.appUserId),
        label: `${item.loginId} · ${item.userName}`,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
  };
};
