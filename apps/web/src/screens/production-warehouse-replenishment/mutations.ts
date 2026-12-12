import { createIdempotencyKey } from '@omf-mes/api-client';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequestWithResponse, type ApiCallResult } from '../../patterns/request';
import type {
  MaterialIssueCloseRemaining,
  MaterialIssueRequest,
  MaterialIssueRequestDetail,
  ReplenishmentArrivalReceive,
  ReplenishmentAutoStart,
  ReplenishmentAutoResult,
  ReplenishmentItem,
  ReplenishmentItemCreate,
  ReplenishmentItemDeleted,
  ReplenishmentItemUpdate,
  ReplenishmentRequestCreate,
  ReplenishmentRequestCreated,
  ReplenishmentRun,
  ReplenishmentSettings,
  ShopfloorReceiptDetail,
} from './api-types';
import { replenishmentKeys } from './queries';

export const useCreateRequest = (
  onSuccess: (created: ReplenishmentRequestCreated) => void,
): MasterWriteResult<ReplenishmentRequestCreate> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: (body, headers) =>
      client.POST('/logistics/replenishment-requests', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [replenishmentKeys.all],
    knownFields: [],
    onSuccess,
  });
};

export const useCancelRequest = (
  id: number,
  onSuccess: (saved: MaterialIssueRequestDetail) => void,
): MasterWriteResult<{ versionNo: number }> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: (body, headers) =>
      client.POST('/logistics/material-issue-requests/{materialIssueRequestId}:cancel', {
        params: {
          path: { materialIssueRequestId: id },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: [replenishmentKeys.all],
    knownFields: [],
    onSuccess,
  });
};

export const useCloseRemaining = (
  id: number,
  onSuccess: (saved: MaterialIssueRequest) => void,
): MasterWriteResult<MaterialIssueCloseRemaining> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: (body, headers) =>
      client.POST('/logistics/material-issue-requests/{materialIssueRequestId}:close-remaining', {
        params: {
          path: { materialIssueRequestId: id },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: [replenishmentKeys.all],
    knownFields: ['reasonCode', 'remark'],
    onSuccess,
  });
};

export type ItemSave =
  | { mode: 'create'; body: ReplenishmentItemCreate }
  | { mode: 'update'; id: number; body: ReplenishmentItemUpdate };

export const useSaveItem = (
  onSuccess: (saved: ReplenishmentItem) => void,
): MasterWriteResult<ItemSave> => {
  const { client } = useApiClient();
  return useMasterWrite<ItemSave, ReplenishmentItem>({
    request: (save, headers) =>
      save.mode === 'create'
        ? client.POST('/logistics/replenishment-items', {
            params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
            body: save.body,
          })
        : client.PUT('/logistics/replenishment-items/{replenishmentItemId}', {
            params: {
              path: { replenishmentItemId: save.id },
              header: { 'Idempotency-Key': headers['Idempotency-Key'] },
            },
            body: save.body,
          }),
    etagPath: null,
    invalidateKeys: [replenishmentKeys.all],
    knownFields: ['reorderPointQty', 'targetQty', 'sourceWarehouseId', 'itemId'],
    onSuccess,
  });
};

