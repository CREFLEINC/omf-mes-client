import type { components } from '@omf-mes/api-client';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import {
  DISPOSAL_DISPOSITION_TYPE,
  DISPOSAL_PARTNER_ROLE,
  SOURCE_DOCUMENT_TYPE_CODE,
  ISSUE_TYPE_OTHER,
  ROUTE_LOOKUP_APPROVAL_TYPE,
} from './codes';
import { ISSUE_STATUS_REGISTERED, type ApprovalStatusQuery } from './issue-state';
import type { PlacementEntry } from './placement';
import {
  toDisposalPartner,
  toDisposalTarget,
  toIssueRow,
  type DisposalPartner,
  type DisposalTarget,
  type IssueRow,
} from './types';

type PageMeta = components['schemas']['PageMeta'];
type ApprovalRequestDetail = components['schemas']['ApprovalRequestDetail'];
type GoodsIssueDetailResponse = components['schemas']['GoodsIssueDetailResponse'];
export type GoodsIssueLine = components['schemas']['GoodsIssueLine'];

/**
 * 이 화면의 읽기. 쓰기는 `mutations.ts`가 갖는다.
 *
 * 이 화면이 소유한다 — 다른 화면 슬라이스의 같은 이름 파일을 참조하지 않는다.
 */

const PAGE_SIZE = 50;

/** 출고 전 폐기 전표를 찾을 자리 — 정보 탭에서 고른 줄(창고 · 품목) 또는 LOT. */
export type OpenIssueTarget =
  { kind: 'row'; warehouseId: number; itemId: number } | { kind: 'lot'; lotId: number };

export const disposalRequestKeys = {
  all: ['product-disposal-request'] as const,
  targets: (page: number, itemTypeCodes: readonly string[] | undefined, lotId: number | null) =>
    ['product-disposal-request', 'targets', page, itemTypeCodes, lotId] as const,
  partners: () => ['product-disposal-request', 'partners'] as const,
  route: () => ['product-disposal-request', 'route'] as const,
  placement: (lotId: number) => ['product-disposal-request', 'placement', lotId] as const,
  history: (
    page: number,
    itemTypeCodes: readonly string[] | undefined,
    search: IssueHistorySearch = EMPTY_HISTORY_SEARCH,
    view: IssueHistoryView = DEFAULT_HISTORY_VIEW,
  ) => ['product-disposal-request', 'history', page, itemTypeCodes, search, view] as const,
  /* 「폐기」 탭 — LOT 하나에 담긴 폐기 전표(omf-all-around#395). */
  lotIssues: (lotId: number, itemTypeCodes: readonly string[] | undefined) =>
    ['product-disposal-request', 'lot-issues', lotId, itemTypeCodes] as const,
  /* 「폐기」 탭(품목별 · 위치별) — 창고 · 품목의 폐기 판정(처리 상태 무관)이 가리키는 LOT. */
  scrapLots: (warehouseId: number, itemId: number, itemTypeCodes: readonly string[] | undefined) =>
    ['product-disposal-request', 'scrap-lots', warehouseId, itemId, itemTypeCodes] as const,
  /* 정보 탭 [기타출고 처리] · [재상신] — 고른 줄(창고 · 품목) 또는 LOT 의 출고 전(등록) 폐기 전표(성능 점검 상-3). */
  openIssues: (target: OpenIssueTarget | null, itemTypeCodes: readonly string[] | undefined) =>
    ['product-disposal-request', 'open-issues', target, itemTypeCodes] as const,
  approval: (id: number) => ['product-disposal-request', 'approval', id] as const,
  detail: (id: number) => ['product-disposal-request', 'detail', id] as const,
};

export interface TargetListResult {
  items: DisposalTarget[];
  page: PageMeta;
}

