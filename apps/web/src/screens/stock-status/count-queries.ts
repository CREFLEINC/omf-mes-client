import { createIdempotencyKey, type ApiError } from '@omf-mes/api-client';
import { useQueries, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { masterName } from '../../patterns/master-name';
import { runRequest, toApiError } from '../../patterns/request';
import { useStockScopeItemTypes } from '../../patterns/stock-scope';
import { fetchVarianceLines, stockAdjustKeys } from '../stock-adjust/queries';
import type { LineDrafts } from '../stocktaking/line-draft';
import { countKeys } from '../stocktaking/queries';
import { toCountView, type CountDetailView, type CountListResult } from '../stocktaking/types';
import {
  fetchAllCountLines,
  hasForeignChange,
  planLocationSave,
  type CountLine,
  type CurrentBooks,
  type CountLineFilter,
  type CountLineSet,
  type LineStarts,
  type UomScaleOf,
} from './count-lines';
import { adjustKeys } from './adjust-queries';
import { lookupKeys, type ReferenceState } from './lookups';

/**
 * 현황 관리 안의 재고실사 조회 · 저장(omf-all-around#393). 계약은 재고실사 탭과 같은 오퍼레이션만 쓴다.
 *
 * 줄 조회 키는 모두 `countKeys.linesOf(실사)` 아래에 둔다 — 저장 · 마감이 그 앞머리를 무효화하면
 * 「실사」 칸 · ③ 입력 · 미실사 위치 목록이 한꺼번에 다시 읽힌다.
 */

/** 실사 목록 조회 조건(① 실사 목록 · 진행 중 배지). 창고는 현황 관리 조건의 창고다. */
export interface WarehouseCountQuery {
  warehouseId: number;
  plannedDateFrom?: string;
  plannedDateTo?: string;
  inProgressOnly?: true;
  /** 계획일 정렬(omf-all-around#393) — 주지 않으면 서버 기본(계획일 내림차순). */
  sort?: CountSortKey;
  page?: number;
  size?: number;
}

/** 실사 목록 정렬 — 계획일 한 열, 방향과 함께 보낸다(수불 이력과 같은 꼴). */
export type CountSortKey = 'plannedDate,asc' | 'plannedDate,desc';
export const DEFAULT_COUNT_SORT: CountSortKey = 'plannedDate,desc';

/** 창고의 실사 목록. 메뉴 범위(자재 · 제품)의 품목 유형으로 거른다 — 재고실사 탭과 같다. */
export const useWarehouseCounts = (
  query: WarehouseCountQuery | null,
): UseQueryResult<CountListResult> => {
  const { client } = useApiClient();
  const itemTypeCode = useStockScopeItemTypes();
  const scoped =
    query === null ? null : itemTypeCode === undefined ? query : { ...query, itemTypeCode };

  return useQuery({
    queryKey: countKeys.list(scoped ?? { warehouseId: 0 }),
    enabled: scoped !== null,
    queryFn: async () => {
      if (scoped === null) throw new Error('창고를 고르기 전에는 실사 목록을 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/inventory/counts', { params: { query: scoped } }),
      );

      return { items: data.items.map(toCountView), page: data.page };
    },
  });
};

/** 진행 중 실사 목록을 한 번에 읽는 쪽 크기 — 창고 수만큼이라 몇 쪽이면 끝난다. */
const IN_PROGRESS_PAGE_SIZE = 100;

export interface InProgressWarehouses {
  /** 진행 중 실사가 있는 창고. */
  all: ReadonlySet<number>;
  /** 그중 블라인드 실사가 진행 중인 창고 — 그 창고의 줄은 수량을 가린다(명세 2장 · PR #1881 리뷰). */
  blind: ReadonlySet<number>;
}

/**
 * 진행 중 실사가 있는 창고들(omf-all-around#393) — [실사 개시] 창의 창고 선택지에서 빼고, 블라인드 실사 창고의 줄 수량을 가린다.
 * 서버는 한 창고에 진행 중 실사를 겹쳐 열 수 있게 두지만, 화면은 한 창고에 하나만 열게 한다(사용자 결정 2026-12-03).
 * 메뉴 범위(자재 · 제품)의 품목 유형으로 거른다 — 실사 목록과 같다.
 */
