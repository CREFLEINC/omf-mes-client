import { NETWORK_ERROR, normalizeApiError } from '@omf-mes/api-client';
import { useMutation, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { currentDeviceToken } from '../../patterns/device-token';
import { noteServerAnswered, noteServerSilent } from '../../patterns/online-status';
import { plantToday } from '../../patterns/plant-time';
import { ApiRequestError, runRequest, type ApiCallResult } from '../../patterns/request';
import { readTerminalIdFromToken } from '../../patterns/token-claims';
import {
  MATERIAL_ISSUE_REQUEST,
  OPEN_ORDER_STATUS,
  WholeLotRequestError,
  type CompletionResult,
  type DeviceWarehouse,
  type OrderDetail,
  type PickingOrder,
  type PickLotResponse,
  type Preview,
  type WarehouseFacts,
} from './model';

/**
 * M-01-16 생산창고 출고의 서버 호출(피처 021 · contracts/whole-lot-api.md §1~§4).
 *
 * | 무엇 | 경로 |
 * | --- | --- |
 * | 지시서 목록(LOT 통째만) | `GET /logistics/picking-orders?wholeLot=true&statusCode=REGISTERED` |
 * | 지시서 상세 | `GET /logistics/picking-orders/{id}` |
 * | LOT 통째 집기 · 집기 취소 | `POST …/{id}:pick-lot` · `POST …/{id}:unpick-lot` |
 * | 출고 완료 미리보기 · 출고 완료 | `GET …/{id}/completion-preview` · `POST …/{id}:complete` |
 *
 * ⭐ 쓰기는 오프라인 대기열(outbox)에 넣지 않고 바로 보낸다(FR-018) — 「다른 지시서에서 집지 않았는지」를 그 순간 서버가
 *    판정해야 한다. 멱등 키는 한 시도에 하나다(같은 누름을 다시 보내도 한 번만 적용된다).
 */
export const productionIssueKeys = {
  orders: (warehouseId: number | null) => ['production-issue', 'orders', warehouseId] as const,
  order: (pickingOrderId: number | null) => ['production-issue', 'order', pickingOrderId] as const,
  device: (terminalId: number | null) => ['production-issue', 'device', terminalId] as const,
  warehouses: ['production-issue', 'warehouses'] as const,
};

/** 고른 창고를 이 기기에 기억하는 키(FR-020a). */
export const CHOSEN_WAREHOUSE_KEY = 'production-issue.warehouse';

const PAGE_SIZE = 100;

/**
 * 통째 지시서 쓰기 — 거절 본문(코드 · 막힘 · 새 미리보기)을 버리지 않고 함께 던진다. 연결 판정은 공용 `runRequest` 와 같다.
 */
const runWholeLot = async <TData>(call: () => Promise<ApiCallResult<TData>>): Promise<TData> => {
  let result: ApiCallResult<TData>;

  try {
    result = await call();
  } catch (cause) {
    noteServerSilent();
    throw new ApiRequestError(NETWORK_ERROR, { cause });
  }

  noteServerAnswered();

  if (!result.response.ok) {
    const { status } = result.response;
    throw new WholeLotRequestError(normalizeApiError(status, result.error), status, result.error);
  }

  return result.data as TData;
};

/** 이 PDA 에 연결된 창고 — 없으면 null(공장 전체), 모르면 undefined. */
export const useDeviceWarehouse = (): DeviceWarehouse | null | undefined => {
  const { client } = useApiClient();
  const token = currentDeviceToken();
  const terminalId = token === null ? null : readTerminalIdFromToken(token);
  const query = useQuery({
    queryKey: productionIssueKeys.device(terminalId),
    enabled: terminalId !== null,
    queryFn: () =>
      runRequest(() =>
        client.GET('/mdm/terminals/{terminalId}', {
          params: { path: { terminalId: terminalId ?? 0 } },
        }),
      ),
  });

  /* 기기 번호가 없으면(등록 전 시험 · 개발) 연결 없음으로 본다. */
  if (terminalId === null) return null;
  if (query.isError) return null;
  if (query.data === undefined) return undefined;
  const { warehouseId, warehouseName } = query.data;

  return warehouseId === undefined || warehouseId === null || !warehouseName
    ? null
    : { warehouseId, warehouseName };
};

/** 창고 이름 · 유형 — 기기 창고가 생산 창고인지, 창고별 묶음의 이름. 못 읽으면 빈 표. */
export const useWarehouseFacts = (): ((warehouseId: number) => WarehouseFacts | undefined) => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: productionIssueKeys.warehouses,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { size: 200 } } }),
      );

      return new Map(
        data.items.map((each) => [
          each.warehouseId,
          { name: each.warehouseName, typeCode: each.warehouseTypeCode } satisfies WarehouseFacts,
        ]),
      );
    },
  });

  return (warehouseId) => query.data?.get(warehouseId);
};

