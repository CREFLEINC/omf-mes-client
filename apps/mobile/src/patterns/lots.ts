import type { LotForward } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { runRequest } from './request';

type Client = ReturnType<typeof useApiClient>['client'];

export type Lot = LotForward;

export type LotLifecycleBlock = 'WAITING' | 'VOIDED';

export const lifecycleBlockOf = (
  lot: Pick<Lot, 'lifecycleStatusCode'> | null | undefined,
): LotLifecycleBlock | null => {
  const code = lot?.lifecycleStatusCode;

  return code === 'WAITING' || code === 'VOIDED' ? code : null;
};

export const lifecycleBlockText = (block: LotLifecycleBlock): string =>
  block === 'WAITING' ? messages.materialPicking.lot.waiting : messages.materialPicking.lot.voided;

export const lifecycleNoticeOf = (
  lot: Pick<Lot, 'lifecycleStatusCode'> | null | undefined,
): string | null => {
  const block = lifecycleBlockOf(lot);

  return block === null ? null : lifecycleBlockText(block);
};

export type ScannedLot = Lot | null;

export const lotKeys = {
  scanned: (code: string | null) => ['scanned-lot', code] as const,
};

export const findLot = async (
  client: Client,
  code: string,
  unique = false,
  signal?: AbortSignal,
): Promise<ScannedLot> => {
  const data = await runRequest(() =>
    client.GET('/trace/lots', { params: { query: { lotNo: code } }, signal }),
  );

  if (
    unique &&
    (data.items.filter((lot) => lot.lotNo === code).length !== 1 ||
      data.page.total > data.items.length)
  )
    return null;
  return data.items.find((lot) => lot.lotNo === code) ?? null;
};

export const useScannedLot = (
  code: string | null,
  options: { alwaysFresh?: boolean; unique?: boolean } = {},
): UseQueryResult<ScannedLot> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...lotKeys.scanned(code), ...(options.unique ? ['unique'] : [])],
    enabled: code !== null,
    ...(options.alwaysFresh === true ? { staleTime: 0 } : {}),
    queryFn: ({ signal }) => {
      if (code === null) {
        throw new Error('스캔하기 전에는 LOT을 조회하지 않습니다.');
      }

      return findLot(client, code, options.unique, signal);
    },
  });
};