export const useInProgressWarehouseIds = (enabled: boolean): UseQueryResult<InProgressWarehouses> => {
  const { client } = useApiClient();
  const itemTypeCode = useStockScopeItemTypes();

  return useQuery({
    queryKey: [...countKeys.lists, 'in-progress-warehouses', itemTypeCode ?? null] as const,
    enabled,
    queryFn: async () => {
      const all = new Set<number>();
      const blind = new Set<number>();
      let seen = 0;

      for (let page = 1; ; page += 1) {
        const data = await runRequest(() =>
          client.GET('/inventory/counts', {
            params: {
              query: {
                inProgressOnly: true,
                page,
                size: IN_PROGRESS_PAGE_SIZE,
                ...(itemTypeCode === undefined ? {} : { itemTypeCode }),
              },
            },
          }),
        );

        for (const count of data.items) {
          all.add(count.warehouseId);
          if (count.blindCount) blind.add(count.warehouseId);
        }
        seen += data.items.length;

        if (seen >= data.page.total || data.items.length === 0) break;
      }

      return { all, blind };
    },
  });
};

const lineSetKey = (inventoryCountId: number | null, filter: CountLineFilter | null) =>
  [...countKeys.linesOf(inventoryCountId), 'all', filter] as const;

/** 한 조건의 실사 줄 전부 — ③ 실사 입력은 실사 전체(`wholeCount`)로 한 번 읽어 고른 줄을 화면에서 가른다. */
export const useCountLineSet = (
  inventoryCountId: number | null,
  filter: CountLineFilter | null,
): UseQueryResult<CountLineSet> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: lineSetKey(inventoryCountId, filter),
    enabled: inventoryCountId !== null && filter !== null,
    queryFn: () => {
      if (inventoryCountId === null || filter === null) {
        throw new Error('실사와 대상을 고르기 전에는 줄을 조회하지 않습니다.');
      }

      return fetchAllCountLines(client, inventoryCountId, filter);
    },
  });
};

/**
 * 여러 조건의 실사 줄 — 왼쪽 목록 「실사」 칸이 **지금 쪽에 보이는 행만** 부른다(명세 1-1).
 * 같은 조건은 캐시를 함께 쓴다.
 */
export const useCountLineSets = (
  inventoryCountId: number | null,
  filters: readonly CountLineFilter[],
): ReadonlyMap<string, CountLine[]> => {
  const { client } = useApiClient();
  const results = useQueries({
    queries: filters.map((filter) => ({
      queryKey: lineSetKey(inventoryCountId, filter),
      enabled: inventoryCountId !== null,
      queryFn: () => {
        if (inventoryCountId === null) throw new Error('실사를 고르기 전에는 줄을 조회하지 않습니다.');

        return fetchAllCountLines(client, inventoryCountId, filter);
      },
    })),
  });

  const byFilter = new Map<string, CountLine[]>();

  filters.forEach((filter, index) => {
    const data = results[index]?.data;

    if (data !== undefined) byFilter.set(countFilterKey(filter), data.items);
  });

  return byFilter;
};

export const countFilterKey = (filter: CountLineFilter): string =>
  'locationId' in filter
    ? `loc:${String(filter.locationId)}`
    : 'itemId' in filter
      ? `item:${String(filter.itemId)}`
      : 'whole';

/** 조정 목록 한 쪽 크기 — 실사 하나에 걸린 조정은 많지 않다. */
const ADJUSTMENT_PAGE_SIZE = 100;
/** 줄을 잡는 조정은 등록 상태뿐이다 — 반영 · 취소된 조정은 잡지 않는다(omf-all-around#451). */
const REGISTERED = 'REGISTERED';
const POSTED = 'POSTED';

