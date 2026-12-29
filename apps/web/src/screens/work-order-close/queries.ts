import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import { runRequest } from '../../patterns/request';
import { PAGED_SELECT_SIZE, type PagedSource } from '../../patterns/select';
import { type Session, sessionKeys } from '../../patterns/session';
import { fetchWarehouseList } from '../../patterns/warehouse-list';
import { toWorkOrderFact, type WorkOrderFact } from '../work-order/queries';

type WorkSession = components['schemas']['WorkSession'];

type WorkOrder = components['schemas']['WorkOrder'];
type WorkOrderProgress = components['schemas']['WorkOrderProgress'];
type PreIssuedLotSummary = components['schemas']['PreIssuedLotSummary'];
type PageMeta = components['schemas']['PageMeta'];

export const WORK_ORDER_CLOSE_PAGE_SIZE = 100;
type CodeValue = components['schemas']['CodeValue'];
type ProductionOrder = components['schemas']['ProductionOrder'];
export type WorkOrderCloseDailyResults = components['schemas']['WorkOrderDailyResults'];

const LOOKUP_PAGE_SIZE = 200;

export interface WorkOrderCloseFact extends WorkOrderFact {
  completedAt: string | null;
  completionVarianceReasonCode: string | null;
  closedAt: string | null;
  closeDispositionCode: 'CARRY_OVER' | 'WRITE_OFF' | null;
  closedWorkerNo: string | null;
  closedWorkerName: string | null;
  closedByUserName: string | null;
  closeJudgmentCode: 'UNDER' | 'NORMAL' | 'OVER' | null;
  voidedLotCount: number | null;
  finalizedAt?: string | null;
  finalizedByName?: string | null;
  finalizeMethodCode?: WorkOrderFinalizeMethodCode | null;
  materialInputManaged?: boolean;
  consumptionReconcile?: boolean;
  consumptionBlockCode?: ConsumptionBlockCode | null;
  autoFinalize?: WorkOrderAutoFinalize;
}

export type WorkOrderFinalizeMethodCode = 'MANUAL' | 'AUTO' | 'TRACKING' | 'LEGACY';
export type ConsumptionBlockCode =
  | 'ISSUE_CANCEL_PENDING'
  | 'CONSUMPTION_MISMATCH'
  | 'INPUT_UNCONFIRMED'
  | 'RETURN_NOT_RECEIVED'
  | 'WIP_INPUT_SHORTAGE';
export type WorkOrderAutoFinalize = components['schemas']['WorkOrderAutoFinalize'];
export type WorkOrderAutoFinalizeReason = components['schemas']['WorkOrderAutoFinalizeReason'];
export type WorkOrderAutoFinalizeAttempt = components['schemas']['WorkOrderAutoFinalizeAttempt'];
export type AutoFinalizeStateCode = WorkOrderAutoFinalize['stateCode'];
export type AutoFinalizeReasonCode = WorkOrderAutoFinalizeReason['reasonCode'];
export type WorkOrderFinalClosePreview = components['schemas']['WorkOrderFinalClosePreview'];
export type WorkOrderFinalClosePreviewMaterial =
  components['schemas']['WorkOrderFinalClosePreviewMaterial'];
export type IssuedLotRow = components['schemas']['IssuedLotRow'];
export type FinalCloseAdjustmentPlan = components['schemas']['FinalCloseAdjustmentPlan'];
export type WorkOrderCloseAdjustmentBatchCreate =
  components['schemas']['WorkOrderCloseAdjustmentBatchCreate'];
export type WorkOrderCloseAdjustment = components['schemas']['WorkOrderCloseAdjustment'];
export type WorkOrderCloseAdjustmentKind = WorkOrderCloseAdjustment['kind'];
export type WorkOrderCloseAdjustmentCreate =
  components['schemas']['WorkOrderCloseAdjustmentCreate'];

export interface WorkOrderCloseDetailFact extends WorkOrderCloseFact {
  progress: WorkOrderProgress | null;
  preIssuedLots: PreIssuedLotSummary | null;
  productionOrderNo: string | null;
  itemCode: string | null;
  itemName: string | null;
}