/**
 * ① 폐기 대상 — **후속 처리가 남은 처분 결정.**
 *
 * ⭐ **계약이 이 축을 이 화면의 진입 목록으로 지목했다** — 「후속 처리가 남은 결정만. ⭐
 * W-04-10(폐기 요청)·W-04-11의 진입 목록이 이 오퍼레이션이다 — **처리한 건이 계속 남으면 같은
 * 건을 두 번 처리한다**」.
 *
 * ⭐ **「폐기만」으로 좁힌다** — `dispositionTypeCode=SCRAP`(통지 `#674` §3). 한때 이 축의 값이
 * 확정되지 않아 처분을 열로 보여 사람이 가리게 했는데, 계약이 `REWORK`·`SCRAP`·`NORMAL` 셋으로
 * 닫으면서 **서버 축으로 좁혀졌다.**
 *
 * ⛔ **응답을 화면이 거르지 않는다** — 목록이 쪽 단위라 「이 쪽에서 걸러낸 것」이 되고 총 건수와
 * 어긋난다(L-11). 좁히는 일은 **질의가** 한다.
 *
 * ⚠ **두 축을 함께 건다** — `followUpPending` 은 「아직 처리가 남았는가」이고 `dispositionTypeCode`
 * 는 「무엇으로 판정됐는가」다. 앞의 것만 걸면 재작업·정상 판정까지 폐기 목록에 오고, 뒤의 것만
 * 걸면 **이미 폐기한 건이 계속 남아 같은 건을 두 번 처리한다**(계약 주석이 지목한 사고다).
 */
/*
 * ⭐ **처리 대기(`actionPending`)로 좁힌다**(omf-all-around#375) — `followUpPending` 은 폐기 요청을 올려 둔(아직 출고 전) 판정도
 * 남겨 같은 판정을 두 번 요청할 수 있었다. 처리 대기는 살아 있는 폐기 요청이 있으면 빠지고, 결재가 반려되면 돌아온다.
 * 메뉴 범위의 품목유형(`itemTypeCode`)도 함께 건다 — 자재 / 제품 재고 관리의 폐기 처리가 같은 화면을 쓴다.
 */
export const useDisposalTargets = (
  page: number,
  itemTypeCodes: readonly string[] | undefined,
  /** 현황 관리에서 고른 LOT — 있으면 그 LOT 의 판정만 묻는다. */
  lotId: number | null,
  enabled: boolean,
): UseQueryResult<TargetListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: disposalRequestKeys.targets(page, itemTypeCodes, lotId),
    enabled,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/quality/disposition-decisions', {
          params: {
            query: {
              dispositionTypeCode: DISPOSAL_DISPOSITION_TYPE,
              actionPending: true,
              ...(itemTypeCodes === undefined ? {} : { itemTypeCode: [...itemTypeCodes] }),
              ...(lotId === null ? {} : { lotId }),
              page,
              size: PAGE_SIZE,
            },
          },
        }),
      );

      return { items: data.items.map(toDisposalTarget), page: data.page };
    },
  });
};

/**
 * 폐기 거래처 — **계약이 역할을 좁혀 두었다**(`roleTypeCode=DISPOSAL`).
 *
 * ⭐ 계약 주석이 이 화면을 이름으로 지목한다 — 「폐기 출고 화면이 폐기처리 거래처만 고를 때
 * 쓴다(W-01-06 · **W-04-10** · DR-013)」. 자리표시를 기다리는 공통코드가 아니라 **조회로 오는
 * 마스터**라, 비어 있어도 자체 폐기로는 출고할 수 있다(§6).
 */
export const useDisposalPartners = (): UseQueryResult<DisposalPartner[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: disposalRequestKeys.partners(),
    queryFn: async () => {
      /*
       * 역할로 좁혀도 한 쪽에 들어간다는 보장이 없다 — 거래처는 936건이고 역할별로도
       * 수백 건이다(omf-all-around#38). 끝까지 받는다.
       */
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/partners', {
            params: { query: { roleTypeCode: DISPOSAL_PARTNER_ROLE, page, size } },
          }),
        ),
      );

      return data.items.map(toDisposalPartner);
    },
  });
};

/**
 * 고른 LOT 들이 **어디에 있는가** — 출고 줄의 `sourceLocationId` 를 푸는 조회.
 *
 * ⭐ **LOT 마다 한 번씩 부른다.** 잔액 조회는 `groupBy` 축 하나만 채워 내리므로, 위치를 받으려면
 * `LOCATION` 으로 묶어야 하고 그러면 LOT 축이 접힌다. 한 번에 여러 LOT 을 물을 수 없다.
 *
 * ⛔ **`enabled` 로 고른 것만 부른다** — 목록 전체를 미리 부르면 고르지도 않은 LOT 의 재고를
 * 쪽마다 훑게 된다. 판정 목록은 쪽 단위라 그 비용이 쪽 수만큼 는다.
 *
 * ⚠ **재고 상태로 좁히지 않는다.** 폐기 대상은 보류·차단된 재고일 가능성이 크다 — 좁히면
 * 폐기해야 할 것이 「자리를 못 찾았다」로 막힌다(`placement.ts` 가 같은 판단을 적어 두었다).
 */