/** 실사 줄과 걸린 조정의 관계(omf-all-around#451). */
export interface CountLineHolds {
  /** 결재 중 · 승인됨(반영 전) 조정이 걸린 줄 — 서버도 바꾸거나 빼고 보내면 거절한다. 화면은 입력을 미리 잠근다. */
  locked: ReadonlySet<number>;
  /** 잠근 줄 가운데 승인됐으나 아직 반영 전인 조정이 걸린 줄 — 잠김 안내 문구만 가른다(나머지는 결재 중). */
  approved: ReadonlySet<number>;
  /**
   * 반영된 조정만 걸린 줄 — 다시 셀 수 있고, 남은 차이는 새 조정으로 반영한다. 결재 전 · 반려된 등록 전표가 잡은 줄은
   * 서버가 그 전표 수량을 맞추므로 넣지 않는다.
   */
  released: ReadonlySet<number>;
}

/**
 * 실사 줄에 걸린 조정의 상태(명세 10-2 · omf-all-around#451). 등록 전표는 마지막 결재(`approvalRequestId`)를 읽어 가른다 —
 * 결재 중 · 승인이면 잠그고, 결재가 없거나(결재 전) 반려면 잡은 채 입력은 연다(서버가 그 전표 수량을 맞춘다).
 */
export const useCountLineHolds = (
  inventoryCountId: number | null,
): UseQueryResult<CountLineHolds> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['inventory-counts', 'adjusted-lines', inventoryCountId] as const,
    enabled: inventoryCountId !== null,
    queryFn: async () => {
      if (inventoryCountId === null) throw new Error('실사를 고르기 전에는 조정을 조회하지 않습니다.');

      const posted: number[] = [];
      const registered: { inventoryAdjustmentId: number; approvalRequestId: number | null }[] = [];

      for (let page = 1; ; page += 1) {
        const data = await runRequest(() =>
          client.GET('/inventory/adjustments', {
            params: { query: { inventoryCountId, page, size: ADJUSTMENT_PAGE_SIZE } },
          }),
        );

        for (const adjustment of data.items) {
          if (adjustment.statusCode === POSTED) posted.push(adjustment.inventoryAdjustmentId);
          else if (adjustment.statusCode === REGISTERED) {
            registered.push({
              inventoryAdjustmentId: adjustment.inventoryAdjustmentId,
              approvalRequestId: adjustment.approvalRequestId ?? null,
            });
          }
        }

        if (data.items.length === 0 || page * ADJUSTMENT_PAGE_SIZE >= data.page.total) break;
      }

      /*
       * 결재는 한꺼번에 읽는다. 하나를 읽지 못해도 나머지는 쓰고, 못 읽은 전표는 결재 중으로 본다 — 풀어 두면 서버가
       * 거절할 입력을 열게 된다(잠가 두는 쪽이 안전하다).
       */
      const approvals = await Promise.allSettled(
        registered.map(({ approvalRequestId }) =>
          approvalRequestId === null
            ? Promise.resolve(null)
            : runRequest(() =>
                client.GET('/app/approval-requests/{approvalRequestId}', {
                  params: { path: { approvalRequestId } },
                }),
              ).then((approval) => approval.request.statusCode),
        ),
      );
      const adjustments: {
        inventoryAdjustmentId: number;
        state: 'locked' | 'held' | 'released';
        isApproved?: boolean;
      }[] = [
        ...registered.map(({ inventoryAdjustmentId }, index) => {
          const result = approvals[index];
          const status = result?.status === 'fulfilled' ? result.value : 'UNKNOWN';

          return {
            inventoryAdjustmentId,
            state: status === null || status === 'REJECTED' ? ('held' as const) : ('locked' as const),
            isApproved: status === 'APPROVED',
          };
        }),
        ...posted.map((inventoryAdjustmentId) => ({ inventoryAdjustmentId, state: 'released' as const })),
      ];

      const lineLists = await Promise.all(
        adjustments.map(({ inventoryAdjustmentId }) =>
          runRequest(() =>
            client.GET('/inventory/adjustments/{inventoryAdjustmentId}/lines', {
              params: { path: { inventoryAdjustmentId } },
            }),
          ),
        ),
      );

      const locked = new Set<number>();
      const approved = new Set<number>();
      const held = new Set<number>();
      const released = new Set<number>();

      lineLists.forEach((list, index) => {
        const state = adjustments[index]?.state;
        const isApproved = adjustments[index]?.isApproved === true;

        for (const line of list.items) {
          if (typeof line.inventoryCountLineId !== 'number') continue;
          if (state === 'locked') {
            locked.add(line.inventoryCountLineId);
            if (isApproved) approved.add(line.inventoryCountLineId);
          }
          else if (state === 'held') held.add(line.inventoryCountLineId);
          else released.add(line.inventoryCountLineId);
        }
      });

      return {
        locked,
        approved,
        released: new Set([...released].filter((id) => !locked.has(id) && !held.has(id))),
      };
    },
  });
};