export interface WorkOrderCloseFilters {
  statusCode: string | null;
  completionJudgmentCode: string | null;
  productionOrderId: number | null;
  itemQ?: string | null;
  plannedStartFrom: string | null;
  plannedStartTo: string | null;
  page: number;
  size?: number;
  finalized?: boolean;
  consumptionMismatch?: boolean;
  autoFinalizeStateCode?: AutoFinalizeStateCode;
  autoFinalizeReasonCode?: AutoFinalizeReasonCode;
  plannedStartSort?: 'asc' | 'desc';
}

export interface WorkOrderCloseCandidateFact extends WorkOrderCloseFact {
  progress: WorkOrderProgress | null;
}

export interface WorkOrderCloseCandidatesResponse {
  items: WorkOrderCloseCandidateFact[];
  page: PageMeta;
}

export interface WorkOrderCloseOpenSessionView {
  workSessionId: number;
  terminalCode: string | null;
  workerName: string | null;
  workerNo: string | null;
  startedAt: string;
  statusCode: string;
}

export interface WorkOrderCloseOpenSessionState {
  hasOpenSession: boolean;
  sessions: WorkOrderCloseOpenSessionView[];
}

const OPEN_SESSION_PAGE_SIZE = 20;

export interface WorkOrderCloseCodeValue {
  code: string;
  codeName: string;
  nameKo?: string | null;
  nameVi?: string | null;
  displayOrder: number;
  isActive: boolean;
}

export interface WorkOrderCloseLookupList<T> {
  items: T[];
  truncated: boolean;
}

export const workOrderCloseKeys = {
  all: ['work-order-close'] as const,
  candidates: (filters: WorkOrderCloseFilters) =>
    [
      'work-order-close',
      'candidates',
      filters.statusCode,
      filters.completionJudgmentCode,
      filters.productionOrderId,
      filters.plannedStartFrom,
      filters.plannedStartTo,
      filters.page,
      filters.size ?? WORK_ORDER_CLOSE_PAGE_SIZE,
      ...(filters.itemQ === undefined || filters.itemQ === null ? [] : [`item:${filters.itemQ}`]),
      ...(filters.finalized === undefined ? [] : [filters.finalized]),
      ...(filters.consumptionMismatch === undefined ? [] : ['consumption-mismatch']),
      ...(filters.autoFinalizeStateCode === undefined
        ? []
        : [`auto-state:${filters.autoFinalizeStateCode}`]),
      ...(filters.autoFinalizeReasonCode === undefined
        ? []
        : [`auto-reason:${filters.autoFinalizeReasonCode}`]),
      ...(filters.plannedStartSort === undefined
        ? []
        : [`plannedStartAt,${filters.plannedStartSort}`]),
    ] as const,
  detail: (workOrderId: number | null) => ['work-order-close', 'detail', workOrderId] as const,
  wipCandidates: (workOrderId: number, sort: string, producedOn: string | null) =>
    ['work-order-close', 'wip-candidates', workOrderId, sort, producedOn] as const,
  openSession: (workOrderId: number | null) =>
    ['work-order-close', 'open-session', workOrderId] as const,
  openLots: (workOrderId: number | null) => ['work-order-close', 'open-lots', workOrderId] as const,
  productionOrders: () => ['work-order-close', 'lookups', 'production-orders'] as const,
  productionOrder: (productionOrderId: number | null) =>
    ['work-order-close', 'lookups', 'production-order', productionOrderId] as const,
  codeValues: (codeGroupCode: string) =>
    ['work-order-close', 'lookups', 'code-values', codeGroupCode] as const,
  dailyResults: (workOrderId: number | null) =>
    ['work-order-close', 'production-results', workOrderId, 'daily'] as const,
  finalClosePreviewAll: ['work-order-close', 'final-close-preview'] as const,
  finalClosePreview: (workOrderId: number | null) =>
    ['work-order-close', 'final-close-preview', workOrderId] as const,
  closeAdjustments: (workOrderId: number | null) =>
    ['work-order-close', 'close-adjustments', workOrderId] as const,
  issuedLots: (workOrderId: number | null) =>
    ['work-order-close', 'issued-lots', workOrderId] as const,
  lotByNo: (lotNo: string) => ['work-order-close', 'lot-by-no', lotNo] as const,
  lotBalances: (lotId: number | null) => ['work-order-close', 'lot-balances', lotId] as const,
  stockLots: (itemId: number | null) => ['work-order-close', 'stock-lots', itemId] as const,
  warehouses: () => ['work-order-close', 'lookups', 'warehouses'] as const,
};