/**
 * LOT 통째 지시서 목록 — 기기 창고가 있으면 그 창고만(`warehouseId`). 쪽을 이어 받고 출하 피킹은 버린다(M-01-08 과 같다).
 */
export const useWholeLotOrders = (
  warehouseId: number | null,
  enabled: boolean,
): UseQueryResult<PickingOrder[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: productionIssueKeys.orders(warehouseId),
    enabled,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async () => {
      const orders: PickingOrder[] = [];
      let received = 0;

      for (let page = 1; ; page += 1) {
        const data = await runRequest(() =>
          client.GET('/logistics/picking-orders', {
            params: {
              query: {
                statusCode: OPEN_ORDER_STATUS,
                wholeLot: true,
                ...(warehouseId === null ? {} : { warehouseId }),
                page,
                size: PAGE_SIZE,
              },
            },
          }),
        );

        received += data.items.length;
        orders.push(
          ...data.items.filter((each) => each.sourceDocumentTypeCode === MATERIAL_ISSUE_REQUEST),
        );

        if (data.items.length === 0 || received >= data.page.total) return orders;
      }
    },
  });
};

/** 지시서 상세 — 열 때마다 다시 묻는다(다른 기기가 그사이 집었을 수 있다). */
export const useWholeLotOrder = (pickingOrderId: number | null): UseQueryResult<OrderDetail> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: productionIssueKeys.order(pickingOrderId),
    enabled: pickingOrderId !== null,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: () =>
      runRequest(() =>
        client.GET('/logistics/picking-orders/{pickingOrderId}', {
          params: { path: { pickingOrderId: pickingOrderId ?? 0 } },
        }),
      ),
  });
};

interface WriteBase {
  pickingOrderId: number;
  idempotencyKey: string;
  workerNo: string;
}

/** LOT 통째 집기(§1) — 수량은 보내지 않는다. */
export const usePickLot = () => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: ({
      pickingOrderId,
      idempotencyKey,
      workerNo,
      lotNo,
    }: WriteBase & { lotNo: string }): Promise<PickLotResponse> =>
      runWholeLot(() =>
        client.POST('/logistics/picking-orders/{pickingOrderId}:pick-lot', {
          params: {
            path: { pickingOrderId },
            header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo },
          },
          body: { lotNo, businessDate: plantToday(), occurredAt: new Date().toISOString() },
        }),
      ),
  });
};

/** 집기 취소(§2). */
export const useUnpickLot = () => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: ({
      pickingOrderId,
      idempotencyKey,
      workerNo,
      lotId,
    }: WriteBase & { lotId: number }): Promise<OrderDetail> =>
      runWholeLot(() =>
        client.POST('/logistics/picking-orders/{pickingOrderId}:unpick-lot', {
          params: {
            path: { pickingOrderId },
            header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo },
          },
          body: { lotId },
        }),
      ),
  });
};

/** 출고 완료 미리보기(§3) — 누를 때마다 그 순간 재고로 다시 받는다. */
export const useCompletionPreview = () => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: (pickingOrderId: number): Promise<Preview> =>
      runWholeLot(() =>
        client.GET('/logistics/picking-orders/{pickingOrderId}/completion-preview', {
          params: { path: { pickingOrderId } },
        }),
      ),
  });
};

/** 출고 완료(§3) — 미리보기 token 과 피킹 0건 확인. */
export const useCompleteOrder = () => {
  const { client } = useApiClient();

  return useMutation({
    mutationFn: ({
      pickingOrderId,
      idempotencyKey,
      workerNo,
      token,
      confirmUnpicked,
    }: WriteBase & { token: string; confirmUnpicked: boolean }): Promise<CompletionResult> =>
      runWholeLot(() =>
        client.POST('/logistics/picking-orders/{pickingOrderId}:complete', {
          params: {
            path: { pickingOrderId },
            header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo },
          },
          /* C-8 — 공장 업무일(필수) · 발생 시각. 피킹 0건 출고만 확인을 싣는다. */
          body: {
            token,
            ...(confirmUnpicked ? { confirmUnpicked: true } : {}),
            businessDate: plantToday(),
            occurredAt: new Date().toISOString(),
          },
        }),
      ),
  });
};
