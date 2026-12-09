import type { components } from '@omf-mes/api-client';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import { chunkTargets } from '../production-result/flow-state';
import { buildEventRows, type EventRow } from './history-rows';
import { periodRange, type Period } from './period';

export type WorkOrder = components['schemas']['WorkOrder'];
export type Lot = components['schemas']['Lot'];
export type ProductionResult = components['schemas']['ProductionResult'];
export type MaterialConsumption = components['schemas']['MaterialConsumption'];
export type DocumentIssueSummary = components['schemas']['DocumentIssueSummary'];
export type ToolUsage = components['schemas']['ToolUsage'];
export type CloseAdjustment = components['schemas']['WorkOrderCloseAdjustment'];

const ALL_KEY = ['pop-work-history'] as const;

export const workHistoryKeys = {
  all: ALL_KEY,
  list: (period: Period, q: string, page: number, size: number) =>
    [...ALL_KEY, 'list', period.from, period.to, q, page, size] as const,
  lots: (workOrderId: number) => [...ALL_KEY, 'lots', workOrderId] as const,
  results: (workOrderId: number) => [...ALL_KEY, 'results', workOrderId] as const,
  inputs: (workOrderId: number) => [...ALL_KEY, 'inputs', workOrderId] as const,
  events: (workOrderId: number) => [...ALL_KEY, 'events', workOrderId] as const,
  tools: (workOrderId: number) => [...ALL_KEY, 'tools', workOrderId] as const,
  returns: (workOrderId: number) => [...ALL_KEY, 'returns', workOrderId] as const,
  issueSummary: (lotIds: readonly number[]) => [...ALL_KEY, 'issue-summary', ...lotIds] as const,
};

export interface WorkOrderPage {
  items: WorkOrder[];
  total: number;
}

/**
 * 「작업 이력」 목록 — 기간 안에 마감된 작업지시와 지금 진행 중인 작업지시. 범위는 작업지시 목록과 같다
 * (이 단말에 연결된 공정, 설비는 전체 — 사용자 결정 2026-12-09).
 */
export const useHistoryWorkOrders = (
  period: Period,
  q: string,
  page: number,
  size: number,
): UseQueryResult<WorkOrderPage> => {
  const { client } = useApiClient();
  const range = periodRange(period);

  return useQuery({
    queryKey: workHistoryKeys.list(period, q, page, size),
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/production/work-orders', {
          params: {
            query: {
              workHistory: true,
              closedFrom: range.from,
              closedTo: range.to,
              ...(q === '' ? {} : { q }),
              withProgress: true,
              page,
              size,
            },
          },
        }),
      );

      return { items: data.items, total: data.page.total };
    },
  });
};

export interface AllRows<Item> {
  items: Item[];
  /** 다 받지 못했다 — 합계를 이 목록으로 세면 틀린다. */
  truncated: boolean;
}

/** 작업지시의 LOT 전부(제품 분리 자식 포함 — 줄을 고르는 것은 화면이다). */
export const useHistoryLots = (workOrderId: number | null): UseQueryResult<AllRows<Lot>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workHistoryKeys.lots(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: async () => {
      if (workOrderId === null) throw new Error('작업지시가 없으면 조회하지 않습니다.');

      const all = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/trace/lots', {
            params: { query: { workOrderId, workHistory: true, page, size } },
          }),
        ),
      );

      return { items: all.items, truncated: all.truncated };
    },
  });
};

/** 작업지시의 실적 전부 — 정정된 옛 실적까지. 「실적」 탭과 LOT 별 수량이 같이 쓴다. */
export const useHistoryResults = (
  workOrderId: number | null,
): UseQueryResult<AllRows<ProductionResult>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workHistoryKeys.results(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: async () => {
      if (workOrderId === null) throw new Error('작업지시가 없으면 조회하지 않습니다.');

      const all = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/production/production-results', {
            params: { query: { workOrderId, latestOnly: false, page, size } },
          }),
        ),
      );

      return { items: all.items, truncated: all.truncated };
    },
  });
};

