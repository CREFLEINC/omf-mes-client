import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { productionFlowKeys } from './flow-queries';
import { productionResultKeys } from './queries';
import type { ProductionResult, ProductionResultCorrect } from './result-correction-model';

type CodeValue = components['schemas']['CodeValue'];

/** 한 쪽 건수 — 계약이 상한을 두지 않아 기본값(50)보다 넉넉히 받고 남은 쪽은 이어 읽는다. */
const RESULT_PAGE_SIZE = 200;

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

/** 이 작업지시의 실적 전부. 일부만 받으면 이미 정정된 실적을 끝으로 잘못 볼 수 있어 끝 쪽까지 읽는다. */
export const useWorkOrderResults = (
  workOrderId: number,
  enabled: boolean,
): UseQueryResult<ProductionResult[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: resultCorrectionKeys.results(workOrderId),
    enabled,
    staleTime: 0,
    queryFn: async () => {
      const read = (page: number) =>
        runRequest(() =>
          client.GET('/production/production-results', {
            params: { query: { workOrderId, page, size: RESULT_PAGE_SIZE } },
          }),
        );
      const first = await read(1);
      const pages = Math.ceil(first.page.total / Math.max(1, first.page.size));
      const rest = await Promise.all(
        Array.from({ length: Math.max(0, pages - 1) }, (_, index) => read(index + 2)),
      );

      return [first, ...rest].flatMap((response) => response.items);
    },
  });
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
