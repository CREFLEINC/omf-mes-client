import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { fetchAllPages, type AllPagesResult } from './fetch-all-pages';
import { runRequest } from './request';
import type { components } from '@omf-mes/api-client';

export type PartnerRow = components['schemas']['Partner'];
export type AllPartners = AllPagesResult<PartnerRow>;

export const ALL_PARTNERS_KEY = ['mdm-partners', 'all-including-inactive'] as const;
export const ALL_PARTNERS_STALE_MS = 5 * 60_000;

export interface AllPartnersOptions<T> {
  enabled?: boolean;
  retry?: boolean;
  select?: (data: AllPartners) => T;
}

export const useAllPartners = <T = AllPartners>(
  options: AllPartnersOptions<T> = {},
): UseQueryResult<T> => {
  const { client } = useApiClient();
  return useQuery<AllPartners, Error, T, typeof ALL_PARTNERS_KEY>({
    queryKey: ALL_PARTNERS_KEY,
    enabled: options.enabled ?? true,
    staleTime: ALL_PARTNERS_STALE_MS,
    ...(options.retry === undefined ? {} : { retry: options.retry }),
    ...(options.select === undefined ? {} : { select: options.select }),
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/partners', {
            params: { query: { includeInactive: true, page, size } },
            signal,
          }),
        ),
      ),
  });
};
