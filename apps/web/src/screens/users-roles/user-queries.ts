import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { DEFAULT_PAGE_SIZE, toUserListQuery } from './filters';
import type { AppUser, PageMeta, UserFilters } from './types';

type AppUserDetailResponse = components['schemas']['AppUserDetailResponse'];
type UserRoleListResponse = components['schemas']['UserRoleListResponse'];
type UserDataScopeListResponse = components['schemas']['UserDataScopeListResponse'];

export interface UserListResponse {
  items: AppUser[];
  page: PageMeta;
}

const COUNT_PAGE_SIZE = 1;

export const userKeys = {
  all: ['users-roles-users'] as const,
  list: (filters: UserFilters, page: number, size: number = DEFAULT_PAGE_SIZE) =>
    ['users-roles-users', 'list', filters, page, size] as const,
  detail: (appUserId: number) => ['users-roles-users', 'detail', appUserId] as const,
  roles: (appUserId: number) => ['users-roles-users', 'roles', appUserId] as const,
  dataScopes: (appUserId: number) => ['users-roles-users', 'data-scopes', appUserId] as const,
};

export const useUserList = (
  filters: UserFilters,
  page: number,
  enabled: boolean,
  size: number = DEFAULT_PAGE_SIZE,
): UseQueryResult<UserListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: userKeys.list(filters, page, size),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/users', {
          params: { query: toUserListQuery(filters, page, size) },
          signal,
        }),
      ),
  });
};

export const userDetailPath = (appUserId: number): string => `/app/users/${String(appUserId)}`;

export const useUserDetail = (appUserId: number | null): UseQueryResult<AppUserDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: userKeys.detail(appUserId ?? 0),
    enabled: appUserId !== null,
    queryFn: ({ signal }) => {
      if (appUserId === null) {
        throw new Error('사용자를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/app/users/{appUserId}', { params: { path: { appUserId } }, signal }),
      );
    },
  });
};

export const useUserRoles = (appUserId: number | null): UseQueryResult<UserRoleListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: userKeys.roles(appUserId ?? 0),
    enabled: appUserId !== null,
    queryFn: ({ signal }) => {
      if (appUserId === null) {
        throw new Error('사용자를 고르기 전에는 부여분을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/app/users/{appUserId}/roles', { params: { path: { appUserId } }, signal }),
      );
    },
  });
};

export const useUserDataScopes = (
  appUserId: number | null,
): UseQueryResult<UserDataScopeListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: userKeys.dataScopes(appUserId ?? 0),
    enabled: appUserId !== null,
    queryFn: ({ signal }) => {
      if (appUserId === null) {
        throw new Error('사용자를 고르기 전에는 접근범위를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/app/users/{appUserId}/data-scopes', {
          params: { path: { appUserId } },
          signal,
        }),
      );
    },
  });
};