/**
 * 저장한 줄 가운데 아직 조정할 차이가 남은 줄이 있는가(omf-all-around#451) — 실사 차이 조정 창이 싣는 목록(서버
 * `varianceOnly`)을 새로 읽어 가른다. 읽은 목록은 그 창이 그대로 쓴다. 읽지 못하면 없다고 본다(창을 열지 않는다).
 */
export const useRemainingVarianceCheck = (
  inventoryCountId: number | null,
): ((lineIds: readonly number[]) => Promise<boolean>) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return async (lineIds) => {
    if (inventoryCountId === null || lineIds.length === 0) return false;

    try {
      const variance = await queryClient.fetchQuery({
        queryKey: stockAdjustKeys.varianceLines(inventoryCountId),
        queryFn: () => fetchVarianceLines(client, inventoryCountId),
        staleTime: 0,
      });

      return variance.lines.some((line) => lineIds.includes(line.inventoryCountLineId));
    } catch {
      return false;
    }
  };
};

const COUNT_STATUS_GROUP = 'INVENTORY_COUNT_STATUS';

/** 실사 상태 이름(계획 · 진행중 · 완료) — 서버 코드 목록의 이름을 그대로 보인다. 없으면 코드. */
export const useCountStatusNames = (): ReadonlyMap<string, string> => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: ['stocktaking-lookups', 'code-values', COUNT_STATUS_GROUP],
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode: COUNT_STATUS_GROUP, includeInactive: true, size: 100 } },
        }),
      );

      return new Map(data.items.map((item) => [item.code, masterName(item, item.codeName)]));
    },
  });

  return query.data ?? NO_NAMES;
};

const NO_NAMES: ReadonlyMap<string, string> = new Map();

/** 위치 하나의 저장 결과. 실패면 이유(화면 판정) 또는 서버 오류를 든다. */
export interface LocationSaveResult {
  locationId: number;
  ok: boolean;
  reason?: string;
  error?: ApiError;
}

export interface CountSaveInput {
  locationIds: readonly number[];
  drafts: LineDrafts;
  isBlind: boolean;
  /** 고친 줄마다 고치기 시작할 때의 서버 값 — 위치마다 보내기 전에 남의 변경을 가른다(QA B3 · PR #1881 리뷰). */
  starts: LineStarts;
  /** 지금 재고 — 고친 줄의 사유를 서버와 같은 장부로 가른다(`judgedBookOf` · omf-all-around#451). */
  currentBooks?: CurrentBooks;
}

export interface CountSaveOutcome {
  results: LocationSaveResult[];
  /** 저장된 위치의 고친 줄 — 이 줄들의 입력만 거둔다(못 한 위치는 남긴다). */
  savedLineIds: number[];
}

export interface CountLocationSave {
  save: (input: CountSaveInput) => Promise<CountSaveOutcome>;
  isSaving: boolean;
}

/** 내가 고친 줄을 남이 먼저 저장했다 — 서버 409 와 같은 안내(최신 불러오기)를 낸다. */
const FOREIGN_CHANGE: ApiError = {
  kind: 'conflict',
  cause: 'user',
  message: messages.conflict.user,
};