export const useHistoryInputs = (
  workOrderId: number | null,
  enabled: boolean,
): UseQueryResult<AllRows<MaterialConsumption>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workHistoryKeys.inputs(workOrderId ?? 0),
    enabled: enabled && workOrderId !== null,
    queryFn: async () => {
      if (workOrderId === null) throw new Error('작업지시가 없으면 조회하지 않습니다.');

      const all = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/production/material-consumptions', {
            params: { query: { workOrderId, workHistory: true, page, size } },
          }),
        ),
      );

      return { items: all.items, truncated: all.truncated };
    },
  });
};

/** 「툴 사용」 탭 — 이 작업지시에 입력한 툴 사용실적 전부(P-05-01 에서 입력한 것). */
export const useHistoryToolUsages = (
  workOrderId: number | null,
  enabled: boolean,
): UseQueryResult<AllRows<ToolUsage>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workHistoryKeys.tools(workOrderId ?? 0),
    enabled: enabled && workOrderId !== null,
    queryFn: async () => {
      if (workOrderId === null) throw new Error('작업지시가 없으면 조회하지 않습니다.');

      const all = await fetchAllPages(async (page, size) => {
        const data = await runRequest(() =>
          client.GET('/maintenance/tool-usages', {
            params: { query: { workOrderId, workHistory: true, page, size } },
          }),
        );

        return {
          items: data.items,
          page: data.page ?? { page, size, total: data.totalCount ?? data.items.length },
        };
      });

      return { items: all.items, truncated: all.truncated };
    },
  });
};

/**
 * 「반납」 탭 — 이 작업지시에서 반납 처리한 자재(P-02-16). 같은 조회가 관리웹 최종 마감의 폐기 · 채움 · 투입 확인도
 * 함께 주므로 현장 반납만 남긴다. 취소한 줄도 남긴다(흐리게 보인다).
 */
export const useHistoryReturns = (
  workOrderId: number | null,
  enabled: boolean,
): UseQueryResult<CloseAdjustment[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workHistoryKeys.returns(workOrderId ?? 0),
    enabled: enabled && workOrderId !== null,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/close-adjustments', {
          params: {
            path: { workOrderId: workOrderId ?? 0 },
            query: { workHistory: true, kind: 'FIELD_RETURN' },
          },
        }),
      );

      return data.items.filter((row) => row.kind === 'FIELD_RETURN');
    },
  });
};

/**
 * 「작업 기록」 — 작업지시의 시작 · 중단 · 재개 · 종료 · 마감을 시각 차례로 한 번에 받는다.
 * 마감 줄의 내용(양품 · 불량 수량)은 화면이 붙인다.
 */
export const useHistoryEvents = (
  workOrderId: number | null,
  closedNote: string | null,
  enabled: boolean,
): UseQueryResult<EventRow[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workHistoryKeys.events(workOrderId ?? 0),
    enabled: enabled && workOrderId !== null,
    queryFn: async () => {
      if (workOrderId === null) throw new Error('작업지시가 없으면 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/work-log', {
          params: { path: { workOrderId } },
        }),
      );

      return data;
    },
    select: (entries) => buildEventRows(entries, closedNote),
  });
};

/** LOT 마다 생산 LOT 라벨을 몇 번, 언제 마지막으로 찍었는지. */
export const useLotIssueSummary = (
  lotIds: readonly number[],
): UseQueryResult<Map<number, DocumentIssueSummary>> => {
  const { client } = useApiClient();
  const sorted = [...lotIds].sort((a, b) => a - b);

  return useQuery({
    queryKey: workHistoryKeys.issueSummary(sorted),
    enabled: sorted.length > 0,
    queryFn: async () => {
      const responses = await Promise.all(
        chunkTargets(sorted).map((targetIds) =>
          runRequest(() =>
            client.GET('/app/document-issues/summary', {
              params: {
                query: {
                  targetTypeCode: 'LOT',
                  targetIds,
                  documentTypeCode: 'PRODUCTION_LOT_LABEL',
                },
              },
            }),
          ),
        ),
      );

      return new Map(
        responses.flatMap((response) => response.items).map((item) => [item.targetId, item]),
      );
    },
  });
};
