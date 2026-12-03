import type { components } from '@omf-mes/api-client';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { productionFlowKeys } from './flow-queries';
import { productionResultKeys } from './queries';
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

/**
 * LOT 마다 서버가 센 양품 누계 — 정정 체인의 현재 배분 합이다. 실적 한 건의 배분이 0 이 돼도 같은 LOT 의 다른 실적이
 * 있으면 누계는 0 이 아니라서, 라벨을 버릴지는 누계로 가른다. 아직 모르면 그 LOT 은 맵에 없다.
 *
 * ⚠ 키·응답 모양이 `useLotDetail` 과 같아야 한다 — 같은 캐시를 나눠 쓴다.
 */
export const useLotGoodTotals = (lotIds: readonly number[]): Map<number, number> => {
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
  const totals = new Map<number, number>();
  for (const [index, result] of results.entries()) {
    const lotId = lotIds[index];
    const goodQty = result.data?.lot.progress?.goodQty;
    if (lotId !== undefined && goodQty !== undefined) totals.set(lotId, goodQty);
  }

  return totals;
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

const CORRECT_FIELDS = ['reasonCode', 'note', 'goodQty', 'defectQty', 'lotId'] as const;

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
    onSuccess,
  });
};
