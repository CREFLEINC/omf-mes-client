import type { ApiClient, components } from '@omf-mes/api-client';

type WorkOrder = components['schemas']['WorkOrder'];
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import {
  toExistingRequestView,
  toShortageLineView,
  toWorkOrderView,
  type ExistingRequestListResult,
  type ShortageLineView,
  type WorkOrderListResult,
} from './types';

/**
 * 이 화면의 읽기 셋 — W/O 검색 · 소요 집계 · 기존 요청.
 *
 * 경로 리터럴은 이 파일에만 둔다 — `openapi-fetch`가 경로를 리터럴 타입으로 요구해 문자열
 * 변수로 넘기면 타입 검사가 풀린다.
 *
 * 이 화면이 소유한다 — 다른 화면 슬라이스의 같은 이름 파일을 참조하지 않는다.
 */

type Client = ApiClient['client'];

/** 한 번에 받아 둘 W/O 건수. 더 있으면 「검색어로 좁히세요」를 낸다. */
export const WORK_ORDER_SEARCH_SIZE = 50;

export const materialIssueRequestKeys = {
  all: ['material-issue-request'] as const,
  workOrders: (q: string, page: number, size: number) =>
    ['material-issue-request', 'work-orders', q, page, size] as const,
  shortage: (workOrderId: number) => ['material-issue-request', 'shortage', workOrderId] as const,
  existingAll: ['material-issue-request', 'existing'] as const,
  existing: (workOrderId: number) => ['material-issue-request', 'existing', workOrderId] as const,
  /* 요청을 발행하면 출고 예정이 늘어 남은 수량이 준다 — 발행 뒤 이 접두로 다시 받는다(omf-all-around#388). */
  freeStockAll: ['material-issue-request', 'free-stock'] as const,
  workOrder: (workOrderId: number) =>
    ['material-issue-request', 'work-order', workOrderId] as const,
  item: (itemId: number) => ['material-issue-request', 'item', itemId] as const,
};

/**
 * W/O 상세 — 피처 003 의 공장 모드(`productionWarehouseMode`)와 이 공장의 생산 창고(`productionWarehouses`,
 * 계약 §2)와, W-02-11 「보충 요청」으로 열 때 고를 W/O 자체. 모드가 아니면 화면이 지금 그대로다(FR-009a).
 * 조회가 실패해도 지금 방식으로 둔다 — 이 칸 때문에 요청 발행을 막지 않는다.
 */
export const useWorkOrderDetail = (workOrderId: number | null): UseQueryResult<WorkOrder> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialIssueRequestKeys.workOrder(workOrderId ?? 0),
    enabled: workOrderId !== null,
    retry: false,
    queryFn: async () =>
      await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}', {
          params: { path: { workOrderId: workOrderId ?? 0 } },
        }),
      ),
  });
};

/**
 * 생산 창고 · 품목별 남은 수량(쓸 수 있는 양 = 가용 − 출고 예정, 계약 `GET …/free-stock`). 열쇠는 `창고:품목`.
 * 출고 예정이 없는 자재도 가용이 있으면 온다 — 출고 예정 재고 조회(`…/planned-stock`)는 예정이 잡힌 쌍만
 * 다뤄, 재고가 있어도 「재고 있는 생산 창고 없음」으로 보였다(omf-all-around#232 2). 응답에 없는 쌍은
 * 가용도 예정도 없다.
 */
export const useFreeStock = (
  warehouseIds: readonly number[],
  itemIds: readonly number[],
): UseQueryResult<Map<string, number>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['material-issue-request', 'free-stock', [...warehouseIds], [...itemIds]] as const,
    enabled: warehouseIds.length > 0 && itemIds.length > 0,
    retry: false,
    queryFn: async () => {
      const stock = await runRequest(() =>
        client.GET('/logistics/material-issue-requests/free-stock', {
          params: { query: { warehouseIds: [...warehouseIds], itemIds: [...itemIds] } },
        }),
      );
      return new Map(
        stock.items.map((row) => [`${String(row.warehouseId)}:${String(row.itemId)}`, row.freeQty]),
      );
    },
  });
};

/** 채워 열 품목의 기본 단위 — W-02-11 「보충 요청」은 품목 번호만 준다. */
export const useItemBaseUom = (itemId: number | null): UseQueryResult<number | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialIssueRequestKeys.item(itemId ?? 0),
    enabled: itemId !== null,
    retry: false,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/items/{itemId}', { params: { path: { itemId: itemId ?? 0 } } }),
      );
      return data.item.baseUomId ?? null;
    },
  });
};