export const useDeleteItem = (
  onSuccess: (deleted: ReplenishmentItemDeleted) => void,
): MasterWriteResult<number> => {
  const { client } = useApiClient();
  return useMasterWrite<number, ReplenishmentItemDeleted>({
    request: (id, headers) =>
      client.DELETE('/logistics/replenishment-items/{replenishmentItemId}', {
        params: {
          path: { replenishmentItemId: id },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
      }),
    etagPath: null,
    invalidateKeys: [replenishmentKeys.all],
    knownFields: [],
    onSuccess,
  });
};

export const RUN_TIME_POLICY_CODE = 'REPLENISHMENT_RUN_TIME';

export interface RunTimeSave {
  plantId: number;
  today: string;
  plantDefault: string | null;
  warehouses: { warehouseId: number; runTime: string | null; versionNo: number }[];
}

type Warehouse = ReplenishmentSettings['warehouses'][number];

export const useSaveRunTimes = (onSuccess: () => void): MasterWriteResult<RunTimeSave> => {
  const { client } = useApiClient();

  const savePlantDefault = async (
    save: RunTimeSave,
    key: string,
  ): Promise<ApiCallResult<unknown>> => {
    const list = await client.GET('/app/operation-policies', {
      params: { query: { policyCode: RUN_TIME_POLICY_CODE, plantId: save.plantId, size: 200 } },
    });
    if (list.error !== undefined) return list;
    const sameDay = list.data.items.find(
      (row) => row.plantId === save.plantId && row.effectiveFrom === save.today,
    );
    if (sameDay === undefined) {
      return client.POST('/app/operation-policies', {
        params: { header: { 'Idempotency-Key': key } },
        body: {
          policyCode: RUN_TIME_POLICY_CODE,
          plantId: save.plantId,
          valueText: save.plantDefault,
          effectiveFrom: save.today,
        },
      });
    }
    const { response } = await runRequestWithResponse(() =>
      client.GET('/app/operation-policies/{operationPolicyId}', {
        params: { path: { operationPolicyId: sameDay.operationPolicyId } },
      }),
    );
    return client.PUT('/app/operation-policies/{operationPolicyId}', {
      params: {
        path: { operationPolicyId: sameDay.operationPolicyId },
        header: { 'Idempotency-Key': key, 'If-Match': response.headers.get('ETag') ?? '' },
      },
      body: {
        valueText: save.plantDefault,
        effectiveFrom: sameDay.effectiveFrom,
        effectiveTo: sameDay.effectiveTo ?? null,
      },
    });
  };

  return useMasterWrite<RunTimeSave, unknown>({
    request: async (save, headers) => {
      let last: ApiCallResult<unknown> | undefined;
      let first = true;
      const nextKey = (): string => {
        const key = first ? headers['Idempotency-Key'] : createIdempotencyKey();
        first = false;
        return key;
      };
      if (save.plantDefault !== null) {
        last = await savePlantDefault(save, nextKey());
        if (last.error !== undefined) return last;
      }
      for (const warehouse of save.warehouses) {
        last = (await client.PUT('/logistics/replenishment-settings/warehouses/{warehouseId}', {
          params: {
            path: { warehouseId: warehouse.warehouseId },
            header: { 'Idempotency-Key': nextKey() },
          },
          body: { runTime: warehouse.runTime, versionNo: warehouse.versionNo },
        })) as ApiCallResult<Warehouse>;
        if (last.error !== undefined) return last;
      }
      if (last === undefined) throw new Error('바꾼 시각이 없으면 저장하지 않는다.');
      return last;
    },
    etagPath: null,
    invalidateKeys: [replenishmentKeys.all],
    knownFields: [],
    onSuccess,
  });
};

export const useRunNow = (
  onSuccess: (run: ReplenishmentRun) => void,
): MasterWriteResult<number> => {
  const { client } = useApiClient();
  return useMasterWrite<number, ReplenishmentRun>({
    request: (warehouseId, headers) =>
      client.POST('/logistics/replenishment-settings/warehouses/{warehouseId}:run', {
        params: {
          path: { warehouseId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
      }),
    etagPath: null,
    invalidateKeys: [replenishmentKeys.all],
    knownFields: [],
    onSuccess,
  });
};

export interface AutoSave {
  warehouseId: number;
  enabled: boolean;
  start?: ReplenishmentAutoStart;
  versionNo: number;
}

export const useSaveAuto = (
  onSuccess: (saved: ReplenishmentAutoResult) => void,
): MasterWriteResult<AutoSave> => {
  const { client } = useApiClient();
  return useMasterWrite<AutoSave, ReplenishmentAutoResult>({
    request: ({ warehouseId, enabled, start, versionNo }, headers) =>
      client.PUT('/logistics/replenishment-settings/warehouses/{warehouseId}/auto', {
        params: {
          path: { warehouseId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body:
          enabled && start !== undefined ? { enabled, start, versionNo } : { enabled, versionNo },
      }),
    etagPath: null,
    invalidateKeys: [replenishmentKeys.all],
    knownFields: [],
    onSuccess,
  });
};

export const useReceiveArrival = (
  goodsIssueId: number,
  onSuccess: (saved: ShopfloorReceiptDetail) => void,
): MasterWriteResult<ReplenishmentArrivalReceive> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: (body, headers) =>
      client.POST('/logistics/replenishment-requests/arrivals/{goodsIssueId}:receive', {
        params: {
          path: { goodsIssueId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: [replenishmentKeys.all],
    knownFields: [],
    onSuccess,
  });
};
