import { getLotGoodsIssues, type components } from '@omf-mes/api-client';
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
import type { DecisionLot } from './decision-lots';
import { ISSUE_STATUS_REGISTERED } from './issue-state';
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

const PAGE_SIZE = 100;
/** 결재는 다른 사람이 다른 화면에서 끝낸다 — 결재 상태가 실린 조회는 묵은 값을 쓰지 않는다. */
export const APPROVAL_STALE_TIME = 0;

export type OpenIssueTarget =
  { kind: 'row'; warehouseId: number; itemId: number } | { kind: 'lot'; lotId: number };

export const disposalRequestKeys = {
  all: ['product-disposal-request'] as const,
  targets: (page: number, itemTypeCodes: readonly string[] | undefined, lotId: number | null) =>
    ['product-disposal-request', 'targets', page, itemTypeCodes, lotId] as const,
  partners: () => ['product-disposal-request', 'partners'] as const,
  route: () => ['product-disposal-request', 'route'] as const,
  placement: (lotId: number) => ['product-disposal-request', 'placement', lotId] as const,
  decisionLots: (nonconformanceId: number) =>
    ['product-disposal-request', 'decision-lots', nonconformanceId] as const,
  history: (
    page: number,
    itemTypeCodes: readonly string[] | undefined,
    search: IssueHistorySearch = EMPTY_HISTORY_SEARCH,
    view: IssueHistoryView = DEFAULT_HISTORY_VIEW,
  ) => ['product-disposal-request', 'history', page, itemTypeCodes, search, view] as const,
  lotIssues: (lotId: number, itemTypeCodes: readonly string[] | undefined) =>
    ['product-disposal-request', 'lot-issues', lotId, itemTypeCodes] as const,
  scrapLots: (warehouseId: number, itemId: number, itemTypeCodes: readonly string[] | undefined) =>
    ['product-disposal-request', 'scrap-lots', warehouseId, itemId, itemTypeCodes] as const,
  openIssues: (target: OpenIssueTarget | null, itemTypeCodes: readonly string[] | undefined) =>
    ['product-disposal-request', 'open-issues', target, itemTypeCodes] as const,
  approval: (id: number) => ['product-disposal-request', 'approval', id] as const,
  detail: (id: number) => ['product-disposal-request', 'detail', id] as const,
};

export interface TargetListResult {
  items: DisposalTarget[];
  page: PageMeta;
}

export const useDisposalTargets = (
  page: number,
  itemTypeCodes: readonly string[] | undefined,
  lotId: number | null,
  enabled: boolean,
): UseQueryResult<TargetListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: disposalRequestKeys.targets(page, itemTypeCodes, lotId),
    enabled,
    queryFn: async ({ signal }) => {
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
          signal,
        }),
      );

      return { items: data.items.map(toDisposalTarget), page: data.page };
    },
  });
};

export const useDisposalPartners = (): UseQueryResult<DisposalPartner[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: disposalRequestKeys.partners(),
    queryFn: async ({ signal }) => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/partners', {
            params: { query: { roleTypeCode: DISPOSAL_PARTNER_ROLE, page, size } },
            signal,
          }),
        ),
      );

      return data.items.map(toDisposalPartner);
    },
  });
};

export const useLotPlacements = (lotIds: readonly number[]): PlacementLookup => {
  const { client } = useApiClient();

  const results = useQueries({
    queries: lotIds.map((lotId) => ({
      queryKey: disposalRequestKeys.placement(lotId),
      queryFn: async ({ signal }): Promise<readonly PlacementEntry[]> => {
        const data = await runRequest(() =>
          client.GET('/inventory/balances', {
            params: { query: { lotId, groupBy: 'LOCATION' as const, page: 1, size: PAGE_SIZE } },
            signal,
          }),
        );

        return data.items.map((item) => ({
          lotId: item.lotId ?? null,
          warehouseId: item.warehouseId ?? null,
          locationId: item.locationId ?? null,
          onHandQty: item.onHandQty,
          inTransitQty: item.inTransitQty,
        }));
      },
    })),
  });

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

export type DecisionLotsQuery =
  { kind: 'pending' } | { kind: 'failed' } | { kind: 'loaded'; lots: readonly DecisionLot[] };

export interface DecisionLotsLookup {
  lotsOf: (nonconformanceId: number) => DecisionLotsQuery;
  refetch: () => void;
}

export const useDecisionLots = (nonconformanceIds: readonly number[]): DecisionLotsLookup => {
  const { client } = useApiClient();
  const ids = [...new Set(nonconformanceIds)];

  const results = useQueries({
    queries: ids.map((nonconformanceId) => ({
      queryKey: disposalRequestKeys.decisionLots(nonconformanceId),
      queryFn: async ({ signal }): Promise<readonly DecisionLot[]> => {
        const data = await runRequest(() =>
          client.GET('/quality/nonconformances/{nonconformanceId}', {
            params: { path: { nonconformanceId } },
            signal,
          }),
        );

        return data.lots.map((lot) => ({
          lotId: lot.lotId,
          lotNo: lot.lotNo ?? null,
          affectedQty: lot.affectedQty,
        }));
      },
    })),
  });

  return {
    lotsOf: (nonconformanceId) => {
      const result = results[ids.indexOf(nonconformanceId)];

      if (result === undefined || result.isPending) return { kind: 'pending' };
      if (result.isError) return { kind: 'failed' };
      return { kind: 'loaded', lots: result.data };
    },
    refetch: () => {
      for (const result of results) void result.refetch();
    },
  };
};

export type PlacementQuery =
  { kind: 'pending' } | { kind: 'failed' } | { kind: 'loaded'; entries: readonly PlacementEntry[] };

export interface PlacementLookup {
  entriesOf: (lotId: number) => PlacementQuery;
  refetch: () => void;
}

export const issueDetailPath = (goodsIssueId: number): string =>
  `/logistics/goods-issues/${String(goodsIssueId)}`;

export const useIssueDetail = (
  goodsIssueId: number | null,
): UseQueryResult<GoodsIssueDetailResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: disposalRequestKeys.detail(goodsIssueId ?? 0),
    enabled: goodsIssueId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/goods-issues/{goodsIssueId}', {
          params: { path: { goodsIssueId: goodsIssueId ?? 0 } },
          signal,
        }),
      ),
  });
};

