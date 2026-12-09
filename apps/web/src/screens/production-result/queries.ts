import { useQuery, type QueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import type { ProcessDefectCode } from './defect-draft';
import type { Lot, WorkOrder } from './types';

/**
 * 이 화면이 쓰는 조회와 캐시 키. 무효화 범위를 한 곳에서 읽을 수 있게 모아 둔다.
 * 이 화면이 소유한다 — 다른 화면 슬라이스의 키 모듈을 참조하지 않는다.
 */
export const productionResultKeys = {
  all: ['production-result'] as const,
  workOrder: (workOrderId: number) => ['production-result', 'work-order', workOrderId] as const,
  lots: (workOrderId: number) => ['production-result', 'lots', workOrderId] as const,
  defectCodes: (processId: number) => ['production-result', 'defect-codes', processId] as const,
};

/** 한 공정에 매핑된 불량 코드는 수십 건이다 — 한 쪽에 다 받는다. */
const DEFECT_CODE_PAGE_SIZE = 200;

/** 고를 불량 코드와, 전체 목록으로 대신했으면 그 까닭(공정 없음 · 공정에 연결된 코드 없음). */
export interface ProcessDefectCodes {
  items: ProcessDefectCode[];
  fallback: 'noProcess' | 'unlinked' | null;
}

/**
 * 이 W/O 공정에 연결된 불량 코드(서버가 연결로 거른다). 공정이 없거나 연결된 상세 코드가 없으면 사용 중인 전체 코드로
 * 대신한다 — 실적 입력이 기준정보 빈 곳 때문에 멈추지 않게(사용자 결정 2026-12-09). 서버 저장도 연결을 보지 않는다(#1279).
 * `processId` 가 `undefined` 면 아직 W/O 를 모른다 — 부르지 않는다.
 */
export const useProcessDefectCodes = (
  processId: number | null | undefined,
): UseQueryResult<ProcessDefectCodes> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: productionResultKeys.defectCodes(processId ?? 0),
    enabled: processId !== undefined,
    queryFn: async () => {
      const all = async () =>
        (
          await fetchAllPages((page, size) =>
            runRequest(() =>
              client.GET('/quality/defect-codes', { params: { query: { page, size } } }),
            ),
          )
        ).items;
      if (processId === null || processId === undefined) {
        return { items: await all(), fallback: 'noProcess' as const };
      }
      const data = await runRequest(() =>
        client.GET('/quality/defect-codes', {
          params: { query: { processId, page: 1, size: DEFECT_CODE_PAGE_SIZE } },
        }),
      );
      const hasDetail = data.items.some((code) => code.parentDefectCodeId != null && code.isActive);
      return hasDetail
        ? { items: data.items, fallback: null }
        : { items: await all(), fallback: 'unlinked' as const };
    },
  });
};

/** 서버가 인라인으로 낼 수 있는 오류를 이 화면의 어느 칸에 놓을지. 없는 칸은 적지 않는다. */
export const SAVE_FIELDS = ['goodQty', 'remarks'] as const;

/**
 * 작업지시 한 건 — **헤더의 W/O·품목과 잔여수량의 출처**.
 *
 * ⭐ **`withProgress` 를 켠다.** 잔여수량은 「지시 수량 − 양품 누계」인데 누계는 이 옵션이
 * 있을 때만 실려 온다. 켜지 않으면 `progress` 가 비어 오고, 그때는 **잔여를 모르는 것**이지
 * 0 인 것이 아니다.
 */
export const useWorkOrder = (workOrderId: number | null): UseQueryResult<WorkOrder> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: productionResultKeys.workOrder(workOrderId ?? 0),
    enabled: workOrderId !== null,
    /*
     * 진척(양품 누계 · 달성 판정)은 실적마다 바뀌고 [작업지시 마감]이 설지를 가른다 — 앱 기본 30초 동안 옛 값을 쓰지
     * 않게 화면에 들어올 때마다, 창이 다시 보일 때마다 다시 읽는다(2026-12-09 마감 버튼 늦게 선 버그). 이 조회에는
     * 편집 중인 값이 없어 다시 읽어도 칸이 흔들리지 않는다.
     */
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: () => {
      if (workOrderId === null) {
        throw new Error('작업지시를 모르면 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}', {
          params: { path: { workOrderId }, query: { withProgress: true } },
        }),
      );
    },
  });
};

/**
 * 실적 등록 · 정정 응답에 실려 온 작업지시 진척을 캐시에 바로 넣는다(서버 #1305). 같은 거래에서 셈한 값이라 다시
 * 읽기보다 먼저 맞는다 — [작업지시 마감]이 실적 직후 바로 선다(2026-12-09 마감 버튼 늦게 선 버그).
 *
 * 응답에 진척이 없으면(배포 전 멱등 기록의 재전송 · 옛 서버) 아무것도 하지 않고 거짓을 돌려준다 — 부르는 쪽이 다시 읽는다.
 */
export const applyResultProgress = (
  queryClient: QueryClient,
  result: { workOrderId: number; workOrderProgress?: WorkOrder['progress'] } | undefined,
): boolean => {
  const progress = result?.workOrderProgress;

  if (result === undefined || progress === undefined) return false;

  const key = productionResultKeys.workOrder(result.workOrderId);

  if (queryClient.getQueryData<WorkOrder>(key) === undefined) return false;

  queryClient.setQueryData<WorkOrder>(key, (old) =>
    old === undefined ? old : { ...old, progress },
  );

  return true;
};

/**
 * 이 작업지시가 원천인 LOT 목록 — 좌단 《대상 LOT》.
 *
 * ⭐ **`workOrderId` 축이 정본이다.** 계약이 이 축의 설명에 「POP 의 실적 대상 LOT 선택
 * (`P-02-04` §5)」을 직접 적어 두었다.
 *
 * ⚠ **완료 여부로 좁히지 않는다.** 스펙이 그런 필터를 적은 적이 없고, 여기서 임의로 걸면
 * 설계가 승인한 적 없는 판단이 목록에 굳는다.
 */
export const useTargetLots = (workOrderId: number | null): UseQueryResult<Lot[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: productionResultKeys.lots(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: async (): Promise<Lot[]> => {
      if (workOrderId === null) {
        throw new Error('작업지시를 모르면 대상 LOT 을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/trace/lots', { params: { query: { workOrderId } } }),
      );

      return data.items;
    },
  });
};