export const useLotPlacements = (lotIds: readonly number[]): PlacementLookup => {
  const { client } = useApiClient();

  const results = useQueries({
    queries: lotIds.map((lotId) => ({
      queryKey: disposalRequestKeys.placement(lotId),
      queryFn: async (): Promise<readonly PlacementEntry[]> => {
        const data = await runRequest(() =>
          client.GET('/inventory/balances', {
            params: { query: { lotId, groupBy: 'LOCATION' as const, page: 1, size: PAGE_SIZE } },
          }),
        );

        return data.items.map((item) => ({
          lotId: item.lotId ?? null,
          warehouseId: item.warehouseId ?? null,
          locationId: item.locationId ?? null,
          onHandQty: item.onHandQty,
        }));
      },
    })),
  });

  /*
   * ⭐ **세 갈래를 «갈라» 낸다** — 받았다 · 아직이다 · 못 물었다.
   *
   * ⛔ 한때 뒤의 둘을 `undefined` 하나로 접었다. 그러면 **조회가 실패해도 「확인하는 중」이
   * 영원히 뜨고** 사용자는 기다리기만 한다 — 다시 부를 길도 없다. 「아직」과 「못 물었다」는
   * 사용자가 할 일이 다르다.
   */
  const byLot: PlacementLookup = {
    entriesOf: () => ({ kind: 'pending' }),
    refetch: () => undefined,
  };
  const state = new Map<number, PlacementQuery>();

  lotIds.forEach((lotId, index) => {
    const result = results[index];

    state.set(
      lotId,
      result === undefined || result.isPending
        ? { kind: 'pending' }
        : result.isError
          ? { kind: 'failed' }
          : { kind: 'loaded', entries: result.data ?? [] },
    );
  });

  byLot.entriesOf = (lotId) => state.get(lotId) ?? { kind: 'pending' };
  byLot.refetch = () => {
    for (const result of results) void result.refetch();
  };

  return byLot;
};

/** LOT 하나의 자리 조회 상태. **「아직」과 「못 물었다」를 갈라 둔다.** */
export type PlacementQuery =
  { kind: 'pending' } | { kind: 'failed' } | { kind: 'loaded'; entries: readonly PlacementEntry[] };

export interface PlacementLookup {
  entriesOf: (lotId: number) => PlacementQuery;
  /** 못 물은 것을 다시 부른다 — 다시 부를 길이 없으면 영원히 막힌다. */
  refetch: () => void;
}

/**
 * 잠금 토큰이 앉는 **전표 상세 경로**.
 *
 * ⭐ **액션 경로가 아니라 상세 경로다.** 토큰은 그 리소스의 상세 조회가 내려 주고(공유계약
 * B-1), 액션 경로를 주면 토큰이 비어 훅이 요청을 만들지 않는다.
 */
export const issueDetailPath = (goodsIssueId: number): string =>
  `/logistics/goods-issues/${String(goodsIssueId)}`;

/**
 * 고른 전표의 **상세** — 전기에 쓸 잠금 토큰을 그 경로에 앉히는 자리다.
 *
 * ⛔ **고르지 않았으면 부르지 않는다** — 없는 전표의 상세를 물으면 404 가 배너로 선다.
 */
export const useIssueDetail = (
  goodsIssueId: number | null,
): UseQueryResult<GoodsIssueDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: disposalRequestKeys.detail(goodsIssueId ?? 0),
    enabled: goodsIssueId !== null,
    queryFn: () =>
      runRequest(() =>
        client.GET('/logistics/goods-issues/{goodsIssueId}', {
          params: { path: { goodsIssueId: goodsIssueId ?? 0 } },
        }),
      ),
  });
};

/** 처리 이력 검색 — 전표 번호(포함) · 출고 기간(날짜). 빈 값은 조건이 아니다. */
export interface IssueHistorySearch {
  q: string;
  from: string;
  to: string;
}

