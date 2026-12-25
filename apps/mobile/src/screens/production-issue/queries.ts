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

export const productionIssueKeys = {
  allOrders: ['production-issue', 'orders'] as const,
  orders: (warehouseId: number | null) => ['production-issue', 'orders', warehouseId] as const,
  order: (pickingOrderId: number | null) => ['production-issue', 'order', pickingOrderId] as const,
  device: (terminalId: number | null) => ['production-issue', 'device', terminalId] as const,
  warehouses: ['production-issue', 'warehouses'] as const,
};

export const CHOSEN_WAREHOUSE_KEY = 'production-issue.warehouse';

const PAGE_SIZE = 100;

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

  if (terminalId === null) return null;
  if (query.isError) return null;
  if (query.data === undefined) return undefined;
  const { warehouseId, warehouseName } = query.data;

  return warehouseId === undefined || warehouseId === null || !warehouseName
    ? null
    : { warehouseId, warehouseName };
};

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
