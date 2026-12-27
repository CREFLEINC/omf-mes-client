import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest, toApiError } from '../../patterns/request';
import { toPartnerListQuery, type ListPageSize } from './filters';
import type { PartnerRoleRow } from './partner-role-draft';
import type { PageMeta, Partner, PartnerFilters } from './types';

export interface PartnerListResponse {
  items: Partner[];
  page: PageMeta;
}

export const partnerKeys = {
  list: (filters: PartnerFilters, page: number, size: ListPageSize | null = null) =>
    ['common-code-partners', 'list', filters, page, size] as const,
  detail: (partnerId: number) => ['common-code-partners', 'detail', partnerId] as const,
  roles: (partnerId: number) => ['common-code-partners', 'roles', partnerId] as const,
};

export const partnerRolesPath = (partnerId: number): string =>
  `/mdm/partners/${String(partnerId)}/roles`;

export const usePartnerList = (
  filters: PartnerFilters,
  page: number,
  size: ListPageSize | null,
  enabled: boolean,
): UseQueryResult<PartnerListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: partnerKeys.list(filters, page, size),
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/partners', {
          params: { query: toPartnerListQuery(filters, page, size) },
          signal,
        }),
      ),
  });
};

export const usePartnerDetail = (
  partnerId: number | null,
  enabled: boolean,
): UseQueryResult<Partner> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: partnerKeys.detail(partnerId ?? 0),
    enabled: enabled && partnerId !== null,
    queryFn: ({ signal }) => {
      if (partnerId === null) {
        throw new Error('거래처를 고르기 전에는 기본 정보를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/partners/{partnerId}', { params: { path: { partnerId } }, signal }),
      );
    },
  });
};

export const isPartnerNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 404;
};

export const usePartnerRoles = (partnerId: number | null): UseQueryResult<PartnerRoleRow[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: partnerKeys.roles(partnerId ?? 0),
    enabled: partnerId !== null,
    queryFn: ({ signal }) => {
      if (partnerId === null) {
        throw new Error('거래처를 고르기 전에는 역할을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/mdm/partners/{partnerId}/roles', { params: { path: { partnerId } }, signal }),
      );
    },
  });
};