/**
 * 위치마다 차례로 저장한다(명세 2장 — 여러 위치 중 일부 실패).
 *
 * 1. 저장 직전에 그 위치의 줄을 **쪽 끝까지 다시 읽고**, 고친 줄만 덮어 위치 전체를 보낸다.
 * 2. 낙관적 잠금 토큰은 실사 상세의 것을 쓴다(재고실사 탭의 저장과 같다 — 있으면 실어 보낸다).
 *    저장 응답에는 토큰이 없어, **둘째 위치부터는 보내기 전에 상세를 다시 읽어** 새 토큰을 받는다.
 *    그래서 409 에 기대지 않고, **보내기 전마다** 다시 읽은 줄로 내가 고친 줄을 남이 바꿨는지(`hasForeignChange`) 먼저 가른다.
 * 3. 한 위치가 실패해도 다음 위치를 이어서 보낸다 — 성공한 위치는 그대로 두고 결과를 위치마다 돌려준다.
 */
export const useCountLocationSave = (inventoryCountId: number | null): CountLocationSave => {
  const { client, etags } = useApiClient();
  const queryClient = useQueryClient();
  const [isSaving, setSaving] = useState(false);

  const save = async ({
    locationIds,
    drafts,
    isBlind,
    starts,
    currentBooks,
  }: CountSaveInput): Promise<CountSaveOutcome> => {
    if (inventoryCountId === null) return { results: [], savedLineIds: [] };

    const detailPath = `/inventory/counts/${String(inventoryCountId)}`;
    const results: LocationSaveResult[] = [];
    const savedLineIds: number[] = [];

    setSaving(true);

    try {
      for (const [index, locationId] of locationIds.entries()) {
        try {
          const set = await fetchAllCountLines(client, inventoryCountId, { locationId });
          const plan = planLocationSave({ locationId, set, drafts, isBlind, now: new Date(), currentBooks });

          if (plan.kind === 'blocked') {
            results.push({ locationId, ok: false, reason: plan.reason });
            continue;
          }

          const refreshVersion = () =>
            runRequest(() =>
              client.GET('/inventory/counts/{inventoryCountId}', {
                params: { path: { inventoryCountId } },
              }),
            );
          const put = (body: typeof plan.body) => {
            const ifMatch = etags.ifMatch(detailPath);

            return runRequest(() =>
              client.PUT('/inventory/counts/{inventoryCountId}/lines', {
                params: {
                  path: { inventoryCountId },
                  header: {
                    'Idempotency-Key': createIdempotencyKey(),
                    ...(ifMatch === undefined ? {} : { 'If-Match': ifMatch }),
                  },
                },
                body,
              }),
            );
          };

          /*
           * 내가 고친 줄을 그 사이 남이 저장했으면 이 위치는 보내지 않는다 — 버전 표지가 새것이어도(둘째 위치부터 · 상세를
           * 다시 읽은 뒤) 409 가 나지 않으므로, 방금 다시 읽은 줄로 먼저 가른다. 다른 위치는 이어서 보낸다.
           */
          if (hasForeignChange(starts, set.items, plan.savedLineIds)) {
            results.push({ locationId, ok: false, error: FOREIGN_CHANGE });
            continue;
          }

          if (index > 0) await refreshVersion();

          let sentLineIds = plan.savedLineIds;

          try {
            await put(plan.body);
          } catch (cause) {
            const error = toApiError(cause);

            /*
             * 실사 버전 충돌(업무 사유 없는 409) — 다른 사람이 같은 실사의 줄을 저장했다(QA B3). 새 버전 · 그 위치 줄을 다시
             * 읽어, 내가 고친 줄을 남이 건드리지 않았으면 새 버전으로 한 번만 다시 보낸다. 건드렸으면 종전 충돌 안내.
             */
            if (error.kind !== 'conflict' || error.code !== undefined) throw cause;

            await refreshVersion();
            const fresh = await fetchAllCountLines(client, inventoryCountId, { locationId });

            if (hasForeignChange(starts, fresh.items, plan.savedLineIds)) throw cause;

            const retry = planLocationSave({
              locationId,
              set: fresh,
              drafts,
              isBlind,
              now: new Date(),
              currentBooks,
            });

            if (retry.kind === 'blocked') throw cause;

            await put(retry.body);
            sentLineIds = retry.savedLineIds;
          }

          results.push({ locationId, ok: true });
          savedLineIds.push(...sentLineIds);
        } catch (cause) {
          results.push({ locationId, ok: false, error: toApiError(cause) });
        }
      }
    } finally {
      setSaving(false);
      void queryClient.invalidateQueries({ queryKey: countKeys.detail(inventoryCountId) });
      void queryClient.invalidateQueries({ queryKey: countKeys.linesOf(inventoryCountId) });
      void queryClient.invalidateQueries({ queryKey: countKeys.lists });
      /*
       * 다시 센 줄은 서버가 걸린 등록 전표 수량을 맞추거나 전표를 취소한다(omf-all-around#451) — 조정 창 · 전표 상세 · 줄 잠김도
       * 다시 읽는다.
       */
      void queryClient.invalidateQueries({ queryKey: ['stock-status-adjust'] });
      /* `stockAdjustKeys.detail` 의 앞머리 — 전표마다 키가 갈린다. */
      void queryClient.invalidateQueries({ queryKey: ['stock-adjust', 'adjustment'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory-counts', 'adjusted-lines', inventoryCountId] });
    }

    return { results, savedLineIds };
  };

  return { save, isSaving };
};

/** LOT 목록 한 쪽 크기 — 서버 상한. */
const LOT_LIST_PAGE_SIZE = 200;
/** 품목별 목록을 끝까지 읽고도 없는 LOT만 번호로 하나씩 부른다 — 그 수의 상한. */
const LOT_FALLBACK_LIMIT = 20;

/**
 * 실사 입력 줄의 LOT 번호(QA C2). 품목마다 첫 쪽(200건)만 받던 조회는 LOT이 많은 품목에서 줄의 LOT이 그 쪽에 없어
 * 「알 수 없음」이 됐다.
 *
 * 1. 품목마다 `GET /trace/lots?itemId=` 를 **쪽을 넘기며** 읽어, 그 품목에서 필요한 LOT이 다 풀리면 멈춘다. LOT 목록이 받는
 *    좁히기 조건은 품목뿐이다(위치 · 창고 조건이 없다) — 요청 수는 품목마다 쪽 수만큼이다.
 * 2. 끝까지 읽고도 없는 LOT만 번호로 하나씩(`GET /trace/lots/{lotId}`) 부른다 — 많아야 `LOT_FALLBACK_LIMIT` 개.
 */
export const useLotNumbers = (
  lines: readonly { itemId: number; lotId: number | null }[],
): ((lotId: number) => ReferenceState) => {
  const { client } = useApiClient();
  const neededByItem = new Map<number, Set<number>>();

  for (const line of lines) {
    if (line.lotId === null) continue;
    const set = neededByItem.get(line.itemId) ?? new Set<number>();
    set.add(line.lotId);
    neededByItem.set(line.itemId, set);
  }

  const items = [...neededByItem.entries()].map(([itemId, ids]) => ({
    itemId,
    ids: [...ids].sort((left, right) => left - right),
  }));

  const listResults = useQueries({
    queries: items.map(({ itemId, ids }) => ({
      queryKey: ['stock-status-count-lots', itemId, ids] as const,
      staleTime: Infinity,
      queryFn: async (): Promise<Map<number, string>> => {
        const found = new Map<number, string>();
        const wanted = new Set(ids);

        for (let page = 1; ; page += 1) {
          const data = await runRequest(() =>
            client.GET('/trace/lots', {
              params: { query: { itemId, page, size: LOT_LIST_PAGE_SIZE } },
            }),
          );

          for (const lot of data.items) {
            if (wanted.has(lot.lotId)) found.set(lot.lotId, lot.lotNo);
          }

          if (
            found.size === wanted.size ||
            data.items.length === 0 ||
            page * LOT_LIST_PAGE_SIZE >= data.page.total
          ) {
            return found;
          }
        }
      },
    })),
  });

  const listOf = (lotId: number) => {
    const index = items.findIndex(({ ids }) => ids.includes(lotId));

    return index === -1 ? undefined : listResults[index];
  };
  const missing = items
    .flatMap(({ ids }, index) => {
      const data = listResults[index]?.data;

      return data === undefined ? [] : ids.filter((id) => !data.has(id));
    })
    .slice(0, LOT_FALLBACK_LIMIT);

  const fallbackResults = useQueries({
    queries: missing.map((lotId) => ({
      queryKey: adjustKeys.lot(lotId),
      staleTime: Infinity,
      queryFn: () =>
        runRequest(() => client.GET('/trace/lots/{lotId}', { params: { path: { lotId } } })),
    })),
  });

  return (lotId) => {
    const list = listOf(lotId);

    if (list === undefined || list.isPending) return { kind: 'loading' };

    const named = list.data?.get(lotId);

    if (named !== undefined) return { kind: 'named', label: named };

    const fallback = fallbackResults[missing.indexOf(lotId)];

    if (fallback === undefined) return list.isError ? { kind: 'failed' } : { kind: 'unknown' };
    if (fallback.isError) {
      const error = toApiError(fallback.error);

      return error.kind === 'http' && error.status === 404 ? { kind: 'unknown' } : { kind: 'failed' };
    }

    return fallback.data === undefined
      ? { kind: 'loading' }
      : { kind: 'named', label: fallback.data.lot.lotNo };
  };
};

/**
 * 단위의 코드 · 소수 자릿수 — 실사 입력이 넘친 수량을 칸에서 막는 데 쓴다(QA C4). 현황 관리의 단위 목록(`useUomOptions`)과
 * 같은 조회 · 캐시다.
 */
export const useUomScales = (): UomScaleOf => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: lookupKeys.uoms,
    queryFn: () =>
      runRequest(() => client.GET('/mdm/uoms', { params: { query: { includeInactive: true } } })),
  });

  return (uomId) => {
    const uom = query.data?.items.find((item) => item.uomId === uomId);

    return uom === undefined ? undefined : { code: uom.uomCode, scale: uom.decimalScale };
  };
};

