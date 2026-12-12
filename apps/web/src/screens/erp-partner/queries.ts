import type { components } from '@omf-mes/api-client';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

export type Partner = components['schemas']['Partner'];
export type PartnerRole = components['schemas']['PartnerRole'];
export type PartnerRoleCode = PartnerRole['roleTypeCode'];
export type PageMeta = components['schemas']['PageMeta'];

export interface PartnerListResult {
  items: Partner[];
  page: PageMeta;
}

export interface PartnerListQuery {
  q?: string;
  roleTypeCode?: PartnerRoleCode;
  includeInactive?: boolean;
  page?: number;
  size?: number;
}

export const partnerKeys = {
  all: ['erp-partner'] as const,
  list: (query: PartnerListQuery) => ['erp-partner', 'list', query] as const,
  roles: (id: number) => ['erp-partner', 'roles', id] as const,
};

export const usePartnerList = (query: PartnerListQuery): UseQueryResult<PartnerListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: partnerKeys.list(query),
    queryFn: () => runRequest(() => client.GET('/mdm/partners', { params: { query } })),
  });
};

export type RolesState =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; roles: PartnerRole[] };

export const usePartnerRoles = (ids: readonly number[]): ReadonlyMap<number, RolesState> => {
  const { client } = useApiClient();

  return useQueries({
    queries: ids.map((id) => ({
      queryKey: partnerKeys.roles(id),
      staleTime: 5 * 60 * 1000,
      queryFn: () =>
        runRequest(() =>
          client.GET('/mdm/partners/{partnerId}/roles', { params: { path: { partnerId: id } } }),
        ),
    })),
    combine: (results) =>
      new Map(
        results.map((result, index): [number, RolesState] => [
          ids[index] ?? -1,
          result.isError
            ? { kind: 'failed' }
            : result.data === undefined
              ? { kind: 'loading' }
              : { kind: 'ready', roles: result.data },
        ]),
      ),
  });
};
