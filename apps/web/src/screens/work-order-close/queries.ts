import type { components } from '@omf-mes/api-client';
import { skipToken, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { type Session, sessionKeys } from '../../patterns/session';
import { toWorkOrderFact, type WorkOrderFact } from '../work-order/queries';
import { toProductionResultRow, type ProductionResultRow } from './result-correction-model';

type WorkSession = components['schemas']['WorkSession'];

type WorkOrder = components['schemas']['WorkOrder'];
type WorkOrderProgress = components['schemas']['WorkOrderProgress'];
type PreIssuedLotSummary = components['schemas']['PreIssuedLotSummary'];
type PageMeta = components['schemas']['PageMeta'];

/** 계약 `size` 기본 50 — 종전에는 싣지 않아 이 값이었다. */
export const WORK_ORDER_CLOSE_PAGE_SIZE = 50;
type OutboundItemSetting = components['schemas']['OutboundItemSetting'];
type CodeValue = components['schemas']['CodeValue'];
type ProductionOrder = components['schemas']['ProductionOrder'];
type ProductionResult = components['schemas']['ProductionResult'];
type Worker = components['schemas']['Worker'];
export type WorkOrderCloseDailyResults = components['schemas']['WorkOrderDailyResults'];

const LOOKUP_PAGE_SIZE = 200;

export interface WorkOrderCloseFact extends WorkOrderFact {
  completedAt: string | null;
  completionVarianceReasonCode: string | null;
  closedAt: string | null;
  closeDispositionCode: 'CARRY_OVER' | 'WRITE_OFF' | null;
  /** POP 마감일 때만 있다 */
  closedWorkerNo: string | null;
  closedWorkerName: string | null;
  /** 관리웹 마감일 때만 있다 */
  closedByUserName: string | null;
  closeJudgmentCode: 'UNDER' | 'NORMAL' | 'OVER' | null;
  voidedLotCount: number | null;
  /*
   * 최종 마감(피처 017 · 계약 §5). 응답에 칸이 있을 때만 싣는다 — 칸이 없는 옛 서버의 응답을 「최종 마감 전」으로
   * 단정하지 않는다.
   */
  finalizedAt?: string | null;
  finalizedByName?: string | null;
  finalizeMethodCode?: WorkOrderFinalizeMethodCode | null;
  materialInputManaged?: boolean;
  /** 최종 마감 때 소모를 대조하는 W/O 인가(피처 020 FR-017a). 칸이 있을 때만 싣는다. */
  consumptionReconcile?: boolean;
  /**
   * 「소모 불일치」 보기 칩의 까닭(피처 020 시안 ① · 018 FR-005 반제품 투입 부족). 없으면 「최종 마감 전」 칩.
   */
  consumptionBlockCode?: ConsumptionBlockCode | null;
}

export type WorkOrderFinalizeMethodCode = 'MANUAL' | 'AUTO' | 'TRACKING' | 'LEGACY';
/** 최종 마감 대기 W/O 가 막힌 첫 까닭(계약 `WorkOrder.consumptionBlockCode` — 자재 불일치 → 투입 확인 → 반제품 투입 부족). */
export type ConsumptionBlockCode =
  'CONSUMPTION_MISMATCH' | 'INPUT_UNCONFIRMED' | 'WIP_INPUT_SHORTAGE';
export type WorkOrderFinalClosePreview = components['schemas']['WorkOrderFinalClosePreview'];
export type WorkOrderFinalClosePreviewMaterial =
  components['schemas']['WorkOrderFinalClosePreviewMaterial'];
/** W/O · 자재 LOT 한 줄(피처 020 data-model) — 미리보기 `lots[]` 와 `issued-lots` 가 같은 모양이다. */
export type IssuedLotRow = components['schemas']['IssuedLotRow'];
/** 소모 조정 기록(피처 020 계약 §3). */
export type WorkOrderCloseAdjustment = components['schemas']['WorkOrderCloseAdjustment'];
export type WorkOrderCloseAdjustmentKind = WorkOrderCloseAdjustment['kind'];
export type WorkOrderCloseAdjustmentCreate =
  components['schemas']['WorkOrderCloseAdjustmentCreate'];

export interface WorkOrderCloseDetailFact extends WorkOrderCloseFact {
  progress: WorkOrderProgress | null;
  preIssuedLots: PreIssuedLotSummary | null;
}

export interface WorkOrderCloseFilters {
  statusCode: string | null;
  completionJudgmentCode: string | null;
  productionOrderId: number | null;
  plannedStartFrom: string | null;
  plannedStartTo: string | null;
  page: number;
  /** 한 쪽 건수 — 없거나 서버 기본(50)이면 싣지 않는다(종전 요청 그대로 · #360). */
  size?: number;
  /** 「최종 마감 전」 보기(피처 017)만 `false` 를 싣는다. 없으면 보내지 않는다. */
  finalized?: boolean;
  /** 「최종 마감 대기 · 소모 불일치」 보기(피처 020)만 `true` 를 싣는다. */
  consumptionMismatch?: boolean;
}

/** 목록 줄도 진척을 싣는다 — 미달 건을 열어 보지 않고 찾게 한다. */
export interface WorkOrderCloseCandidateFact extends WorkOrderCloseFact {
  progress: WorkOrderProgress | null;
}

export interface WorkOrderCloseCandidatesResponse {
  items: WorkOrderCloseCandidateFact[];
  page: PageMeta;
}

/** 마감을 막는 열린 세션 한 건 — 어느 단말에서 끝낼지 알리는 데 쓴다. */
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

export interface WorkOrderCloseOutboundItemSetting {
  outboundItemCode: OutboundItemSetting['outboundItemCode'];
  outboundItemName: string;
  enabled: boolean;
  locked: boolean;
  lockReason: string | null;
  sendTimingNote: string | null;
}

export interface WorkOrderCloseCodeValue {
  code: string;
  codeName: string;
  /** 다국어 표시명. 표시명은 고른 언어의 이 칸이 먼저고 `codeName`이 fallback이다(G-33). */
  nameKo?: string | null;
  nameVi?: string | null;
  displayOrder: number;
  isActive: boolean;
}

export interface WorkOrderCloseProductionOrder {
  productionOrderId: number;
  productionOrderNo: string;
}

export interface WorkOrderCloseLookupList<T> {
  items: T[];
  truncated: boolean;
}

export interface WorkOrderCloseWorker {
  workerId: number;
  workerName: string;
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
      /* 「최종 마감 전」 보기만 키를 늘린다 — 다른 보기의 키는 그대로(피처 017). */
      ...(filters.finalized === undefined ? [] : [filters.finalized]),
      /* 「소모 불일치」 보기만 키를 늘린다(피처 020). */
      ...(filters.consumptionMismatch === undefined ? [] : ['consumption-mismatch']),
    ] as const,
  detail: (workOrderId: number | null) => ['work-order-close', 'detail', workOrderId] as const,
  /** 반제품 후보(피처 018) — 정렬 · 생산일마다. */
  wipCandidates: (workOrderId: number, sort: string, producedOn: string | null) =>
    ['work-order-close', 'wip-candidates', workOrderId, sort, producedOn] as const,
  openSession: (workOrderId: number | null) =>
    ['work-order-close', 'open-session', workOrderId] as const,
  openLots: (workOrderId: number | null) => ['work-order-close', 'open-lots', workOrderId] as const,
  outboundItemSettings: () => ['work-order-close', 'outbound-item-settings'] as const,
  productionOrders: () => ['work-order-close', 'lookups', 'production-orders'] as const,
  codeValues: (codeGroupCode: string) =>
    ['work-order-close', 'lookups', 'code-values', codeGroupCode] as const,
  results: (workOrderId: number | null) =>
    ['work-order-close', 'production-results', workOrderId] as const,
  /** 생산실적 키 아래에 둔다 — 정정 저장이 `results`를 무효화하면 일자별 표도 다시 읽는다. */
  dailyResults: (workOrderId: number | null) =>
    ['work-order-close', 'production-results', workOrderId, 'daily'] as const,
  workers: () => ['work-order-close', 'lookups', 'workers'] as const,
  /** 최종 마감 미리보기(피처 017 · 계약 §2). 상세 키 아래라 최종 마감 뒤 무효화가 함께 닿는다. */
  finalClosePreview: (workOrderId: number | null) =>
    ['work-order-close', 'final-close-preview', workOrderId] as const,
  /** 소모 조정 기록(피처 020 계약 §3) — 등록·취소가 `all` 을 무효화해 미리보기와 함께 다시 읽는다. */
  closeAdjustments: (workOrderId: number | null) =>
    ['work-order-close', 'close-adjustments', workOrderId] as const,
  /** 채움 LOT 번호 확인(정확 일치). */
  lotByNo: (lotNo: string) => ['work-order-close', 'lot-by-no', lotNo] as const,
  /** 채움 LOT 의 잔액 행(줄일 곳). */
  lotBalances: (lotId: number | null) => ['work-order-close', 'lot-balances', lotId] as const,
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
});