export interface IssueHistorySearch {
  q: string;
  from: string;
  to: string;
}

export const EMPTY_HISTORY_SEARCH: IssueHistorySearch = { q: '', from: '', to: '' };

export interface IssueHistoryView {
  size: number;
  issuedAtOrder: 'desc' | 'asc';
}

export const DEFAULT_HISTORY_VIEW: IssueHistoryView = { size: PAGE_SIZE, issuedAtOrder: 'desc' };

export interface IssueHistoryResult {
  items: IssueRow[];
  page: PageMeta;
}

export const useDecisionsRequested = (
  decisionIds: readonly number[],
): { requestedOf: (id: number) => boolean | null; refetch: () => void } => {
  const { client } = useApiClient();
  const ids = [...new Set(decisionIds)];

  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['product-disposal-request', 'decision', id] as const,
      queryFn: ({ signal }) =>
        runRequest(() =>
          client.GET('/quality/disposition-decisions/{dispositionDecisionId}', {
            params: { path: { dispositionDecisionId: id } },
            signal,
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
    staleTime: APPROVAL_STALE_TIME,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/logistics/goods-issues', {
          params: {
            query: {
              issueTypeCode: ISSUE_TYPE_OTHER,
              sourceDocumentTypeCode: SOURCE_DOCUMENT_TYPE_CODE,
              ...(itemTypeCodes === undefined ? {} : { itemTypeCode: [...itemTypeCodes] }),
              ...(q === '' ? {} : { q }),
              ...(search.from === '' ? {} : { issuedAtFrom: search.from }),
              ...(search.to === '' ? {} : { issuedAtTo: search.to }),
              withLines: true,
              sort: `issuedAt,${view.issuedAtOrder}` as const,
              page,
              size: view.size,
            },
          },
          signal,
        }),
      );

      return { items: data.items.map(toIssueRow), page: data.page };
    },
  });
};

export const useApprovalDetail = (
  approvalRequestId: number | null,
): UseQueryResult<ApprovalRequestDetail> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: disposalRequestKeys.approval(approvalRequestId ?? 0),
    enabled: approvalRequestId !== null,
    staleTime: APPROVAL_STALE_TIME,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/approval-requests/{approvalRequestId}', {
          params: { path: { approvalRequestId: approvalRequestId ?? 0 } },
          signal,
        }),
      ),
  });
};

export type RouteState =
  { kind: 'pending' } | { kind: 'missing' } | { kind: 'failed' } | { kind: 'found' };

export const useApprovalRoute = (): RouteState => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: disposalRequestKeys.route(),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/approval-routes', {
          params: { query: { approvalTypeCode: ROUTE_LOOKUP_APPROVAL_TYPE } },
          signal,
        }),
      ),
  });

  if (query.isPending) return { kind: 'pending' };
  if (query.isError) return { kind: 'failed' };

  const [route] = query.data?.items ?? [];
  return route === undefined ? { kind: 'missing' } : { kind: 'found' };
};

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

export const useLotIssues = (
  lotIds: readonly number[],
  itemTypeCodes: readonly string[] | undefined,
): LotIssuesResult => {
  const { client } = useApiClient();

  const results = useQueries({
    queries: lotIds.map((lotId) => ({
      queryKey: disposalRequestKeys.lotIssues(lotId, itemTypeCodes),
      staleTime: APPROVAL_STALE_TIME,
      queryFn: async (): Promise<IssueRow[]> =>
        (
          await runRequest(() =>
            getLotGoodsIssues(client, lotId, {
              issueTypeCode: ISSUE_TYPE_OTHER,
              sourceDocumentTypeCode: SOURCE_DOCUMENT_TYPE_CODE,
              ...(itemTypeCodes === undefined ? {} : { itemTypeCode: [...itemTypeCodes] }),
            }),
          )
        ).map(toIssueRow),
    })),
  });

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
    queryFn: async ({ signal }) => {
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
            signal,
          }),
        ),
      );

      const bundles = await Promise.all(
        data.items
          .filter((item) => item.lotId == null)
          .map((item) =>
            runRequest(() =>
              client.GET('/quality/nonconformances/{nonconformanceId}', {
                params: { path: { nonconformanceId: item.nonconformanceId } },
                signal,
              }),
            ),
          ),
      );

      return [
        ...new Set([
          ...data.items
            .map((item) => item.lotId)
            .filter((id): id is number => typeof id === 'number'),
          ...bundles.flatMap((bundle) => bundle.lots.map((lot) => lot.lotId)),
        ]),
      ];
    },
  });
};

export const useOpenDisposalIssues = (
  target: OpenIssueTarget | null,
  itemTypeCodes: readonly string[] | undefined,
): LotIssuesResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: disposalRequestKeys.openIssues(target, itemTypeCodes),
    staleTime: APPROVAL_STALE_TIME,
    enabled: target !== null,
    queryFn: async ({ signal }): Promise<IssueRow[]> => {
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
            params: { query: { ...issueQuery, withLines: true, page, size } },
            signal,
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
            signal,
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