export const workOrderCloseDetailPath = (workOrderId: number): string =>
  `/production/work-orders/${workOrderId}`;

export const toWorkOrderCloseFact = (workOrder: WorkOrder): WorkOrderCloseFact => ({
  ...toWorkOrderFact(workOrder),
  completedAt: workOrder.completedAt ?? null,
  completionVarianceReasonCode: workOrder.completionVarianceReasonCode ?? null,
  closedAt: workOrder.closedAt ?? null,
  closeDispositionCode: workOrder.closeDispositionCode ?? null,
  closedWorkerNo: workOrder.closedWorkerNo ?? null,
  closedWorkerName: workOrder.closedWorkerName ?? null,
  closedByUserName: workOrder.closedByUserName ?? null,
  closeJudgmentCode: workOrder.closeJudgmentCode ?? null,
  voidedLotCount: workOrder.voidedLotCount ?? null,
  ...(workOrder.finalizedAt === undefined ? {} : { finalizedAt: workOrder.finalizedAt }),
  ...(workOrder.finalizedByName === undefined
    ? {}
    : { finalizedByName: workOrder.finalizedByName }),
  ...(workOrder.finalizeMethodCode === undefined
    ? {}
    : { finalizeMethodCode: workOrder.finalizeMethodCode }),
  ...(workOrder.materialInputManaged === undefined
    ? {}
    : { materialInputManaged: workOrder.materialInputManaged }),
  ...(workOrder.consumptionReconcile === undefined
    ? {}
    : { consumptionReconcile: workOrder.consumptionReconcile }),
  ...(workOrder.consumptionBlockCode === undefined
    ? {}
    : { consumptionBlockCode: workOrder.consumptionBlockCode }),
  ...(workOrder.autoFinalize === undefined ? {} : { autoFinalize: workOrder.autoFinalize }),
});

export const isWorkOrderFinalized = (fact: WorkOrderCloseFact): boolean =>
  fact.finalizedAt !== undefined && fact.finalizedAt !== null;

export const toWorkOrderCloseDetailFact = (workOrder: WorkOrder): WorkOrderCloseDetailFact => ({
  ...toWorkOrderCloseFact(workOrder),
  progress: workOrder.progress === undefined ? null : { ...workOrder.progress },
  preIssuedLots: workOrder.preIssuedLots === undefined ? null : { ...workOrder.preIssuedLots },
  productionOrderNo: workOrder.productionOrderNo ?? null,
  itemCode: workOrder.itemCode ?? null,
  itemName: workOrder.itemName ?? null,
});

export const useWorkOrderCloseCandidates = (
  filters: WorkOrderCloseFilters,
): UseQueryResult<WorkOrderCloseCandidatesResponse> => {
  const { client } = useApiClient();
  const statusCode = filters.statusCode;

  return useQuery({
    queryKey: workOrderCloseKeys.candidates(filters),
    enabled: statusCode !== null,
    queryFn: async ({ signal }) => {
      if (statusCode === null) {
        throw new Error('A status code is required to load close candidates.');
      }

      const data = await runRequest(() =>
        client.GET('/production/work-orders', {
          params: {
            query: {
              statusCode,
              ...(filters.completionJudgmentCode === null
                ? {}
                : {
                    completionJudgmentCode: filters.completionJudgmentCode as
                      'UNDER' | 'NORMAL' | 'OVER',
                  }),
              ...(filters.productionOrderId === null
                ? {}
                : { productionOrderId: filters.productionOrderId }),
              ...(filters.itemQ === undefined || filters.itemQ === null
                ? {}
                : { itemQ: filters.itemQ }),
              ...(filters.plannedStartFrom === null
                ? {}
                : { plannedStartFrom: filters.plannedStartFrom }),
              ...(filters.plannedStartTo === null
                ? {}
                : { plannedStartTo: filters.plannedStartTo }),
              page: filters.page,
              ...(filters.finalized === undefined ? {} : { finalized: filters.finalized }),
              ...(filters.consumptionMismatch === undefined
                ? {}
                : { consumptionMismatch: filters.consumptionMismatch }),
              ...(filters.autoFinalizeStateCode === undefined
                ? {}
                : { autoFinalizeStateCode: filters.autoFinalizeStateCode }),
              ...(filters.autoFinalizeReasonCode === undefined
                ? {}
                : { autoFinalizeReasonCode: filters.autoFinalizeReasonCode }),
              size: filters.size ?? WORK_ORDER_CLOSE_PAGE_SIZE,
              ...(filters.plannedStartSort === undefined
                ? {}
                : { sort: `plannedStartAt,${filters.plannedStartSort}` as const }),
            },
          },
          signal,
        }),
      );

      return {
        items: data.items.map((item) => ({
          ...toWorkOrderCloseFact(item),
          progress: item.progress === undefined ? null : { ...item.progress },
        })),
        page: data.page,
      };
    },
  });
};

