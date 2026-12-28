import type { ErpPlantSettingInput, ErpPlantSettingList, paths } from '@omf-mes/api-client';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { ApiRequestError, runRequest } from '../../patterns/request';
import type { PeriodQuery } from '../integration-sync/period';
import type { MessageListResult } from '../integration-sync/types';
import {
  MESSAGE_STATUS,
  OUTBOUND_DIRECTION,
  toOutboundItem,
  type CountedStatus,
  type OutboundItem,
  type OutboundItemSettingRow,
} from './outbound-items';

export const REFRESH_MS = 15_000;

export const PENDING_PAGE_SIZE = 100;

export const erpOutboundKeys = {
  items: ['erp-outbound', 'items'] as const,
  plants: ['erp-outbound', 'plants'] as const,
  pending: (
    interfaceCode: string | null,
    page: number,
    period: PeriodQuery | null,
    size: number = PENDING_PAGE_SIZE,
    status: CountedStatus = MESSAGE_STATUS.pending,
    withSendContent = false,
  ) =>
    [
      'integration-messages',
      'outbound-pending',
      interfaceCode,
      page,
      period,
      size,
      status,
      withSendContent,
    ] as const,
};

const isForbidden = (error: unknown): boolean =>
  error instanceof ApiRequestError && error.httpStatus === 403;

const retryUnlessForbidden = (count: number, error: Error): boolean =>
  !isForbidden(error) && count < 2;

interface OutboundSettings {
  sendEnabled: boolean | null;
  items: OutboundItem[];
}

const useOutboundSettings = <T>(
  select: (settings: OutboundSettings) => T,
  enabled = true,
): UseQueryResult<T> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: erpOutboundKeys.items,
    enabled,
    refetchInterval: REFRESH_MS,
    retry: retryUnlessForbidden,
    queryFn: async ({ signal }): Promise<OutboundSettings> => {
      const data: { sendEnabled?: boolean; items: OutboundItemSettingRow[] } = await runRequest(
        () => client.GET('/integration/outbound-item-settings', { signal }),
      );

      return {
        sendEnabled: typeof data.sendEnabled === 'boolean' ? data.sendEnabled : null,
        items: data.items.map(toOutboundItem),
      };
    },
    select,
  });
};

const selectItems = (settings: OutboundSettings): OutboundItem[] => settings.items;
const selectSendEnabled = (settings: OutboundSettings): boolean | null => settings.sendEnabled;

export const useOutboundItems = (): UseQueryResult<OutboundItem[]> =>
  useOutboundSettings(selectItems);

export const useSendEnabled = (enabled = true): boolean | null =>
  useOutboundSettings(selectSendEnabled, enabled).data ?? null;

export interface OutboundCounts {
  of: (interfaceCode: string, status: CountedStatus) => number | undefined;
  total: (status: CountedStatus) => number | undefined;
  error: Error | null;
}

export const useOutboundCounts = (enabled = true): OutboundCounts => {
  const settings = useOutboundSettings(selectItems, enabled);
  const items = settings.data;

  const countOf = (item: OutboundItem, status: CountedStatus): number =>
    status === MESSAGE_STATUS.pending ? item.pendingCount : item.failedCount;

  const of = (interfaceCode: string, status: CountedStatus): number | undefined => {
    const item = items?.find((candidate) => candidate.interfaceCode === interfaceCode);
    return item === undefined ? undefined : countOf(item, status);
  };

  const total = (status: CountedStatus): number | undefined =>
    items
      ?.filter((item) => item.interfaceCode !== null)
      .reduce((sum, item) => sum + countOf(item, status), 0);

  return { of, total, error: settings.error };
};

type MessageListQuery = NonNullable<paths['/integration/messages']['get']['parameters']['query']>;

export const usePendingMessages = (
  interfaceCode: string | null,
  page: number,
  period: PeriodQuery | null = null,
  size: number = PENDING_PAGE_SIZE,
  status: CountedStatus = MESSAGE_STATUS.pending,
  withSendContent = false,
): UseQueryResult<MessageListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: erpOutboundKeys.pending(interfaceCode, page, period, size, status, withSendContent),
    enabled: interfaceCode !== null,
    refetchInterval: withSendContent ? false : REFRESH_MS,
    retry: retryUnlessForbidden,
    queryFn: ({ signal }) => {
      if (interfaceCode === null) {
        throw new Error('송신 인터페이스가 없는 항목은 목록을 조회하지 않습니다.');
      }

      const query = {
        ...(period ?? {}),
        directionCode: OUTBOUND_DIRECTION,
        statusCode: status,
        interfaceCode,
        ...(page > 1 ? { page } : {}),
        size,
        ...(withSendContent ? { includeSendContent: true } : {}),
      } as MessageListQuery;

      return runRequest(() => client.GET('/integration/messages', { params: { query }, signal }));
    },
  });
};

export const usePlantSettings = (enabled = true): UseQueryResult<ErpPlantSettingList> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: erpOutboundKeys.plants,
    enabled,
    refetchInterval: REFRESH_MS,
    retry: retryUnlessForbidden,
    queryFn: ({ signal }) =>
      runRequest(() => client.GET('/integration/erp-plant-settings', { signal })),
  });
};

export const useSavePlantSetting = (
  onSuccess: (saved: ErpPlantSettingList) => void,
): MasterWriteResult<ErpPlantSettingInput> => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useMasterWrite<ErpPlantSettingInput, ErpPlantSettingList>({
    request: (input, headers) =>
      client.PUT('/integration/erp-plant-settings', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: { items: [input] },
      }),
    etagPath: null,
    invalidateKeys: [erpOutboundKeys.items, ['integration-messages']],
    knownFields: [],
    onSuccess: (saved) => {
      queryClient.setQueryData(erpOutboundKeys.plants, saved);
      onSuccess(saved);
    },
  });
};
