import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { AutoWorkOrderStateCode, ProductionOrderFact, UnconfirmPlansBlock } from './types';

type ProductionOrder = components['schemas']['ProductionOrder'] & {
  canUnconfirmPlans?: boolean;
  unconfirmPlansBlock?: unknown;
  plannedStartDate?: string;
  confirmedPlanQty?: number;
  draftPlanQty?: number;
  remainingQty?: number;
  producedQty?: number;
  openWorkOrderQty?: number;
  writtenOffQty?: number;
};

const readErpWarehouse = (order: object): Pick<ProductionOrderFact, 'erpStorageWarehouse'> => {
  const value = 'erpStorageWarehouse' in order ? order.erpStorageWarehouse : undefined;
  if (
    value &&
    typeof value === 'object' &&
    'id' in value &&
    typeof value.id === 'number' &&
    'code' in value &&
    typeof value.code === 'string' &&
    'name' in value &&
    typeof value.name === 'string'
  )
    return { erpStorageWarehouse: { id: value.id, code: value.code, name: value.name } };
  return {};
};

const AUTO_WORK_ORDER_STATES: readonly AutoWorkOrderStateCode[] = ['RUNNING', 'FAILED'];

const readAutoWorkOrder = (
  order: object,
): Pick<ProductionOrderFact, 'autoWorkOrderStateCode' | 'autoWorkOrderErrorText'> => {
  const code = 'autoWorkOrderStateCode' in order ? order.autoWorkOrderStateCode : undefined;
  const state = AUTO_WORK_ORDER_STATES.find((known) => known === code);
  if (state === undefined) return {};
  const errorText = 'autoWorkOrderErrorText' in order ? order.autoWorkOrderErrorText : undefined;
  return state === 'FAILED' && typeof errorText === 'string' && errorText.trim() !== ''
    ? { autoWorkOrderStateCode: state, autoWorkOrderErrorText: errorText }
    : { autoWorkOrderStateCode: state };
};

const readUnconfirmPlansBlock = (value: unknown): { unconfirmPlansBlock?: UnconfirmPlansBlock } =>
  value !== null &&
  typeof value === 'object' &&
  'code' in value &&
  typeof value.code === 'string' &&
  'message' in value &&
  typeof value.message === 'string' &&
  value.message.trim() !== ''
    ? { unconfirmPlansBlock: { code: value.code, message: value.message } }
    : {};

const SUPPLY_FIELDS = ['producedQty', 'openWorkOrderQty', 'writtenOffQty'] as const;

const readSupply = (
  order: ProductionOrder,
): Pick<ProductionOrderFact, (typeof SUPPLY_FIELDS)[number]> =>
  Object.fromEntries(
    SUPPLY_FIELDS.flatMap((field) =>
      typeof order[field] === 'number' && Number.isFinite(order[field])
        ? [[field, order[field]]]
        : [],
    ),
  );

export const productionOrderKeys = {
  all: ['production-orders'] as const,
  detail: (productionOrderId: number | null) =>
    ['production-orders', 'detail', productionOrderId] as const,
};

export const toProductionOrderFact = (order: ProductionOrder): ProductionOrderFact => ({
  productionOrderId: order.productionOrderId,
  ...(typeof order.canUnconfirmPlans === 'boolean'
    ? { canUnconfirmPlans: order.canUnconfirmPlans }
    : {}),
  ...readUnconfirmPlansBlock(order.unconfirmPlansBlock),
  productionOrderNo: order.productionOrderNo,
  erpOrderNo: order.erpOrderNo ?? null,
  ...('isMesInternal' in order && order.isMesInternal === true ? { isMesInternal: true } : {}),
  parentProductionOrderId: order.parentProductionOrderId ?? null,
  bomLevel: Math.max(0, Math.trunc(order.bomLevel ?? 0)),
  businessUnitId: order.businessUnitId ?? null,
  plantId: order.plantId ?? null,
  itemId: order.itemId,
  orderQty: order.orderQty,
  ...(order.versionNo === undefined ? {} : { versionNo: order.versionNo }),
  ...(typeof order.confirmedPlanQty === 'number' && Number.isFinite(order.confirmedPlanQty)
    ? { confirmedPlanQty: order.confirmedPlanQty }
    : {}),
  ...(typeof order.draftPlanQty === 'number' && Number.isFinite(order.draftPlanQty)
    ? { draftPlanQty: order.draftPlanQty }
    : {}),
  ...(typeof order.remainingQty === 'number' && Number.isFinite(order.remainingQty)
    ? { remainingQty: order.remainingQty }
    : {}),
  ...readSupply(order),
  uomId: order.uomId,
  dueDate: order.dueDate ?? null,
  plannedStartDate: order.plannedStartDate ?? null,
  ...('erpStorageLocationCode' in order && typeof order.erpStorageLocationCode === 'string'
    ? { erpStorageLocationCode: order.erpStorageLocationCode }
    : {}),
  ...readErpWarehouse(order),
  statusCode: order.statusCode,
  remarks: order.remarks ?? null,
  expandedWorkOrderCount: order.expandedWorkOrderCount ?? null,
  plannedWorkOrderCount: order.plannedWorkOrderCount ?? null,
  autoPlan: order.autoPlan ?? null,
  worklistState: order.worklistState ?? null,
  worklistReasons: order.worklistReasons ?? [],
  releasePendingWorkOrderCount: order.releasePendingWorkOrderCount ?? null,
  liveWorkOrderCount: order.liveWorkOrderCount ?? null,
  ...readAutoWorkOrder(order),
});

export const useProductionOrderDetail = (
  productionOrderId: number | null,
): UseQueryResult<ProductionOrderFact> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: productionOrderKeys.detail(productionOrderId),
    enabled: productionOrderId !== null,
    queryFn: ({ signal }) => {
      if (productionOrderId === null) {
        throw new Error('생산 P/O를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/planning/production-orders/{productionOrderId}', {
          params: { path: { productionOrderId } },
          signal,
        }),
      ).then(toProductionOrderFact);
    },
  });
};
