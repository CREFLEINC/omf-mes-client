import type { ApiClient, components } from '@omf-mes/api-client';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { LotFilters } from './filters';
import { lotStatusKeys } from './query-keys';
import {
  toLotHistoryBounds,
  toLotHoldListQuery,
  toLotStatusListQuery,
  toLotStatusSummaryQuery,
  type LotHoldEventQuery,
  type LotStatusEventQuery,
} from './request-queries';
import { mergeTimeline, type LotTimelineEntry } from './timeline';
import {
  toLotHoldEventView,
  toLotStatusEventView,
  toLotHoldView,
  toLotDetailView,
  toLotStatusRow,
  toLotStatusSummaryView,
  type LotHoldEventView,
  type LotStatusEventView,
  type LotHoldView,
  type LotDetailView,
  type LotStatusRow,
  type LotStatusSummaryView,
} from './types';

type Client = ApiClient['client'];
type PageMeta = components['schemas']['PageMeta'];
type AppUser = components['schemas']['AppUser'];

export interface LotStatusListResult {
  rows: readonly LotStatusRow[];
  page: PageMeta;
}

export interface LotHoldListResult {
  rows: readonly LotHoldView[];
  page: PageMeta;
}

export interface LotTimelineResult {
  entries: readonly LotTimelineEntry[];
  isTruncated: boolean;
}

export interface LotActorListResult {
  items: readonly AppUser[];
  page: PageMeta;
}

export const useLotActorOptions = (enabled: boolean): UseQueryResult<LotActorListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: lotStatusKeys.actors,
    enabled,
    queryFn: () =>
      runRequest(() =>
        client.GET('/app/users', { params: { query: { includeInactive: true, size: 200 } } }),
      ),
  });
};

export const useLotDetail = (lotId: number | null): UseQueryResult<LotDetailView> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: lotStatusKeys.detail(lotId),
    enabled: lotId !== null,
    queryFn: async () => {
      if (lotId === null) throw new Error('LOT을 고르기 전에는 상세를 조회하지 않습니다.');
      const data = await runRequest(() =>
        client.GET('/trace/lots/{lotId}', { params: { path: { lotId } } }),
      );
      return toLotDetailView(data);
    },
  });
};

export const useWorkOrderNo = (workOrderId: number | null): UseQueryResult<string> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: lotStatusKeys.workOrder(workOrderId),
    enabled: workOrderId !== null,
    queryFn: async () => {
      if (workOrderId === null) throw new Error('W/O 를 모르면 조회하지 않습니다.');
      const data = await runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}', {
          params: { path: { workOrderId } },
        }),
      );
      return data.workOrderNo;
    },
  });
};

const fetchLotStatuses = async (
  client: Client,
  query: NonNullable<ReturnType<typeof toLotStatusListQuery>>,
): Promise<LotStatusListResult> => {
  const data = await runRequest(() => client.GET('/quality/lot-statuses', { params: { query } }));

  return { rows: data.items.map(toLotStatusRow), page: data.page };
};

export const useLotStatusList = (
  filters: LotFilters,
  page: number,
  size: number,
): UseQueryResult<LotStatusListResult> => {
  const { client } = useApiClient();
  const query = toLotStatusListQuery(filters, page, size);

  return useQuery({
    queryKey: lotStatusKeys.list(filters, page, size),
    enabled: query !== null,
    placeholderData: keepPreviousData,
    queryFn: () => {
      if (query === null) throw new Error('LOT 유형을 고르기 전에는 목록을 조회하지 않습니다.');
      return fetchLotStatuses(client, query);
    },
  });
};

const fetchLotStatusSummary = async (
  client: Client,
  query: NonNullable<ReturnType<typeof toLotStatusSummaryQuery>>,
): Promise<LotStatusSummaryView> => {
  const data = await runRequest(() =>
    client.GET('/quality/lot-status-summary', { params: { query } }),
  );

  return toLotStatusSummaryView(data);
};

export const useLotStatusSummary = (filters: LotFilters): UseQueryResult<LotStatusSummaryView> => {
  const { client } = useApiClient();
  const query = toLotStatusSummaryQuery(filters);

  return useQuery({
    queryKey: lotStatusKeys.summary(filters),
    enabled: query !== null,
    queryFn: () => {
      if (query === null) throw new Error('LOT 유형을 고르기 전에는 요약을 조회하지 않습니다.');
      return fetchLotStatusSummary(client, query);
    },
  });
};

const fetchLotHolds = async (
  client: Client,
  query: NonNullable<ReturnType<typeof toLotHoldListQuery>>,
): Promise<LotHoldListResult> => {
  const data = await runRequest(() => client.GET('/quality/lot-holds', { params: { query } }));

  return { rows: data.items.map(toLotHoldView), page: data.page };
};

export const useLotHolds = (
  lotId: number | null,
  page = 1,
  size?: number,
): UseQueryResult<LotHoldListResult> => {
  const { client } = useApiClient();
  const query = toLotHoldListQuery(lotId, page, size);

  return useQuery({
    queryKey: [...lotStatusKeys.holds(lotId, page), size ?? null],
    enabled: query !== null,
    placeholderData: keepPreviousData,
    queryFn: () => {
      if (query === null) throw new Error('LOT을 고르기 전에는 보류 문서를 조회하지 않습니다.');
      return fetchLotHolds(client, query);
    },
  });
};

const HOLD_EVENT_PAGE_SIZE = 200;
const HOLD_EVENT_MAX_PAGES = 10;

const fetchAllHoldEvents = async (
  client: Client,
  query: LotHoldEventQuery,
): Promise<{ rows: LotHoldEventView[]; isTruncated: boolean }> => {
  const rows: LotHoldEventView[] = [];

  for (let page = 1; page <= HOLD_EVENT_MAX_PAGES; page += 1) {
    const data = await runRequest(() =>
      client.GET('/quality/lot-hold-events', {
        params: { query: { ...query, page, size: HOLD_EVENT_PAGE_SIZE } },
      }),
    );
    rows.push(...data.items.map(toLotHoldEventView));
    if (data.items.length === 0 || rows.length >= data.page.total) {
      return { rows, isTruncated: false };
    }
  }

  return { rows, isTruncated: true };
};

const fetchStatusEvents = async (
  client: Client,
  query: LotStatusEventQuery,
): Promise<LotStatusEventView[]> => {
  const data = await runRequest(() =>
    client.GET('/trace/lot-status-events', { params: { query } }),
  );
  return data.items.map(toLotStatusEventView);
};

export const useLotTimeline = (lotId: number): UseQueryResult<LotTimelineResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: lotStatusKeys.lotTimeline(lotId),
    queryFn: async () => {
      const bounds = toLotHistoryBounds(new Date());
      const [holds, statuses] = await Promise.all([
        fetchAllHoldEvents(client, { ...bounds, lotId, sort: 'occurredDesc' }),
        fetchStatusEvents(client, { ...bounds, lotId }),
      ]);
      return { entries: mergeTimeline(holds.rows, statuses), isTruncated: holds.isTruncated };
    },
  });
};

export type WipHistoryRow = components['schemas']['WipHistoryRow'];
export type WipHistoryListResponse = components['schemas']['WipHistoryListResponse'];

export const useWipHistory = (
  lotId: number,
  page: number,
  size: number,
): UseQueryResult<WipHistoryListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...lotStatusKeys.wipHistory(lotId, page), size],
    placeholderData: keepPreviousData,
    queryFn: () =>
      runRequest(() =>
        client.GET('/trace/lots/{lotId}/wip-history', {
          params: { path: { lotId }, query: { page, size } },
        }),
      ),
  });
};