/**
 * 최종 마감됐는가 — 서버는 값 없는 키를 생략한다(저장소 관례). `finalizedAt` 이 없거나 `null` 이면 최종 마감 전이다.
 */
export const isWorkOrderFinalized = (fact: WorkOrderCloseFact): boolean =>
  fact.finalizedAt !== undefined && fact.finalizedAt !== null;

export const toWorkOrderCloseDetailFact = (workOrder: WorkOrder): WorkOrderCloseDetailFact => ({
  ...toWorkOrderCloseFact(workOrder),
  progress: workOrder.progress === undefined ? null : { ...workOrder.progress },
  preIssuedLots: workOrder.preIssuedLots === undefined ? null : { ...workOrder.preIssuedLots },
});

export const useWorkOrderCloseCandidates = (
  filters: WorkOrderCloseFilters,
): UseQueryResult<WorkOrderCloseCandidatesResponse> => {
  const { client } = useApiClient();
  const statusCode = filters.statusCode;

  return useQuery({
    queryKey: workOrderCloseKeys.candidates(filters),
    enabled: statusCode !== null,
    queryFn: async () => {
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
              ...(filters.size === undefined || filters.size === WORK_ORDER_CLOSE_PAGE_SIZE
                ? {}
                : { size: filters.size }),
            },
          },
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
    queryFn: async () => {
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
          }),
        ),
      );
    },
  });
};