export const EMPTY_HISTORY_SEARCH: IssueHistorySearch = { q: '', from: '', to: '' };

/** 처리 이력 한 쪽의 건수와 출고일시 정렬(omf-all-around#395) — 서버가 정렬해 쪽을 넘겨도 순서가 이어진다. */
export interface IssueHistoryView {
  size: number;
  issuedAtOrder: 'desc' | 'asc';
}

export const DEFAULT_HISTORY_VIEW: IssueHistoryView = { size: PAGE_SIZE, issuedAtOrder: 'desc' };

export interface IssueHistoryResult {
  items: IssueRow[];
  page: PageMeta;
}

/**
 * 판정마다 「살아 있는 폐기 요청이 있는가」(`disposalRequested`) — 반려 전표를 다시 요청할 수 있는지 가른다(omf-all-around#395).
 * 참이면 같은 판정으로 이미 다시 요청한 것이다(반려된 전표는 빼고 센다 · 계약). 못 읽었거나 읽는 중이면 `null`.
 */
export const useDecisionsRequested = (
  decisionIds: readonly number[],
): { requestedOf: (id: number) => boolean | null; refetch: () => void } => {
  const { client } = useApiClient();
  const ids = [...new Set(decisionIds)];

  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['product-disposal-request', 'decision', id] as const,
      queryFn: () =>
        runRequest(() =>
          client.GET('/quality/disposition-decisions/{dispositionDecisionId}', {
            params: { path: { dispositionDecisionId: id } },
          }),
        ),
    })),
  });

  const byId = new Map<number, boolean | null>();
  ids.forEach((id, index) => {
    const data = results[index]?.data;
    byId.set(id, data === undefined ? null : data.disposalRequested === true);
  });

  return {
    requestedOf: (id) => byId.get(id) ?? null,
    refetch: () => {
      for (const result of results) void result.refetch();
    },
  };
};

/**
 * 「처리 이력」 — **처분 판정에서 올린 폐기 출고들.**
 *
 * ⭐ **원천 문서 유형과 메뉴 범위로 좁힌다**(omf-all-around#375) — 목록 질의에 그 두 축이 생겼다. 그래서 자재 폐기
 * (`W-01-06`)가 만든 기타출고가 더 섞이지 않고, 자재 / 제품 재고 관리의 폐기 처리가 제 범위의 품목이 담긴 전표만 본다.
 *
 * ⚠ **화면이 응답을 거르지 않는다**(L-11) — 쪽 단위 목록을 화면에서 거르면 「이 쪽에서 걸러낸
 * 것」이 되고 총 건수와 어긋난다. 좁히는 일은 질의가 한다.
 */
export const useIssueHistory = (
  page: number,
  itemTypeCodes: readonly string[] | undefined,
  search: IssueHistorySearch = EMPTY_HISTORY_SEARCH,
  view: IssueHistoryView = DEFAULT_HISTORY_VIEW,
): UseQueryResult<IssueHistoryResult> => {
  const { client } = useApiClient();
  const q = search.q.trim();

  return useQuery({
    queryKey: disposalRequestKeys.history(page, itemTypeCodes, search, view),
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/logistics/goods-issues', {
          params: {
            query: {
              issueTypeCode: ISSUE_TYPE_OTHER,
              sourceDocumentTypeCode: SOURCE_DOCUMENT_TYPE_CODE,
              ...(itemTypeCodes === undefined ? {} : { itemTypeCode: [...itemTypeCodes] }),
              /* 전표 번호 · 출고 기간 검색(omf-all-around#395) — 기간은 날짜(YYYY-MM-DD)로만 받는다. */
              ...(q === '' ? {} : { q }),
              ...(search.from === '' ? {} : { issuedAtFrom: search.from }),
              ...(search.to === '' ? {} : { issuedAtTo: search.to }),
              sort: `issuedAt,${view.issuedAtOrder}` as const,
              page,
              size: view.size,
            },
          },
        }),
      );

      return { items: data.items.map(toIssueRow), page: data.page };
    },
  });
};

