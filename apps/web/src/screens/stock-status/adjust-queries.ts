import {
  NETWORK_ERROR,
  normalizeApiError,
  type ApiClient,
  type ApiError,
  type components,
} from '@omf-mes/api-client';
import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { approvalKeyOf } from '../product-disposal-request/mutations';
import { stockAdjustKeys } from '../stock-adjust/queries';
import { balanceKeys, transactionKeys } from './queries';
import type { BalanceFilterQuery } from './filters';
import { lookupKeys } from './lookups';
import { toAdjustRows, type AdjustRow } from './adjust-rows';

type Client = ApiClient['client'];
type InventoryAdjustmentCreate = components['schemas']['InventoryAdjustmentCreate'];
type ApprovalRequestDetail = components['schemas']['ApprovalRequestDetail'];
type InventoryAdjustment = components['schemas']['InventoryAdjustment'];
type InventoryAdjustmentDetail = components['schemas']['InventoryAdjustmentDetailResponse'];
type PageMeta = components['schemas']['PageMeta'];
type PostRequest = components['schemas']['PostRequest'];

/** 재고 조회 한 번의 서버 상한(명세 3-4). 넘으면 앞 200줄만 보이고 좁히라고 알린다. */
export const ADJUST_BALANCE_LIMIT = 200;

export const adjustKeys = {
  /** 창의 조회 전부의 앞머리 — 조정 · 실사 저장 뒤 한꺼번에 다시 읽는다. */
  all: ['stock-status-adjust'] as const,
  balances: (query: AdjustBalanceQuery) => ['stock-status-adjust', 'balances', query] as const,
  openCount: (warehouseId: number) => ['stock-status-adjust', 'open-count', warehouseId] as const,
  location: (locationId: number) => ['stock-status-adjust', 'location', locationId] as const,
  lot: (lotId: number) => ['stock-status-adjust', 'lot', lotId] as const,
};

/**
 * 창이 부르는 잔액 조건 — 위 조회 조건에 대상(위치 / 품목 / LOT)을 덧씌운 것(명세 3-1 · 결정 「창에 위 조회 조건 적용」).
 * 창고가 없으면 품목별 · LOT별 창의 창고 선택칸용(그 재고가 있는 창고 찾기)이다.
 */
export type AdjustBalanceQuery = Omit<BalanceFilterQuery, 'inboundLotId' | 'inboundLotNo'> & {
  itemTypeCode?: string[];
};

export interface AdjustBalances {
  rows: AdjustRow[];
  truncated: boolean;
}

const fetchAdjustBalances = async (
  client: Client,
  query: AdjustBalanceQuery,
): Promise<AdjustBalances> => {
  const data = await runRequest(() =>
    client.GET('/inventory/balances', {
      /* 위치별 묶음의 키가 (품목 · 소유 · LOT · 창고 · 위치)라 조정 줄 하나와 맞는다. */
      params: { query: { ...query, groupBy: 'LOCATION', size: ADJUST_BALANCE_LIMIT } },
    }),
  );

  return {
    rows: toAdjustRows(data.items),
    truncated: data.page.total > data.items.length,
  };
};

export const useAdjustBalances = (query: AdjustBalanceQuery | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: adjustKeys.balances(query ?? {}),
    enabled: query !== null,
    /* 창을 연 시각 기준이다 — 캐시된 옛 수량으로 열지 않는다. */
    staleTime: 0,
    queryFn: () => {
      if (query === null) throw new Error('조정할 대상이 없으면 잔액을 조회하지 않습니다.');

      return fetchAdjustBalances(client, query);
    },
  });
};

