import type { components } from '@omf-mes/api-client';
import { useQueries, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useEffect } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { productionFlowKeys } from './flow-queries';
import { applyResultProgress, productionResultKeys } from './queries';
import type { ProductionResult, ProductionResultCorrect } from './result-correction-model';

type CodeValue = components['schemas']['CodeValue'];

/** 한 쪽 건수 — 서버가 한 쪽을 200건으로 자른다. 그보다 많으면 최근 것만 보인다(서버가 최근 순으로 낸다). */
export const RESULT_PAGE_SIZE = 200;

export interface WorkOrderResults {
  items: ProductionResult[];
  /** 한 쪽에 다 들지 않아 오래된 실적이 빠졌다. */
  truncated: boolean;
}

export const resultCorrectionKeys = {
  all: ['production-result-correction'] as const,
  results: (workOrderId: number) =>
    ['production-result-correction', 'results', workOrderId] as const,
  reasons: ['production-result-correction', 'reasons'] as const,
  hasRows: (workOrderId: number) =>
    ['production-result-correction', 'has-rows', workOrderId] as const,
};

/**
 * 이 작업지시에 실적 행이 하나라도 있는가. 진척(양품·불량 합)이 0 이어도 0 으로 정정한 실적이 남아 있을 수 있다 —
 * 그 실적을 다시 정정할 길이 사라지지 않게 행으로 센다.
 */
export const useHasResultRows = (
  workOrderId: number | null,
  enabled: boolean,
): UseQueryResult<boolean> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: resultCorrectionKeys.hasRows(workOrderId ?? 0),
    enabled: enabled && workOrderId !== null,
    queryFn: async () => {
      if (workOrderId === null) throw new Error('작업지시가 없으면 실적을 세지 않습니다.');
      const data = await runRequest(() =>
        client.GET('/production/production-results', {
          params: { query: { workOrderId, page: 1, size: 1 } },
        }),
      );

      return data.page.total > 0;
    },
  });
};

/**
 * 정정할 수 있는 실적 — 정정 체인의 끝만(`latestOnly`). 이미 정정된 실적은 서버가 거절하므로 받지 않는다.
 * 한 쪽만 읽는다 — 정정은 대개 최근 실적이라, 넘치면 빠졌다는 사실만 알린다.
 */
export const useWorkOrderResults = (
  workOrderId: number,
  enabled: boolean,
): UseQueryResult<WorkOrderResults> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: resultCorrectionKeys.results(workOrderId),
    enabled,
    staleTime: 0,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/production/production-results', {
          params: {
            query: { workOrderId, latestOnly: true, page: 1, size: RESULT_PAGE_SIZE },
          },
        }),
      );

      return { items: data.items, truncated: data.page.total > data.items.length };
    },
  });
};

type FreshLot = components['schemas']['LotDetailResponse']['lot'];

export interface FreshLotDetails {
  /** 정정 «뒤»에 읽은 LOT 만 담는다 — 그 전에 읽은 값(정정 전 누계)은 판정에도 인쇄에도 쓰지 않는다. */
  byId: Map<number, FreshLot>;
  /** 아직 정정 뒤 값을 받지 못한 LOT 이 있고 읽는 중이다. */
  checking: boolean;
  /** 정정 뒤 다시 읽기가 실패한 LOT 이 있다. */
  failed: boolean;
  retry: () => void;
}

/**
 * LOT 마다 서버가 센 양품 누계(정정 체인의 현재 배분 합)를 정정 뒤 값으로만 낸다. 실적 한 건의 배분이 0 이 돼도 같은
 * LOT 의 다른 실적이 있으면 누계는 0 이 아니라서, 라벨을 버릴지·찍을 수량은 누계로 가른다.
 *
 * ⛔ 쓰기 훅은 무효화를 기다리지 않고 성공을 알리고, 비활성 캐시는 정정 전 누계를 먼저 낸다. 그래서 `since`(정정 성공
 *    시각) 뒤에 받은 값만 쓴다 — 다시 읽기가 실패하면 옛 값이 남으므로 실패로 알리고 쓰지 않는다.
 * ⚠ 키·응답 모양이 `useLotDetail` 과 같아야 한다 — 같은 캐시를 나눠 쓴다.
 */
