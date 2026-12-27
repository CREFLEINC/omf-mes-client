import type { ApiClient } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useApiClient } from '../../patterns/api-context';
import type { LookupEntry, LookupSource } from '../../patterns/lookup-display';
import { masterName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';
import { toCurrentInputView, type CurrentInputView } from './types';

type Client = ApiClient['client'];

export const runningChangeKeys = {
  all: ['running-change'] as const,
  currentInputs: (workOrderId: number) =>
    ['running-change', 'current-inputs', workOrderId] as const,
  currentLot: (lotId: number) => ['running-change', 'current-lot', lotId] as const,
  changeReasons: ['running-change', 'change-reasons'] as const,
  lotStatuses: ['running-change', 'lot-statuses'] as const,
};

const CHANGE_REASON_GROUP_CODE = 'MATERIAL_CHANGE_REASON';

const LOT_STATUS_GROUP_CODE = 'LOT_STATUS';

const REASON_PAGE_SIZE = 100;

const PAGE_SIZE = 200;

const fetchCurrentInputs = async (
  client: Client,
  workOrderId: number,
): Promise<CurrentInputView[]> => {
  const data = await runRequest(() =>
    client.GET('/production/material-consumptions', {
      params: { query: { workOrderId, size: PAGE_SIZE } },
    }),
  );

  return data.items.map(toCurrentInputView);
};

export interface CurrentInputsResult {
  rows: CurrentInputView[];
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
}

export const useCurrentInputs = (workOrderId: number | null): CurrentInputsResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: runningChangeKeys.currentInputs(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: () => {
      if (workOrderId === null) {
        throw new Error('작업지시 없이는 현재 투입을 조회하지 않습니다.');
      }

      return fetchCurrentInputs(client, workOrderId);
    },
  });

  const { refetch } = query;
  const refetchRows = useCallback(() => {
    void refetch();
  }, [refetch]);

  return {
    rows: query.data ?? [],
    isPending: workOrderId !== null && query.isPending,
    isError: query.isError,
    error: query.error,
    refetch: refetchRows,
  };
};

export interface ChangeReason {
  code: string;
  codeName: string;
}

export interface ChangeReasonsResult {
  reasons: ChangeReason[];
  isPending: boolean;
  isError: boolean;
}

export const useChangeReasons = (): ChangeReasonsResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: runningChangeKeys.changeReasons,
    queryFn: async ({ signal }): Promise<ChangeReason[]> => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: {
            query: {
              codeGroupCode: CHANGE_REASON_GROUP_CODE,
              page: 1,
              size: REASON_PAGE_SIZE,
            },
          },
          signal,
        }),
      );

      return data.items.map((item) => ({
        code: item.code,
        codeName: masterName(item, item.codeName),
      }));
    },
  });

  return {
    reasons: query.data ?? [],
    isPending: query.isPending,
    isError: query.isError,
  };
};

export const useLotStatusNames = (): LookupSource => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: runningChangeKeys.lotStatuses,
    queryFn: async ({ signal }): Promise<LookupEntry[]> => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: {
            query: {
              codeGroupCode: LOT_STATUS_GROUP_CODE,
              includeInactive: true,
              page: 1,
              size: REASON_PAGE_SIZE,
            },
          },
          signal,
        }),
      );

      return data.items.map((item) => ({
        value: item.code,
        label: masterName(item, item.codeName),
        isActive: item.isActive,
      }));
    },
  });

  return {
    entries: query.data ?? [],
    isError: query.isError,
    isLoading: query.isPending,
  };
};

export interface CurrentLotView {
  lotNo: string;
  goodQty: number | null;
  targetQty: number;
}

export interface CurrentLotResult {
  lot: CurrentLotView | null;
  isPending: boolean;
  isError: boolean;
  refetch: () => void;
}

export const useCurrentLot = (lotId: number | null): CurrentLotResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: runningChangeKeys.currentLot(lotId ?? 0),
    enabled: lotId !== null,
    queryFn: async ({ signal }): Promise<CurrentLotView> => {
      if (lotId === null) {
        throw new Error('생산LOT 없이는 진척을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/trace/lots/{lotId}', {
          params: { path: { lotId }, query: { withProgress: true } },
          signal,
        }),
      );

      return {
        lotNo: data.lot.lotNo,
        goodQty: data.lot.progress?.goodQty ?? null,
        targetQty: data.lot.initialQty,
      };
    },
  });

  const { refetch } = query;
  const refetchLot = useCallback(() => {
    void refetch();
  }, [refetch]);

  return {
    lot: query.data ?? null,
    isPending: lotId !== null && query.isPending,
    isError: query.isError,
    refetch: refetchLot,
  };
};
