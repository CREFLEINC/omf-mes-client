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

const PAGE_SIZE = 100;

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

export const useDisposalPartners = (): UseQueryResult<DisposalPartner[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: disposalRequestKeys.partners(),
    queryFn: async () => {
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
    queryFn: () =>
      runRequest(() =>
        client.GET('/logistics/goods-issues/{goodsIssueId}', {
          params: { path: { goodsIssueId: goodsIssueId ?? 0 } },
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

export type RouteState =
  { kind: 'pending' } | { kind: 'missing' } | { kind: 'failed' } | { kind: 'found' };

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
  return route === undefined ? { kind: 'missing' } : { kind: 'found' };
};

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
