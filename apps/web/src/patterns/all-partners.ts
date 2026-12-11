import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { fetchAllPages, type AllPagesResult } from './fetch-all-pages';
import { runRequest } from './request';
import type { components } from '@omf-mes/api-client';

export type PartnerRow = components['schemas']['Partner'];
export type AllPartners = AllPagesResult<PartnerRow>;

/**
 * 거래처 전체(비활성 포함) 한 캐시(성능 점검 하-6). 출하 · 재고 · ERP 조회 · IQC 화면이 저마다 다른 키로 같은 목록(900여 건,
 * 쪽 다섯)을 받아 두던 것을 하나로 모은다. 거래처 본체는 ERP 에서 오고 MES 는 역할만 바꾸므로 5분 묵힌다.
 */
export const ALL_PARTNERS_KEY = ['mdm-partners', 'all-including-inactive'] as const;
export const ALL_PARTNERS_STALE_MS = 5 * 60_000;

export interface AllPartnersOptions<T> {
  enabled?: boolean;
  retry?: boolean;
  /** 화면 모양으로 바꾸기 — 모듈 바깥에 둔 함수를 넘긴다(렌더마다 새 함수면 그때마다 다시 바꾼다). */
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
    queryFn: () =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/partners', {
            params: { query: { includeInactive: true, page, size } },
          }),
        ),
      ),
  });
};