/**
 * 실사 차이 [재고 조정]이 지금 할 일이 있는가(omf-all-around#451) — 실사 차이 조정 창이 싣는 목록(서버 `varianceOnly` ·
 * 같은 조회 · 캐시)이 한 줄이라도 있으면 참. 결재 중 · 승인 · 결재 전 · 반려 등록 전표가 잡은 줄은 그 목록에 없어, 남은 차이가
 * 그런 줄뿐이면 거짓이다(창을 열면 빈 창이다). 실사 요약이 바뀔 때마다 다시 읽는다(조정 · 저장 뒤).
 *
 * `pending` — 아직 모른다(읽는 중). 실패하면 `false` 로 본다.
 */
export const useAdjustableVariance = (
  detail: CountDetailView | undefined,
  enabled: boolean,
): boolean | 'pending' => {
  const { client } = useApiClient();
  const inventoryCountId = detail?.count.inventoryCountId ?? null;
  const query = useQuery({
    queryKey: stockAdjustKeys.varianceLines(inventoryCountId),
    enabled: enabled && inventoryCountId !== null,
    queryFn: () => {
      if (inventoryCountId === null) throw new Error('실사가 없으면 실사 차이를 조회하지 않습니다.');

      return fetchVarianceLines(client, inventoryCountId);
    },
  });
  const summaryKey = detail === undefined ? '' : JSON.stringify(detail.summary);
  const { refetch } = query;
  /* 처음 그릴 때는 위 조회가 이미 읽는다 — 요약이 «바뀐» 뒤에만 다시 읽는다(두 번 부르지 않게). */
  const seenSummary = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled || summaryKey === '') return;

    const before = seenSummary.current;

    seenSummary.current = summaryKey;
    if (before !== null && before !== summaryKey) void refetch();
  }, [enabled, summaryKey, refetch]);

  if (!enabled) return false;
  if (query.isPending) return 'pending';

  return query.isSuccess && query.data.total > 0;
};
