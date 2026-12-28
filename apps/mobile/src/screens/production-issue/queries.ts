import { NETWORK_ERROR, normalizeApiError, readEveryPage } from '@omf-mes/api-client';
import { useMutation, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { currentDeviceToken } from '../../patterns/device-token';
import { noteServerAnswered, noteServerSilent } from '../../patterns/online-status';
import { plantToday } from '../../patterns/plant-time';
import {
  ApiRequestError,
  isAbortedRequest,
  runRequest,
  type ApiCallResult,
} from '../../patterns/request';
import { useThisTerminal } from '../../patterns/this-terminal';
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
  warehouses: ['production-issue', 'warehouses'] as const,
};

export const CHOSEN_WAREHOUSE_KEY = 'production-issue.warehouse';

const PAGE_SIZE = 100;

const runWholeLot = async <TData>(call: () => Promise<ApiCallResult<TData>>): Promise<TData> => {
  let result: ApiCallResult<TData>;

  try {
    result = await call();
  } catch (cause) {
    if (!isAbortedRequest(cause)) noteServerSilent();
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
  const isRegistered = currentDeviceToken() !== null;
  const query = useThisTerminal(isRegistered);

  if (!isRegistered) return null;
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
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { size: 200 } }, signal }),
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
    queryFn: async ({ signal }) => {
      const { rows } = await readEveryPage((page) =>
        runRequest(() =>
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
            signal,
          }),
        ),
      );

      return rows.filter((each) => each.sourceDocumentTypeCode === MATERIAL_ISSUE_REQUEST);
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
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/picking-orders/{pickingOrderId}', {
          params: { path: { pickingOrderId: pickingOrderId ?? 0 } },
          signal,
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