export const useWorkOrderCloseDetail = (
  workOrderId: number | null,
): UseQueryResult<WorkOrderCloseDetailFact> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.detail(workOrderId),
    enabled: workOrderId !== null,
    queryFn: async ({ signal }) => {
      if (workOrderId === null) {
        throw new Error('A work order is required to load close detail.');
      }

      return toWorkOrderCloseDetailFact(
        await runRequest(() =>
          client.GET('/production/work-orders/{workOrderId}', {
            params: {
              path: { workOrderId },
              query: { withProgress: true, withPreIssuedLots: true },
            },
            signal,
          }),
        ),
      );
    },
  });
};

export const fetchWorkOrderCloseOpenSession = async (
  client: ReturnType<typeof useApiClient>['client'],
  workOrderId: number,
  signal?: AbortSignal,
): Promise<WorkOrderCloseOpenSessionState> => {
  const data = await runRequest(() =>
    client.GET('/production/work-sessions', {
      params: { query: { open: true, workOrderId, page: 1, size: OPEN_SESSION_PAGE_SIZE } },
      signal,
    }),
  );
  const items = data.items as WorkSession[];

  return {
    hasOpenSession: items.length > 0,
    sessions: items.map((session) => ({
      workSessionId: session.workSessionId,
      terminalCode: session.terminalCode ?? null,
      workerName: session.workerName ?? null,
      workerNo: session.workerNo ?? null,
      startedAt: session.startedAt,
      statusCode: session.statusCode,
    })),
  };
};

export const useWorkOrderCloseOpenSession = (
  workOrderId: number | null,
): UseQueryResult<WorkOrderCloseOpenSessionState> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.openSession(workOrderId),
    enabled: workOrderId !== null,
    queryFn: async ({ signal }) => {
      if (workOrderId === null) {
        throw new Error('A work order is required to load its open session state.');
      }

      return fetchWorkOrderCloseOpenSession(client, workOrderId, signal);
    },
  });
};

export interface WorkOrderCloseOpenLots {
  lotNos: string[];
  uncheckedCount: number;
}

const OPEN_LOT_PAGE_SIZE = 100;

export const useWorkOrderCloseOpenLots = (
  workOrderId: number | null,
): UseQueryResult<WorkOrderCloseOpenLots> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.openLots(workOrderId),
    enabled: workOrderId !== null,
    queryFn: async ({ signal }) => {
      if (workOrderId === null) {
        throw new Error('A work order is required to load its open LOTs.');
      }

      const data = await runRequest(() =>
        client.GET('/trace/lots', {
          params: {
            query: { workOrderId, completed: false, page: 1, size: OPEN_LOT_PAGE_SIZE },
          },
          signal,
        }),
      );

      return {
        lotNos: data.items
          .filter((lot) => lot.lifecycleStatusCode === 'ACTIVE')
          .map((lot) => lot.lotNo),
        uncheckedCount: Math.max(0, data.page.total - data.items.length),
      };
    },
  });
};