/** 품목 음수 허용 여부 — 품목 상세(`lookupKeys.itemDetail`) 캐시를 품목 이름과 함께 쓴다. 모르면 `null`. */
export const useNegativeAllowed = (itemIds: readonly number[]): ReadonlyMap<number, boolean> => {
  const { client } = useApiClient();
  const uniqueIds = [...new Set(itemIds)];
  const results = useQueries({
    queries: uniqueIds.map((itemId) => ({
      queryKey: lookupKeys.itemDetail(itemId),
      queryFn: () =>
        runRequest(() => client.GET('/mdm/items/{itemId}', { params: { path: { itemId } } })),
    })),
  });
  const map = new Map<number, boolean>();

  uniqueIds.forEach((itemId, index) => {
    const item = results[index]?.data?.item;

    if (item !== undefined) map.set(itemId, item.negativeStockAllowed);
  });

  return map;
};

/** 이 창고에 진행 중인 실사가 있는가(명세 7장) — 막지 않고 한 줄로 알린다. */
export const useHasOpenCount = (warehouseId: number | null): boolean => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: adjustKeys.openCount(warehouseId ?? 0),
    enabled: warehouseId !== null,
    queryFn: () => {
      if (warehouseId === null) throw new Error('창고를 모르면 실사를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/inventory/counts', {
          params: { query: { warehouseId, statusCode: 'IN_PROGRESS', size: 1 } },
        }),
      );
    },
  });

  return (query.data?.page.total ?? 0) > 0;
};

export type FollowUp = 'submit' | 'post';

/** 창 한 번의 저장 — 전표 등록 + 상신 사유 또는 전기 시각. */
export interface AdjustAndFollowPayload {
  body: InventoryAdjustmentCreate;
  followUp: { kind: 'submit'; reason: string } | { kind: 'post'; post: PostRequest };
}

/** 등록은 됐다. 뒷단계(상신 · 전기)의 실패는 등록 성공과 함께 돌려준다(명세 4-2 「뒷단계 실패」). */
export interface AdjustAndFollowResult {
  inventoryAdjustmentId: number;
  inventoryAdjustmentNo: string;
  followUp: FollowUp;
  followUpError: ApiError | null;
}

/**
 * 전표 등록 → 상신 또는 전기를 **한 번에** 한다(명세 결정 「창에서 끝낼 단계」).
 *
 * ⭐ 등록이 실패하면 오류를 그대로 올려 창에 남는다(아무것도 만들어지지 않았다).
 * ⭐ 등록 뒤 단계가 실패하면 **성공으로 돌려주되 실패 사유를 싣는다** — 전표는 이미 있어, 실패로 올리면
 * 사용자가 다시 눌러 전표를 한 벌 더 만든다. 화면은 「등록됐지만 상신(전기)하지 못했습니다」와
 * [조정 이력에서 보기]로 이어서 하게 한다.
 */