export const useWorkOrderCloseOpenSession = (
  workOrderId: number | null,
): UseQueryResult<WorkOrderCloseOpenSessionState> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.openSession(workOrderId),
    enabled: workOrderId !== null,
    queryFn: async () => {
      if (workOrderId === null) {
        throw new Error('A work order is required to load its open session state.');
      }

      const data = await runRequest(() =>
        client.GET('/production/work-sessions', {
          params: { query: { open: true, workOrderId, page: 1, size: OPEN_SESSION_PAGE_SIZE } },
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
    },
  });
};

/** 진행 중(실적이 붙었고 아직 완료되지 않은) LOT. 쪽을 넘긴 나머지는 건수로만 안다. */
export interface WorkOrderCloseOpenLots {
  lotNos: string[];
  /** 받은 쪽 밖에 더 있을 수 있는 미완료 LOT 수. 진행 중인지는 모른다 */
  uncheckedCount: number;
}

const OPEN_LOT_PAGE_SIZE = 100;

/*
 * 마감은 진행 중 LOT 을 막지 않는다(서버도 보지 않는다) — 그 LOT 이 그대로 남는다는 사실을
 * 확인 창에서 알리려고 읽는다. 실적 없는 대기 슬롯은 마감 때 폐번되므로 여기서 뺀다.
 */