const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export const useWorkOrderCloseProductionOrderSource = (value: string): PagedSource => {
  const { client } = useApiClient();
  const productionOrderId = /^\d+$/.test(value) ? Number(value) : null;
  const selected = useQuery({
    queryKey: workOrderCloseKeys.productionOrder(productionOrderId),
    enabled: productionOrderId !== null,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/planning/production-orders/{productionOrderId}', {
          params: { path: { productionOrderId: productionOrderId ?? 0 } },
          signal,
        }),
      );
      return { value: String(data.productionOrderId), label: data.productionOrderNo };
    },
  });

  return {
    queryKey: workOrderCloseKeys.productionOrders(),
    selectedOption: selected.data ?? null,
    fetchPage: async (q, page) => {
      const data = await runRequest(() =>
        client.GET('/planning/production-orders', {
          params: { query: { ...(q === '' ? {} : { q }), page, size: PAGED_SELECT_SIZE } },
        }),
      );
      return {
        options: data.items.map((order) => ({
          value: String(order.productionOrderId),
          label: order.productionOrderNo,
        })),
        total: data.page.total,
      };
    },
  };
};

export const useWorkOrderCloseCodeValues = (
  codeGroupCode: string,
): UseQueryResult<WorkOrderCloseLookupList<WorkOrderCloseCodeValue>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.codeValues(codeGroupCode),
    queryFn: async (context) => {
      const data = await fetchCodeValueList(context, client, { codeGroupCode });

      return {
        items: data.items.map((value: CodeValue) => ({
          code: value.code,
          codeName: value.codeName,
          nameKo: value.nameKo ?? null,
          nameVi: value.nameVi ?? null,
          displayOrder: value.displayOrder,
          isActive: value.isActive,
        })),
        truncated: isTruncated(data.page, data.items.length),
      };
    },
  });
};

export const useWorkOrderCloseDailyResults = (
  workOrderId: number | null,
): UseQueryResult<WorkOrderCloseDailyResults> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.dailyResults(workOrderId),
    enabled: workOrderId !== null,
    queryFn: async ({ signal }) => {
      if (workOrderId === null) throw new Error('A work order is required to load daily results.');

      return runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/daily-results', {
          params: { path: { workOrderId } },
          signal,
        }),
      );
    },
  });
};

export type WorkOrderWipReconcile = components['schemas']['WipReconcile'];
export type WipCandidate = components['schemas']['WipCandidate'];
export type WipCandidateListResponse = components['schemas']['WipCandidateListResponse'];
export type WipInputConfirmCreate = components['schemas']['WipInputConfirmCreate'];
export type WipCandidateSort = 'desc' | 'asc';

export const useWipCandidates = (
  workOrderId: number,
  sort: WipCandidateSort,
  producedOn: string | null,
  enabled: boolean,
): UseQueryResult<WipCandidateListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.wipCandidates(workOrderId, sort, producedOn),
    enabled,
    staleTime: 0,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/wip-candidates', {
          params: {
            path: { workOrderId },
            query: { sort, ...(producedOn === null ? {} : { producedOn }) },
          },
          signal,
        }),
      ),
  });
};

export const useWorkOrderFinalClosePreview = (
  workOrderId: number | null,
): UseQueryResult<WorkOrderFinalClosePreview> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.finalClosePreview(workOrderId),
    enabled: workOrderId !== null,
    queryFn: async ({ signal }) => {
      if (workOrderId === null) throw new Error('A work order is required to load its preview.');

      return runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/final-close-preview', {
          params: { path: { workOrderId } },
          signal,
        }),
      );
    },
  });
};

export const WORK_ORDER_FINALIZE_PERMISSION = 'W-02-05-FINAL';

export const useCanFinalizeWorkOrder = (): boolean => {
  const session = useQuery<Session | null>({ queryKey: sessionKeys.current, enabled: false });
  const permissions = session.data?.permissions;
  return permissions === undefined || permissions.includes(WORK_ORDER_FINALIZE_PERMISSION);
};

export const useWorkOrderCloseAdjustments = (
  workOrderId: number | null,
): UseQueryResult<WorkOrderCloseAdjustment[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.closeAdjustments(workOrderId),
    enabled: workOrderId !== null,
    queryFn: async ({ signal }) => {
      if (workOrderId === null) throw new Error('A work order is required to load adjustments.');

      const data = await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/close-adjustments', {
          params: { path: { workOrderId } },
          signal,
        }),
      );
      return data.items;
    },
  });
};