/**
 * 고른 전표의 **결재 진행.**
 *
 * ⭐ **전표가 요청 번호를 싣는다**(통지 `#674`) — `approvalRequestId` 로 바로 상세를 부른다.
 * 역조회(`?targetTypeCode=&targetId=`)를 쓰지 않는 이유가 이것이다: 한 번에 닿는 길이 있다.
 *
 * ⛔ **번호가 없으면 부르지 않는다** — 상신하지 않은 전표다. 「결재가 없다」와 「못 물었다」를
 * 가르려면 조회를 아예 열지 않아야 한다.
 */
/**
 * 결재 상태는 결재함(다른 화면)에서 바뀐다 — 앱 기본(30초)만큼 묵혀 두면 결재함에서 승인하고 바로 돌아왔을 때 「승인 대기」로
 * 남아 [기타출고 처리]가 서지 않는다(omf-all-around#395 실검증). 화면이나 팝업을 열 때마다 새로 읽는다.
 */
const APPROVAL_STALE_TIME = 0;

export const useApprovalDetail = (
  approvalRequestId: number | null,
): UseQueryResult<ApprovalRequestDetail> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: disposalRequestKeys.approval(approvalRequestId ?? 0),
    enabled: approvalRequestId !== null,
    staleTime: APPROVAL_STALE_TIME,
    queryFn: () =>
      runRequest(() =>
        client.GET('/app/approval-requests/{approvalRequestId}', {
          params: { path: { approvalRequestId: approvalRequestId ?? 0 } },
        }),
      ),
  });
};

/*
 * ⚠ **`unavailable`(물어보지 못했다) 상태를 두지 않는다.** 승인 유형 값이 없어 조회 자체를
 * 막던 시절의 상태였는데, 통지 `#674` 로 축이 닫히며 사라졌다. 도달하지 못하는 갈래를 남겨
 * 두면 **시험이 덮지 못하는 화면 상태**가 생긴다.
 */
export type RouteState =
  { kind: 'pending' } | { kind: 'missing' } | { kind: 'failed' } | { kind: 'found' };

/**
 * 결재선 확인 — **상신할 곳이 있는가.**
 *
 * ⭐ **조회가 열렸다**(통지 `#674`) — 승인 유형이 `enum` 으로 닫히면서 축이 생겼다. 한때 값이
 * 없어 조회 자체를 막아 두었는데, 그 갈래는 이제 없다.
 *
 * ⚠ **이 조회는 「폐기 결재선이 하나라도 있는가」까지만 답한다.** 서버가 실제로 고를 결재선은
 * 전표의 `reasonCode` 와 사업부 축으로 파생하므로(공유계약 G-31), 여기서 「있다」가 나와도
 * 상신이 400(`ROUTE_NOT_FOUND`)일 수 있다. 그 자리는 §6 의 400 처리가 받는다 — **여기서
 * 「승인 요청」 버튼을 여는 근거**로만 쓰고 「상신이 성공한다」로 읽지 않는다.
 */
export const useApprovalRoute = (): RouteState => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: disposalRequestKeys.route(),
    queryFn: () =>
      runRequest(() =>
        client.GET('/app/approval-routes', {
          params: { query: { approvalTypeCode: ROUTE_LOOKUP_APPROVAL_TYPE } },
        }),
      ),
  });

  if (query.isPending) return { kind: 'pending' };
  if (query.isError) return { kind: 'failed' };

  const [route] = query.data?.items ?? [];
  /* ⚠ 단계 수는 목록 응답에 없다 — 「몇 단계인가」를 지어내지 않고 «있다»까지만 말한다. */
  return route === undefined ? { kind: 'missing' } : { kind: 'found' };
};

/**
 * 보이는 전표마다의 결재 상태(omf-all-around#395 · 명세 6장) — 출고 목록에는 결재 요청 번호만 있다.
 * 결재 진행 구획과 같은 키를 써서 고른 전표의 결재 진행이 다시 부르지 않는다.
 */
