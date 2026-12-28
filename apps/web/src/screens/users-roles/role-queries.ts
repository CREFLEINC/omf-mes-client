import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { DEFAULT_PAGE_SIZE, toRoleListQuery } from './filters';
import type { PageMeta, Role, RoleFilters } from './types';

type RoleDetailResponse = components['schemas']['RoleDetailResponse'];
type RolePermissionListResponse = components['schemas']['RolePermissionListResponse'];
type PermissionListResponse = components['schemas']['PermissionListResponse'];

export interface RoleListResponse {
  items: Role[];
  page: PageMeta;
}

export const roleKeys = {
  all: ['users-roles-roles'] as const,
  list: (filters: RoleFilters, page: number, size: number = DEFAULT_PAGE_SIZE) =>
    ['users-roles-roles', 'list', filters, page, size] as const,
  detail: (roleId: number) => ['users-roles-roles', 'detail', roleId] as const,
  permissions: (roleId: number) => ['users-roles-roles', 'permissions', roleId] as const,
  permissionCatalog: ['users-roles-permission-catalog'] as const,
};

const COUNT_PAGE_SIZE = 1;

export const useRoleList = (
  filters: RoleFilters,
  page: number,
  enabled: boolean,
  size: number = DEFAULT_PAGE_SIZE,
): UseQueryResult<RoleListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: roleKeys.list(filters, page, size),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/roles', {
          params: { query: toRoleListQuery(filters, page, size) },
          signal,
        }),
      ),
  });
};

export const roleDetailPath = (roleId: number): string => `/app/roles/${String(roleId)}`;

export const useRoleDetail = (roleId: number | null): UseQueryResult<RoleDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: roleKeys.detail(roleId ?? 0),
    enabled: roleId !== null,
    queryFn: ({ signal }) => {
      if (roleId === null) {
        throw new Error('역할을 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/app/roles/{roleId}', { params: { path: { roleId } }, signal }),
      );
    },
  });
};

export const useRolePermissions = (
  roleId: number | null,
): UseQueryResult<RolePermissionListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: roleKeys.permissions(roleId ?? 0),
    enabled: roleId !== null,
    queryFn: ({ signal }) => {
      if (roleId === null) {
        throw new Error('역할을 고르기 전에는 기능 권한을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/app/roles/{roleId}/permissions', { params: { path: { roleId } }, signal }),
      );
    },
  });
};

export const usePermissionCatalog = (): UseQueryResult<PermissionListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: roleKeys.permissionCatalog,
    queryFn: ({ signal }) => runRequest(() => client.GET('/app/permissions', { signal })),
  });
};