/**
 * 요청을 만들 수 있는 W/O 상태 — 편성 · 확정 · 배포 · 진행 · 중단. 완료 · 마감 · 취소는 뺀다.
 * 취소된 W/O 는 계획이 지워져 「BOM 소요량 불러오기」가 「BOM 을 풀 계획이 없는 W/O」로 거절됐다(2026-12-09).
 * 배포 전 W/O 는 남긴다 — 아래 「상태로 좁히지 않는다」(스펙 §5-6)의 뜻은 배포 전 W/O 를 지키는 것이다.
 */
const REQUESTABLE_STATUSES = 'PLANNED,CONFIRMED,RELEASED,IN_PROGRESS,SUSPENDED';

const fetchWorkOrders = async (
  client: Client,
  q: string,
  page: number,
  size: number,
): Promise<WorkOrderListResult> => {
  const data = await runRequest(() =>
    client.GET('/production/work-orders', {
      params: {
        query: {
          ...(q === '' ? {} : { q }),
          statusCode: REQUESTABLE_STATUSES,
          /* 실적 누계는 이 화면이 쓰지 않는다 — 켜면 줄마다 집계를 세게 된다. */
          withProgress: false,
          page,
          size,
        },
      },
    }),
  );

  return {
    items: data.items.map(toWorkOrderView),
    page: data.page,
  };
};

/**
 * 대상 W/O 검색.
 *
 * ⛔ **`open=true` 로 좁히지 않는다.** 스펙 §5-6 이 W/O 검색·선택을 항상 열어 두라고 적었고, `open=true`
 * 로 좁히면 아직 배포되지 않은 W/O 가 목록에서 사라진다 — 그 W/O 의 부족 자재를 미리 요청할
 * 길이 없어진다. 끝난 W/O(완료 · 마감 · 취소)만 뺀다(`REQUESTABLE_STATUSES`).
 *
 * **글자마다 찾지 않는다.** 확정된 검색어(`q`)만 받는다 — 확정 전에는 화면이 부르지 않는다.
 */
export const useWorkOrderSearch = (
  q: string,
  page = 1,
  size: number = WORK_ORDER_SEARCH_SIZE,
): UseQueryResult<WorkOrderListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialIssueRequestKeys.workOrders(q, page, size),
    queryFn: () => fetchWorkOrders(client, q, page, size),
    /* 쪽을 옮기는 동안 앞 쪽 줄을 그대로 둔다 — 목록이 비었다 차는 깜박임을 막는다. */
    placeholderData: keepPreviousData,
  });
};

/**
 * 소요·기출고·부족 — **한 호출이 표의 세 열을 다 채운다.**
 *
 * ⛔ **자재 명세(BOM)를 따로 조회하지 않는다**(요구서 §3-9 명시). 부족은 서버가 낸다
 * (공유계약 L-2) — 화면이 소요에서 기출고를 빼 다시 세지 않는다.
 *
 * **버튼을 눌러야 부른다.** W/O 를 고르는 것만으로는 부르지 않는다 — 사용자가 「불러오기」를
 * 눌러야 이미 손보던 줄이 갈릴 수 있다는 사실이 조작에 드러난다.
 */
export const useShortage = (
  workOrderId: number | null,
  enabled: boolean,
): UseQueryResult<ShortageLineView[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialIssueRequestKeys.shortage(workOrderId ?? 0),
    enabled: enabled && workOrderId !== null,
    queryFn: () => {
      if (workOrderId === null) {
        throw new Error('W/O 를 고르기 전에는 소요량을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/logistics/material-issue-requests/shortage', {
          params: { query: { workOrderId } },
        }),
      ).then((data) => data.items.map(toShortageLineView));
    },
  });
};

/**
 * 같은 W/O 앞으로 이미 발행된 요청.
 *
 * **실패하면 조용히 접는다** — 경고를 세우지 못했다는 이유로 발행을 막지 않는다. 스펙 §6 이
 * 애초에 중복을 막지 않는다고 적었으므로, 이 조회는 알림이지 관문이 아니다.
 */
export const useExistingRequests = (
  workOrderId: number | null,
): UseQueryResult<ExistingRequestListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialIssueRequestKeys.existing(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: () => {
      if (workOrderId === null) {
        throw new Error('W/O 를 고르기 전에는 기존 요청을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/logistics/material-issue-requests', {
          params: { query: { workOrderId } },
        }),
      ).then((data) => ({
        items: data.items.map(toExistingRequestView),
        /*
         * ⚠ **건수는 쪽 길이가 아니라 전체다.** `size` 를 지정하지 않아 쪽 크기를 서버가 정하므로,
         * 첫 쪽 길이로 「N건」이라 말하면 요청이 쌓인 W/O 에서 **실제보다 적게** 단언하게 된다 —
         * 중복 경고가 이 화면의 목적 중 하나라 그 숫자가 어긋나면 경고의 값이 깎인다.
         */
        total: data.page.total,
      }));
    },
  });
};