export const useWorkOrderCloseIssuedLots = (
  workOrderId: number | null,
): UseQueryResult<IssuedLotRow[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.issuedLots(workOrderId),
    enabled: workOrderId !== null,
    queryFn: async ({ signal }) => {
      if (workOrderId === null) throw new Error('A work order is required to load its lots.');

      const data = await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/issued-lots', {
          params: { path: { workOrderId } },
          signal,
        }),
      );
      return data.items;
    },
  });
};

export interface FillLotFact {
  lotId: number;
  lotNo: string;
  itemId: number;
}

export const useFillLotByNo = (lotNo: string | null): UseQueryResult<FillLotFact | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.lotByNo(lotNo ?? ''),
    enabled: lotNo !== null && lotNo !== '',
    queryFn: async ({ signal }) => {
      if (lotNo === null || lotNo === '') throw new Error('A LOT number is required.');
      const data = await runRequest(() =>
        client.GET('/trace/lots', { params: { query: { lotNo, page: 1, size: 2 } }, signal }),
      );
      const lot = data.items.find((item) => item.lotNo === lotNo);
      return lot === undefined ? null : { lotId: lot.lotId, lotNo: lot.lotNo, itemId: lot.itemId };
    },
  });
};

export interface FillBalanceOption {
  balanceId: number;
  warehouseId: number | null;
  availableQty: number;
}

const BALANCE_PAGE_SIZE = 50;

export const useFillLotBalances = (lotId: number | null): UseQueryResult<FillBalanceOption[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.lotBalances(lotId),
    enabled: lotId !== null,
    queryFn: async ({ signal }) => {
      if (lotId === null) throw new Error('A LOT is required to load balances.');
      const data = await runRequest(() =>
        client.GET('/inventory/balances', {
          params: { query: { lotId, groupBy: 'LOCATION', size: BALANCE_PAGE_SIZE } },
          signal,
        }),
      );
      return data.items.flatMap((balance) =>
        balance.inventoryBalanceId === undefined || balance.inventoryBalanceId === null
          ? []
          : [
              {
                balanceId: balance.inventoryBalanceId,
                warehouseId: balance.warehouseId ?? null,
                availableQty: Math.max(
                  0,
                  balance.onHandQty - balance.reservedQty - balance.pickedQty - balance.blockedQty,
                ),
              },
            ],
      );
    },
  });
};

export interface FillStockLot {
  lotId: number;
  lotNo: string;
  availableQty: number;
}

const STOCK_LOT_PAGE_SIZE = 20;

export const useFillStockLots = (itemId: number | null): UseQueryResult<FillStockLot[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.stockLots(itemId),
    enabled: itemId !== null,
    queryFn: async ({ signal }) => {
      if (itemId === null) throw new Error('An item is required to load stock LOTs.');
      const data = await runRequest(() =>
        client.GET('/inventory/balances', {
          params: {
            query: {
              itemId,
              groupBy: 'LOT',
              inventoryStatusCode: 'AVAILABLE',
              sort: 'lastTransactionAt,desc',
              size: STOCK_LOT_PAGE_SIZE,
            },
          },
          signal,
        }),
      );
      return data.items.flatMap((balance) => {
        const availableQty =
          balance.onHandQty - balance.reservedQty - balance.pickedQty - balance.blockedQty;
        return balance.lotId === undefined ||
          balance.lotId === null ||
          balance.lotNo === undefined ||
          balance.lotNo === null ||
          availableQty <= 0
          ? []
          : [{ lotId: balance.lotId, lotNo: balance.lotNo, availableQty }];
      });
    },
  });
};

export const useWorkOrderCloseWarehouses = (
  enabled: boolean,
): UseQueryResult<Map<number, string>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.warehouses(),
    enabled,
    queryFn: async (context) => {
      const data = await fetchWarehouseList(context, client, { includeInactive: true });
      return new Map(
        data.items.map((warehouse) => [warehouse.warehouseId, warehouse.warehouseName]),
      );
    },
  });
};