export const useFreshLotDetails = (lotIds: readonly number[], since: number): FreshLotDetails => {
  const { client } = useApiClient();
  const results = useQueries({
    queries: lotIds.map((lotId) => ({
      queryKey: productionFlowKeys.lotDetail(lotId),
      queryFn: () =>
        runRequest(() =>
          client.GET('/trace/lots/{lotId}', {
            params: { path: { lotId }, query: { withProgress: true } },
          }),
        ),
    })),
  });
  const byId = new Map<number, FreshLot>();
  let checking = false;
  let failed = false;
  const idle: (() => void)[] = [];
  for (const [index, result] of results.entries()) {
    const lotId = lotIds[index];
    const isFresh =
      result.data !== undefined &&
      result.dataUpdatedAt >= since &&
      !result.isFetching &&
      !result.isError;
    if (lotId !== undefined && isFresh && result.data !== undefined) {
      byId.set(lotId, result.data.lot);
    } else if (result.isError && !result.isFetching) {
      failed = true;
    } else {
      checking = true;
      /* 정정 전 값이 아직 신선하다고 남아 다시 읽지 않는 LOT — 직접 다시 읽게 한다. */
      if (!result.isFetching) idle.push(() => void result.refetch());
    }
  }
  const idleCount = idle.length;
  useEffect(() => {
    for (const refetch of idle) refetch();
    /* 다시 읽을 LOT 수가 바뀔 때만 — 매 렌더 새로 만드는 함수 목록을 의존성으로 두면 렌더마다 다시 읽는다. */
  }, [idleCount]);

  return {
    byId,
    checking,
    failed,
    retry: () => {
      for (const result of results) {
        if (!result.isFetching) void result.refetch();
      }
    },
  };
};

/** 정정 사유 — 서버가 같은 코드 그룹으로 대조한다. */
export const useCorrectReasons = (enabled: boolean): UseQueryResult<CodeValue[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: resultCorrectionKeys.reasons,
    enabled,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: {
            query: { codeGroupCode: 'PRODUCTION_RESULT_CORRECT_REASON', page: 1, size: 100 },
          },
        }),
      );

      return data.items
        .filter((item) => item.isActive)
        .sort((left, right) => left.displayOrder - right.displayOrder);
    },
  });
};

/* `lotId` 칸 오류는 칸 아래에 바로 두지 않는다 — 정정 창이 코드(REQUIRED·INVALID)로 LOT 칸을 열고 접는다. */
const CORRECT_FIELDS = ['reasonCode', 'note', 'goodQty', 'defectQty'] as const;

/**
 * 실적 정정 한 번. 같은 시도의 재전송이 두 번 정정되지 않게 멱등 키를 적용될 때까지 붙든다 —
 * 부르는 쪽이 실적마다 새로 세워 다음 정정은 새 키로 나간다.
 */
export const useResultCorrect = ({
  productionResultId,
  workerNo,
  onSuccess,
}: {
  productionResultId: number;
  workerNo: string;
  onSuccess: (result: ProductionResult) => void;
}): MasterWriteResult<ProductionResultCorrect> => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useMasterWrite<ProductionResultCorrect, ProductionResult>({
    request: (body, headers) =>
      client.POST('/production/production-results/{productionResultId}:correct', {
        params: {
          path: { productionResultId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'], 'X-Worker-No': workerNo },
        },
        body,
      }),
    etagPath: null,
    /* 정정은 LOT 양품 누계·W/O 진척·라벨 수량을 바꾼다 — 이 화면이 읽은 것을 모두 다시 읽는다. */
    invalidateKeys: [resultCorrectionKeys.all, productionFlowKeys.all, productionResultKeys.all],
    knownFields: CORRECT_FIELDS,
    keyLifetime: 'until-applied',
    /* 응답에 실린 작업지시 진척(서버 #1305)을 먼저 넣는다 — 위 무효화의 다시 읽기는 예비로 그대로 돈다. */
    onSuccess: (result) => {
      applyResultProgress(queryClient, result);
      onSuccess(result);
    },
  });
};
