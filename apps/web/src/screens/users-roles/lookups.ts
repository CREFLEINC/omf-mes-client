import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { masterName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';
import type { LookupEntry, PageMeta } from './types';

export interface LookupResult {
  entries: LookupEntry[];
  truncated: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
  isLoading: boolean;
}

const EMPTY_ENTRIES: LookupEntry[] = [];

const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export const lookupKeys = {
  departments: ['users-roles-lookups', 'departments'] as const,
  userStatuses: ['users-roles-lookups', 'user-statuses'] as const,
  roles: ['users-roles-lookups', 'roles'] as const,
  businessUnits: ['users-roles-lookups', 'business-units'] as const,
  plants: ['users-roles-lookups', 'plants'] as const,
};

const codeLabel = (value: {
  code: string;
  codeName: string;
  nameKo?: string | null;
  nameVi?: string | null;
}): string => masterName(value, value.codeName.trim() || value.code);

export const useUserStatusOptions = (enabled: boolean): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.userStatuses,
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/code-values', {
          params: {
            query: {
              codeGroupCode: 'APP_USER_STATUS',
              includeInactive: true,
              size: 200,
            },
          },
          signal,
        }),
      ),
  });

  const data = query.data;

  return {
    entries:
      data?.items
        .slice()
        .sort((left, right) => left.displayOrder - right.displayOrder)
        .map((item) => ({
          value: item.code,
          label: codeLabel(item),
          isActive: item.isActive,
        })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    error: query.error,
    refetch: () => {
      void query.refetch();
    },
    isLoading: query.isPending,
  };
};

export const useDepartmentOptions = (enabled: boolean): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.departments,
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
    error: query.error,
    refetch: () => {
      void query.refetch();
    },
    isLoading: query.isPending,
  };
};

export const useRoleOptions = (enabled: boolean): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.roles,
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/roles', { params: { query: { includeInactive: true } }, signal }),
      ),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.roleId),
        label: item.roleName,
        code: item.roleCode,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    error: query.error,
    refetch: () => {
      void query.refetch();
    },
    isLoading: query.isPending,
  };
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
    error: query.error,
    refetch: () => {
      void query.refetch();
    },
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
        label: `${item.plantCode} · ${item.plantName}`,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    error: query.error,
    refetch: () => {
      void query.refetch();
    },
    isLoading: query.isPending,
  };
};