export const useAdjustAndFollow = (options: {
  itemTypeCode: string[] | undefined;
  onSuccess: (result: AdjustAndFollowResult) => void;
}): MasterWriteResult<AdjustAndFollowPayload> => {
  const { client } = useApiClient();

  return useMasterWrite<AdjustAndFollowPayload, AdjustAndFollowResult>({
    request: async (payload, headers) => {
      const created = await client.POST('/inventory/adjustments', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body:
          options.itemTypeCode === undefined
            ? payload.body
            : { ...payload.body, itemTypeCode: options.itemTypeCode },
      });

      if (created.error !== undefined || created.data === undefined) {
        return { ...created, data: undefined };
      }

      const { inventoryAdjustmentId, inventoryAdjustmentNo } = created.data.inventoryAdjustment;
      const result = (followUpError: ApiError | null): AdjustAndFollowResult => ({
        inventoryAdjustmentId,
        inventoryAdjustmentNo,
        followUp: payload.followUp.kind,
        followUpError,
      });

      try {
        /* 201 이 잠금 토큰을 싣는다(계약). 없으면 상세를 한 번 읽어 받는다. */
        const ifMatch =
          created.response.headers.get('etag') ??
          (
            await client.GET('/inventory/adjustments/{inventoryAdjustmentId}', {
              params: { path: { inventoryAdjustmentId } },
            })
          ).response.headers.get('etag') ??
          '';
        const followHeaders = {
          /* 뒷단계도 같은 쓰기의 재시도에서 같은 키를 쓴다 — 결재 · 전기가 두 번 되지 않게. */
          'Idempotency-Key': approvalKeyOf(headers['Idempotency-Key']),
          'If-Match': ifMatch,
        };
        const followed =
          payload.followUp.kind === 'submit'
            ? await client.POST('/inventory/adjustments/{inventoryAdjustmentId}:request-approval', {
                params: { path: { inventoryAdjustmentId }, header: followHeaders },
                body: { reason: payload.followUp.reason },
              })
            : await client.POST('/inventory/adjustments/{inventoryAdjustmentId}:post', {
                params: { path: { inventoryAdjustmentId }, header: followHeaders },
                body: payload.followUp.post,
              });

        if (!followed.response.ok) {
          return {
            data: result(normalizeApiError(followed.response.status, followed.error)),
            response: created.response,
          };
        }
      } catch {
        /* 응답이 없는 실패(통신 끊김) — 전표는 등록됐으니 이어서 하게 알린다. */
        return { data: result(NETWORK_ERROR), response: created.response };
      }

      return { data: result(null), response: created.response };
    },
    etagPath: null,
    /* 재고 이력도 다시 받는다 — 반영한 조정이 이력 탭에 바로 보이게(재등록 · 폐기 요청과 같다 · #388). */
    invalidateKeys: [
      stockAdjustKeys.history,
      balanceKeys.all,
      transactionKeys.listAll,
      adjustKeys.all,
    ],
    /* 창에서 사용자가 고칠 칸은 사유 하나다 — 나머지 오류는 배너로 올린다. */
    knownFields: ['reasonCode'],
    keyLifetime: 'until-applied',
    onSuccess: options.onSuccess,
  });
};

/**
 * 조정 이력 탭의 목록 조건 — 고른 재고의 축(창고 · 위치 · 품목 · LOT · omf-all-around#394 서버 조건)과
 * 「전기 전만 보기」(`statusCode=REGISTERED` — 명세 4-1).
 */
export interface AdjustHistoryQuery {
  warehouseId?: number;
  locationId?: number;
  itemId?: number;
  lotId?: number;
  statusCode?: 'REGISTERED';
  itemTypeCode?: string[];
  /** 열 정렬(계약 열거값) — 비우면 서버 기본(최근 등록이 위). */
  sort?: `${'inventoryAdjustmentNo' | 'reasonCode' | 'adjustedAt'},${'asc' | 'desc'}`;
  page?: number;
  size?: number;
}

/*
 * 키는 재고조정의 이력 뿌리(`stockAdjustKeys.history`) 아래에 둔다 — 등록 · 상신 · 전기 쓰기가 그 뿌리를
 * 무효화하므로 이 탭도 함께 새로 읽힌다.
 */
const historyListKey = (query: AdjustHistoryQuery) =>
  [...stockAdjustKeys.history, 'status-list', query] as const;
const historyDetailKey = (inventoryAdjustmentId: number | null) =>
  [...stockAdjustKeys.history, 'status-detail', inventoryAdjustmentId] as const;

export interface AdjustHistoryList {
  items: InventoryAdjustment[];
  page: PageMeta;
}

export const useAdjustHistoryList = (query: AdjustHistoryQuery | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: historyListKey(query ?? {}),
    enabled: query !== null,
    queryFn: async (): Promise<AdjustHistoryList> => {
      if (query === null) throw new Error('고른 재고가 없으면 조정 이력을 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/inventory/adjustments', { params: { query } }),
      );

      return { items: data.items, page: data.page };
    },
  });
};