export const useApprovalStatuses = (
  approvalRequestIds: readonly number[],
): { statusOf: (id: number) => ApprovalStatusQuery; refetch: () => void } => {
  const { client } = useApiClient();
  const ids = [...new Set(approvalRequestIds)];

  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: disposalRequestKeys.approval(id),
      staleTime: APPROVAL_STALE_TIME,
      queryFn: () =>
        runRequest(() =>
          client.GET('/app/approval-requests/{approvalRequestId}', {
            params: { path: { approvalRequestId: id } },
          }),
        ),
    })),
  });

  const byId = new Map<number, ApprovalStatusQuery>();
  ids.forEach((id, index) => {
    const result = results[index];
    byId.set(
      id,
      result === undefined || result.isPending
        ? { kind: 'pending' }
        : result.isError || result.data === undefined
          ? { kind: 'failed' }
          : { kind: 'loaded', statusCode: result.data.request.statusCode },
    );
  });

  return {
    statusOf: (id) => byId.get(id) ?? { kind: 'pending' },
    refetch: () => {
      for (const result of results) if (result.isError) void result.refetch();
    },
  };
};

/**
 * 보이는 전표마다의 줄 — 「폐기」 탭의 LOT · 위치 · 수량 칸. 전기 잠금 토큰을 앉히는 상세 경로와 같은 키다.
 */
export const useIssueLines = (
  goodsIssueIds: readonly number[],
): { linesOf: (id: number) => GoodsIssueLine[] | null; isError: boolean } => {
  const { client } = useApiClient();

  const results = useQueries({
    queries: goodsIssueIds.map((id) => ({
      queryKey: disposalRequestKeys.detail(id),
      queryFn: () =>
        runRequest(() =>
          client.GET('/logistics/goods-issues/{goodsIssueId}', {
            params: { path: { goodsIssueId: id } },
          }),
        ),
    })),
  });

  const byId = new Map<number, GoodsIssueLine[] | null>();
  goodsIssueIds.forEach((id, index) => {
    byId.set(id, results[index]?.data?.lines ?? null);
  });

  return {
    linesOf: (id) => byId.get(id) ?? null,
    isError: results.some((result) => result.isError),
  };
};

/** 전표 여럿을 하나로 합친다 — 같은 전표는 한 줄, 서버와 같은 순서(출고일 최신 → 전표 식별자 큰 것). */
export const mergeIssues = (lists: readonly (readonly IssueRow[])[]): IssueRow[] => {
  const byId = new Map<number, IssueRow>();
  for (const list of lists) for (const row of list) byId.set(row.goodsIssueId, row);

  return [...byId.values()].sort((a, b) =>
    a.issuedAt === b.issuedAt ? b.goodsIssueId - a.goodsIssueId : a.issuedAt < b.issuedAt ? 1 : -1,
  );
};

export interface LotIssuesResult {
  rows: IssueRow[];
  isPending: boolean;
  isError: boolean;
  refetch: () => void;
}

/**
 * LOT 들이 줄에 담긴 폐기 전표(omf-all-around#395 · 명세 4장) — 출고 목록의 LOT 조건은 전표 상태를 거르지 않아 반려 ·
 * 출고 완료도 나온다. LOT 마다 따로 부르고 전표 식별자로 합친다.
 */
export const useLotIssues = (
  lotIds: readonly number[],
  itemTypeCodes: readonly string[] | undefined,
): LotIssuesResult => {
  const { client } = useApiClient();

  const results = useQueries({
    queries: lotIds.map((lotId) => ({
      queryKey: disposalRequestKeys.lotIssues(lotId, itemTypeCodes),
      queryFn: async (): Promise<IssueRow[]> => {
        const data = await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/logistics/goods-issues', {
              params: {
                query: {
                  issueTypeCode: ISSUE_TYPE_OTHER,
                  sourceDocumentTypeCode: SOURCE_DOCUMENT_TYPE_CODE,
                  ...(itemTypeCodes === undefined ? {} : { itemTypeCode: [...itemTypeCodes] }),
                  lotId,
                  page,
                  size,
                },
              },
            }),
          ),
        );

        return data.items.map(toIssueRow);
      },
    })),
  });

  /* 받은 값이 바뀔 때만 합친다 — 매번 새 배열이면 고름 정리 · 정렬이 렌더마다 다시 돈다(리뷰 #1874). */
  const stamp = results.map((result) => result.dataUpdatedAt).join(',');
  const rows = useMemo(() => mergeIssues(results.map((result) => result.data ?? [])), [stamp]);

  return {
    rows,
    isPending: results.some((result) => result.isPending),
    isError: results.some((result) => result.isError),
    refetch: () => {
      for (const result of results) void result.refetch();
    },
  };
};