export const useWorkOrderCloseOpenLots = (
  workOrderId: number | null,
): UseQueryResult<WorkOrderCloseOpenLots> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.openLots(workOrderId),
    enabled: workOrderId !== null,
    queryFn: async () => {
      if (workOrderId === null) {
        throw new Error('A work order is required to load its open LOTs.');
      }

      const data = await runRequest(() =>
        client.GET('/trace/lots', {
          params: {
            query: { workOrderId, completed: false, page: 1, size: OPEN_LOT_PAGE_SIZE },
          },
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

export const useWorkOrderCloseOutboundItemSettings = (): UseQueryResult<
  WorkOrderCloseOutboundItemSetting[]
> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.outboundItemSettings(),
    queryFn: async () => {
      const data = await runRequest(() => client.GET('/integration/outbound-item-settings'));

      return data.items.map((item) => ({
        outboundItemCode: item.outboundItemCode,
        outboundItemName: item.outboundItemName,
        enabled: item.enabled,
        locked: item.locked,
        lockReason: item.lockReason ?? null,
        sendTimingNote: item.sendTimingNote ?? null,
      }));
    },
  });
};

const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export const useWorkOrderCloseProductionOrders = (): UseQueryResult<
  WorkOrderCloseLookupList<WorkOrderCloseProductionOrder>
> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.productionOrders(),
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/planning/production-orders', {
          params: { query: { page: 1, size: LOOKUP_PAGE_SIZE } },
        }),
      );

      return {
        items: data.items.map((order: ProductionOrder) => ({
          productionOrderId: order.productionOrderId,
          productionOrderNo: order.productionOrderNo,
        })),
        truncated: isTruncated(data.page, data.items.length),
      };
    },
  });
};

export const useWorkOrderCloseCodeValues = (
  codeGroupCode: string,
): UseQueryResult<WorkOrderCloseLookupList<WorkOrderCloseCodeValue>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.codeValues(codeGroupCode),
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode, page: 1, size: LOOKUP_PAGE_SIZE } },
        }),
      );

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

export const useWorkOrderCloseProductionResults = (
  workOrderId: number | null,
): UseQueryResult<WorkOrderCloseLookupList<ProductionResultRow>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.results(workOrderId),
    enabled: workOrderId !== null,
    queryFn: async () => {
      if (workOrderId === null) throw new Error('A work order is required to load results.');

      const data = await runRequest(() =>
        client.GET('/production/production-results', {
          params: { query: { workOrderId, page: 1, size: LOOKUP_PAGE_SIZE } },
        }),
      );

      return {
        items: data.items.map((result: ProductionResult) => toProductionResultRow(result)),
        truncated: isTruncated(data.page, data.items.length),
      };
    },
  });
};

/** 일자별 실적. 정정 반영과 교대 기준 작업일은 서버가 정한다 — 화면은 다시 더하지 않는다. */
export const useWorkOrderCloseDailyResults = (
  workOrderId: number | null,
): UseQueryResult<WorkOrderCloseDailyResults> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.dailyResults(workOrderId),
    enabled: workOrderId !== null,
    queryFn: async () => {
      if (workOrderId === null) throw new Error('A work order is required to load daily results.');

      return runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/daily-results', {
          params: { path: { workOrderId } },
        }),
      );
    },
  });
};

export const useWorkOrderCloseWorkers = (): UseQueryResult<
  WorkOrderCloseLookupList<WorkOrderCloseWorker>
> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.workers(),
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/workers', {
          params: { query: { includeInactive: true, page: 1, size: LOOKUP_PAGE_SIZE } },
        }),
      );

      return {
        items: data.items.map((worker: Worker) => ({
          workerId: worker.workerId,
          workerName: worker.workerName,
        })),
        truncated: isTruncated(data.page, data.items.length),
      };
    },
  });
};

/** 최종 마감 미리보기(피처 017 · 계약 §2, 권한 `W-02-05`). */
export type WorkOrderWipReconcile = components['schemas']['WipReconcile'];
export type WipCandidate = components['schemas']['WipCandidate'];
export type WipCandidateListResponse = components['schemas']['WipCandidateListResponse'];
export type WipInputConfirmCreate = components['schemas']['WipInputConfirmCreate'];
export type WipCandidateSort = 'desc' | 'asc';