/** 고른 전표 — 줄 전부(다른 위치 · 품목 포함)와 잠금 토큰(이 GET 이 ETag 를 남긴다). */
export const useAdjustHistoryDetail = (inventoryAdjustmentId: number | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: historyDetailKey(inventoryAdjustmentId),
    enabled: inventoryAdjustmentId !== null,
    queryFn: (): Promise<InventoryAdjustmentDetail> => {
      if (inventoryAdjustmentId === null) throw new Error('고른 전표가 없습니다.');

      return runRequest(() =>
        client.GET('/inventory/adjustments/{inventoryAdjustmentId}', {
          params: { path: { inventoryAdjustmentId } },
        }),
      );
    },
  });
};

export type ApprovalState =
  | { kind: 'none' }
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'ready'; detail: ApprovalRequestDetail };

/**
 * 전표마다 남은 마지막 결재(`approvalRequestId`)의 상태를 읽는다(명세 4-1 결재 칸). 결재 번호가 없으면 「결재 없음」.
 * 쪽당 건수만큼 부른다 — 느리면 서버가 목록에 결재 상태를 싣는 변경을 따로 제안한다(명세 8장 참고).
 */
export const useApprovalStates = (
  approvalRequestIds: readonly (number | null)[],
): ReadonlyMap<number, ApprovalState> => {
  const { client } = useApiClient();
  const ids = [...new Set(approvalRequestIds.filter((id): id is number => id !== null))];
  const results = useQueries({
    queries: ids.map((approvalRequestId) => ({
      queryKey: [...stockAdjustKeys.history, 'approval', approvalRequestId] as const,
      queryFn: () =>
        runRequest(() =>
          client.GET('/app/approval-requests/{approvalRequestId}', {
            params: { path: { approvalRequestId } },
          }),
        ),
    })),
  });

  return new Map(
    ids.map((id, index): [number, ApprovalState] => {
      const result = results[index];

      if (result === undefined || result.isPending) return [id, { kind: 'loading' }];
      if (result.data === undefined) return [id, { kind: 'failed' }];

      return [id, { kind: 'ready', detail: result.data }];
    }),
  );
};

export const approvalStateOf = (
  states: ReadonlyMap<number, ApprovalState>,
  approvalRequestId: number | null | undefined,
): ApprovalState =>
  approvalRequestId === null || approvalRequestId === undefined
    ? { kind: 'none' }
    : (states.get(approvalRequestId) ?? { kind: 'loading' });

/** 조정 줄의 위치 · LOT 이름 — 전표 줄은 번호만 싣는다. 부르기 전 · 실패면 지도에 없다. */
export const useLineNames = (
  locationIds: readonly number[],
  lotIds: readonly number[],
): { locations: ReadonlyMap<number, string>; lots: ReadonlyMap<number, string> } => {
  const { client } = useApiClient();
  const uniqueLocations = [...new Set(locationIds)];
  const uniqueLots = [...new Set(lotIds)];
  const locationResults = useQueries({
    queries: uniqueLocations.map((locationId) => ({
      queryKey: adjustKeys.location(locationId),
      staleTime: Infinity,
      queryFn: () =>
        runRequest(() =>
          client.GET('/mdm/locations/{locationId}', { params: { path: { locationId } } }),
        ),
    })),
  });
  const lotResults = useQueries({
    queries: uniqueLots.map((lotId) => ({
      queryKey: adjustKeys.lot(lotId),
      staleTime: Infinity,
      queryFn: () =>
        runRequest(() => client.GET('/trace/lots/{lotId}', { params: { path: { lotId } } })),
    })),
  });
  const locations = new Map<number, string>();
  const lots = new Map<number, string>();

  uniqueLocations.forEach((id, index) => {
    const data = locationResults[index]?.data;

    if (data !== undefined) locations.set(id, data.location.locationCode);
  });
  uniqueLots.forEach((id, index) => {
    const data = lotResults[index]?.data;

    if (data !== undefined) lots.set(id, data.lot.lotNo);
  });

  return { locations, lots };
};