/**
 * 창고 · 품목의 폐기 판정이 가리키는 LOT(처리 상태 무관 · 명세 4장) — 품목별 · 위치별 「폐기」 탭이 이 LOT 으로 전표를 찾는다.
 * 판정 목록의 창고 조건은 보유 0 이 된 잔액 줄도 보므로 전량 출고한 LOT 도 남는다(명세 6장).
 */
export const useScrapDecisionLots = (
  target: { warehouseId: number; itemId: number } | null,
  itemTypeCodes: readonly string[] | undefined,
): UseQueryResult<number[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: disposalRequestKeys.scrapLots(
      target?.warehouseId ?? 0,
      target?.itemId ?? 0,
      itemTypeCodes,
    ),
    enabled: target !== null,
    queryFn: async () => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/quality/disposition-decisions', {
            params: {
              query: {
                warehouseId: target?.warehouseId ?? 0,
                itemId: target?.itemId ?? 0,
                dispositionTypeCode: DISPOSAL_DISPOSITION_TYPE,
                ...(itemTypeCodes === undefined ? {} : { itemTypeCode: [...itemTypeCodes] }),
                page,
                size,
              },
            },
          }),
        ),
      );

      return [
        ...new Set(
          data.items.map((item) => item.lotId).filter((id): id is number => typeof id === 'number'),
        ),
      ];
    },
  });
};

/**
 * 고른 줄 · LOT 의 출고 전(등록) 폐기 전표(성능 점검 상-3) — 정보 탭 [기타출고 처리] · [재상신]이 볼 것은 등록 상태 전표뿐이다.
 * 전에는 창고 · 품목의 폐기 판정이 가리킨 LOT 마다 출고 목록을 끝까지 받아(반려 · 전기 완료 포함) 줄 하나 고를 때 폐기 LOT 수만큼
 * 요청했다. 이제는 그 창고의 등록 상태 폐기 전표를 한 번 받고, 그 품목의 폐기 판정에서 나온 전표(원천 문서 = 판정)만 남긴다.
 * LOT 하나면 그 LOT 의 등록 상태 전표만 받는다. 「폐기」 탭(이력)은 종전대로 `useLotIssues` 로 모두 본다.
 */
export const useOpenDisposalIssues = (
  target: OpenIssueTarget | null,
  itemTypeCodes: readonly string[] | undefined,
): LotIssuesResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: disposalRequestKeys.openIssues(target, itemTypeCodes),
    enabled: target !== null,
    queryFn: async (): Promise<IssueRow[]> => {
      if (target === null) return [];
      const issueQuery = {
        issueTypeCode: ISSUE_TYPE_OTHER,
        sourceDocumentTypeCode: SOURCE_DOCUMENT_TYPE_CODE,
        statusCode: ISSUE_STATUS_REGISTERED,
        ...(itemTypeCodes === undefined ? {} : { itemTypeCode: [...itemTypeCodes] }),
        ...(target.kind === 'lot'
          ? { lotId: target.lotId }
          : { sourceWarehouseId: target.warehouseId }),
      };
      const issues = fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/logistics/goods-issues', {
            params: { query: { ...issueQuery, page, size } },
          }),
        ),
      );
      if (target.kind === 'lot') return mergeIssues([(await issues).items.map(toIssueRow)]);

      const decisions = fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/quality/disposition-decisions', {
            params: {
              query: {
                warehouseId: target.warehouseId,
                itemId: target.itemId,
                dispositionTypeCode: DISPOSAL_DISPOSITION_TYPE,
                ...(itemTypeCodes === undefined ? {} : { itemTypeCode: [...itemTypeCodes] }),
                page,
                size,
              },
            },
          }),
        ),
      );
      const [issueList, decisionList] = await Promise.all([issues, decisions]);
      const decisionIds = new Set(decisionList.items.map((item) => item.dispositionDecisionId));

      return mergeIssues([
        issueList.items.map(toIssueRow).filter((row) => decisionIds.has(row.sourceDocumentId)),
      ]);
    },
  });

  return {
    rows: query.data ?? NO_ISSUES,
    isPending: query.isPending,
    isError: query.isError,
    refetch: () => {
      void query.refetch();
    },
  };
};

const NO_ISSUES: IssueRow[] = [];
