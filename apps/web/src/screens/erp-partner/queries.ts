import type { components, PartnerListed } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

export type Partner = PartnerListed;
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
};

export const usePartnerList = (query: PartnerListQuery): UseQueryResult<PartnerListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: partnerKeys.list(query),
    queryFn: ({ signal }) =>
      runRequest(() => client.GET('/mdm/partners', { params: { query }, signal })),
  });
};