/**
 * 반제품 후보(피처 018 계약 §2) — POP 「반제품 목록에서 고르기」와 같은 조회. 같은 품목 · 바로 앞 공정 · 정상 · 남은 수량 >
 * 0 을 서버가 거르고 센다. 생산일을 비우면 전체. [반제품 투입 확인] 창이 열려 있을 때만 읽는다.
 */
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
    queryFn: () =>
      runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/wip-candidates', {
          params: {
            path: { workOrderId },
            query: { sort, ...(producedOn === null ? {} : { producedOn }) },
          },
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
    queryFn: async () => {
      if (workOrderId === null) throw new Error('A work order is required to load its preview.');

      return runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/final-close-preview', {
          params: { path: { workOrderId } },
        }),
      );
    },
  });
};

/** 최종 마감 권한(피처 017 D-8). 관리웹 계정만 받는다 — 단말 토큰은 서버가 403. */
export const WORK_ORDER_FINALIZE_PERMISSION = 'W-02-05-FINAL';

/**
 * 세션 권한에 `W-02-05-FINAL` 이 있는가. 세션 칸을 읽기만 한다(`skipToken`). 권한 목록을 아직 모르면 세운다 — 막는 것은
 * 서버다(창고 위치 화면 `useCanWriteLocations` 와 같은 관용구).
 */
export const useCanFinalizeWorkOrder = (): boolean => {
  const session = useQuery<Session | null>({ queryKey: sessionKeys.current, queryFn: skipToken });
  const permissions = session.data?.permissions;
  return permissions === undefined || permissions.includes(WORK_ORDER_FINALIZE_PERMISSION);
};

/** 소모 조정 기록 목록(피처 020 계약 §3, 권한 `W-02-05`) — 취소한 기록도 온다. */
export const useWorkOrderCloseAdjustments = (
  workOrderId: number | null,
): UseQueryResult<WorkOrderCloseAdjustment[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.closeAdjustments(workOrderId),
    enabled: workOrderId !== null,
    queryFn: async () => {
      if (workOrderId === null) throw new Error('A work order is required to load adjustments.');

      const data = await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/close-adjustments', {
          params: { path: { workOrderId } },
        }),
      );
      return data.items;
    },
  });
};

/** 채움 LOT — 번호 정확 일치로 찾은 LOT 하나(없으면 `null`). */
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
    queryFn: async () => {
      if (lotNo === null || lotNo === '') throw new Error('A LOT number is required.');
      const data = await runRequest(() =>
        client.GET('/trace/lots', { params: { query: { lotNo, page: 1, size: 2 } } }),
      );
      const lot = data.items.find((item) => item.lotNo === lotNo);
      return lot === undefined ? null : { lotId: lot.lotId, lotNo: lot.lotNo, itemId: lot.itemId };
    },
  });
};

/** 줄일 곳 한 줄 — 잔액 행과 쓸 수 있는 양(재고 − 예약 − 피킹 − 차단). */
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
    queryFn: async () => {
      if (lotId === null) throw new Error('A LOT is required to load balances.');
      const data = await runRequest(() =>
        client.GET('/inventory/balances', {
          params: { query: { lotId, groupBy: 'LOCATION', size: BALANCE_PAGE_SIZE } },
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

/** 창고 이름(줄일 곳 표시) — 못 읽어도 채움은 막지 않는다. */
export const useWorkOrderCloseWarehouses = (
  enabled: boolean,
): UseQueryResult<Map<number, string>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workOrderCloseKeys.warehouses(),
    enabled,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', {
          params: { query: { includeInactive: true, page: 1, size: LOOKUP_PAGE_SIZE } },
        }),
      );
      return new Map(
        data.items.map((warehouse) => [warehouse.warehouseId, warehouse.warehouseName]),
      );
    },
  });
};
