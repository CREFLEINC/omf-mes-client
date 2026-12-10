import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { toProductionOrderFact } from './queries';
import type { ProductionOrderListResponse } from './types';
import type { WorklistFilter } from './worklist-model';

/**
 * 작업함 조회. 키는 `production-orders` 접두를 써서, 자동 계획과 배포가 끝나면 기존 무효화(`invalidateFlow`)로 함께 갱신된다.
 */
export type WorklistOrder = 'newest' | 'oldest';

/**
 * 목록 정렬 → 서버 정렬 값(계획 시작일). 쪽을 나누기 전에 서버가 줄 세운다.
 * 같은 날은 방향과 상관없이 납기 → id 순이고, 계획 시작일이 없는 건은 늘 맨 뒤다.
 */
const sortQuery = (order: WorklistOrder) =>
  ({ sort: order === 'newest' ? 'plannedStartDate,desc' : 'plannedStartDate,asc' }) as const;

export interface WorklistFilters {
  state: WorklistFilter;
  q: string;
  /** 계획 시작일 기간(사용자 지시 2026-12-02 「납기가 아니라 계획 시작일」). 빈 값은 걸지 않는다. */
  plannedFrom: string;
  plannedTo: string;
  item: string;
  /** 공장 번호. 빈 값은 전체(세션 데이터 범위 안 전부)다. */
  plant: string;
  /** 계획 시작일 정렬. 서버 기본 차례는 오래된순이다. */
  order: WorklistOrder;
  page: number;
  size: number;
}

export const worklistKeys = {
  /** 이 화면 조회 전체의 앞머리 — ERP 새로고침이 목록 · 건수 · 번호 찾기를 한꺼번에 다시 읽는다. */
  all: ['production-orders'] as const,
  list: (filters: WorklistFilters) => ['production-orders', 'worklist', filters] as const,
  count: (state: WorklistFilter, plant: string) =>
    ['production-orders', 'worklist-count', state, plant] as const,
  byNumber: (orderNo: string) => ['production-orders', 'by-number', orderNo] as const,
};

/** 「전체」는 거르지 않는다. 나머지는 서버 칩 판정(`worklistState`)으로 거른다. */
const stateQuery = (state: WorklistFilter) => (state === 'ALL' ? {} : { worklistState: state });

const plantQuery = (plant: string) => (plant === '' ? {} : { plantId: Number(plant) });

/** `enabled` 가 거짓이면 조회를 미룬다 — 위 줄 사업부의 공장을 정하는 동안. */
export const useWorklist = (filters: WorklistFilters, enabled = true) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: worklistKeys.list(filters),
    enabled,
    queryFn: async (): Promise<ProductionOrderListResponse> => {
      const data = await runRequest(() =>
        client.GET('/planning/production-orders', {
          params: {
            query: {
              ...stateQuery(filters.state),
              ...(filters.q === '' ? {} : { q: filters.q }),
              ...(filters.plannedFrom === '' ? {} : { plannedStartDateFrom: filters.plannedFrom }),
              ...(filters.plannedTo === '' ? {} : { plannedStartDateTo: filters.plannedTo }),
              ...(filters.item === '' ? {} : { itemId: Number(filters.item) }),
              ...plantQuery(filters.plant),
              ...sortQuery(filters.order),
              page: filters.page,
              size: filters.size,
            },
          },
        }),
      );
      return { items: data.items.map(toProductionOrderFact), page: data.page };
    },
  });
};

/** 페이지 머리 상태별 건수. 목록과 같은 검색 조건에 쪽 크기 1을 주고 서버 총계를 쓴다. */
export const useWorklistCount = (
  state: WorklistFilter,
  plant: string,
  filters?: WorklistFilters,
  enabled = true,
) => {
  const { client } = useApiClient();
  return useQuery({
    enabled,
    queryKey: [
      ...worklistKeys.count(state, plant),
      filters?.q,
      filters?.plannedFrom,
      filters?.plannedTo,
      filters?.item,
    ],
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/planning/production-orders', {
          params: {
            query: {
              ...stateQuery(state),
              ...plantQuery(plant),
              ...(filters?.q ? { q: filters.q } : {}),
              ...(filters?.plannedFrom ? { plannedStartDateFrom: filters.plannedFrom } : {}),
              ...(filters?.plannedTo ? { plannedStartDateTo: filters.plannedTo } : {}),
              ...(filters?.item ? { itemId: Number(filters.item) } : {}),
              size: 1,
            },
          },
        }),
      );
      return data.page.total;
    },
  });
};

/** 처리 화면 주소의 업무 번호로 ERP W/O 한 건을 찾는다(번호 검색 후 같은 번호 한 건). */
export const useProductionOrderByNumber = (orderNo: string) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: worklistKeys.byNumber(orderNo),
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/planning/production-orders', { params: { query: { q: orderNo, size: 20 } } }),
      );
      const found = data.items.find((item) => item.productionOrderNo === orderNo);
      return found === undefined ? null : toProductionOrderFact(found);
    },
  });
};
