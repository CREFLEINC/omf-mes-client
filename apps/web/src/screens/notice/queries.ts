import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { requireIfMatch, useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import type { NoticeFilters } from './filters';
import {
  toAckView,
  toNoticeView,
  type AckListResult,
  type NoticeListResult,
  type NoticeView,
} from './types';

type Notice = components['schemas']['Notice'];
type NoticeCreate = components['schemas']['NoticeCreate'];

export const PAGE_SIZE = 100;

export const noticeKeys = {
  all: ['notice'] as const,
  list: (filters: NoticeFilters, size: number | null = null) =>
    [
      'notice',
      'list',
      filters.q,
      filters.statusCode,
      filters.scopeCode,
      filters.activeOnly,
      filters.unacknowledgedByMe,
      filters.overlapFrom,
      filters.overlapTo,
      filters.page,
      size,
    ] as const,
  detail: (noticeId: number | null) => ['notice', 'detail', noticeId ?? 0] as const,
  unacknowledged: (noticeId: number | null) => ['notice', 'unacknowledged', noticeId ?? 0] as const,
  acks: (noticeId: number | null, pendingOnly: boolean) =>
    ['notice', 'acks', noticeId ?? 0, pendingOnly] as const,
};

export const noticeDetailPath = (noticeId: number): string => `/app/notices/${String(noticeId)}`;

type StatusQuery = components['schemas']['Notice']['statusCode'];
type ScopeQuery = components['schemas']['Notice']['scopeCode'];

export const useNotices = (
  filters: NoticeFilters,
  size: number | null = null,
): UseQueryResult<NoticeListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: noticeKeys.list(filters, size),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/notices', {
          params: {
            query: {
              ...(filters.q === '' ? {} : { q: filters.q }),
              ...(filters.statusCode === ''
                ? {}
                : { statusCode: filters.statusCode as StatusQuery }),
              ...(filters.scopeCode === '' ? {} : { scopeCode: filters.scopeCode as ScopeQuery }),
              ...(filters.activeOnly ? { activeOnly: true } : {}),
              ...(filters.unacknowledgedByMe ? { unacknowledgedByMe: true } : {}),
              ...(filters.overlapFrom === '' ? {} : { overlapFrom: filters.overlapFrom }),
              ...(filters.overlapTo === '' ? {} : { overlapTo: filters.overlapTo }),
              page: filters.page,
              size: size ?? PAGE_SIZE,
            },
          },
          signal,
        }),
      ).then((data) => ({
        items: data.items.map(toNoticeView),
        page: data.page,
      })),
  });
};

export const useNoticeDetail = (noticeId: number | null): UseQueryResult<NoticeView> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: noticeKeys.detail(noticeId),
    enabled: noticeId !== null,
    queryFn: ({ signal }) => {
      if (noticeId === null) throw new Error('공지를 고르기 전에는 상세를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/app/notices/{noticeId}', { params: { path: { noticeId } }, signal }),
      ).then(toNoticeView);
    },
  });
};

export const useAcknowledgements = (
  noticeId: number | null,
  enabled: boolean,
  pendingOnly: boolean,
): UseQueryResult<AckListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: noticeKeys.acks(noticeId, pendingOnly),
    enabled: enabled && noticeId !== null,
    queryFn: ({ signal }) => {
      if (noticeId === null) throw new Error('공지를 고르기 전에는 확인 현황을 조회하지 않습니다.');

      return fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/app/notices/{noticeId}/acknowledgements', {
            params: {
              path: { noticeId },
              query: { ...(pendingOnly ? { pendingOnly: true } : {}), page, size },
            },
            signal,
          }),
        ),
      ).then((data) => ({
        items: data.items.map(toAckView),
        page: data.page,
      }));
    },
  });
};

const UNACKNOWLEDGED_PROBE_SIZE = 100;

export const useUnacknowledgedByMe = (notice: NoticeView | null): UseQueryResult<boolean> => {
  const { client } = useApiClient();
  const noticeId = notice?.noticeId ?? null;

  return useQuery({
    queryKey: noticeKeys.unacknowledged(noticeId),
    enabled: notice !== null && notice.statusCode === 'PUBLISHED',
    queryFn: ({ signal }) => {
      if (notice === null) throw new Error('공지를 고르기 전에는 확인 여부를 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/app/notices', {
          params: {
            query: {
              unacknowledgedByMe: true,
              q: notice.title,
              page: 1,
              size: UNACKNOWLEDGED_PROBE_SIZE,
            },
          },
          signal,
        }),
      ).then((data) => data.items.some((item) => item.noticeId === notice.noticeId));
    },
  });
};

const KNOWN_FIELDS = [
  'title',
  'body',
  'startDate',
  'endDate',
  'scopeCode',
  'targetWorkOrderId',
] as const;

export const useNoticeCreate = (
  onSuccess: (created: NoticeView) => void,
): MasterWriteResult<NoticeCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<NoticeCreate, Notice>({
    request: (body, headers) =>
      client.POST('/app/notices', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [noticeKeys.all],
    knownFields: KNOWN_FIELDS,
    keyLifetime: 'per-attempt',
    onSuccess: (data) => {
      onSuccess(toNoticeView(data));
    },
  });
};

export const useNoticeUpdate = (
  noticeId: number | null,
  onSuccess: () => void,
): MasterWriteResult<NoticeCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<NoticeCreate, Notice>({
    request: (body, headers) =>
      client.PUT('/app/notices/{noticeId}', {
        params: {
          path: { noticeId: noticeId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body,
      }),
    etagPath: noticeId === null ? null : noticeDetailPath(noticeId),
    invalidateKeys: [noticeKeys.all],
    knownFields: KNOWN_FIELDS,
    keyLifetime: 'per-attempt',
    onSuccess,
  });
};

export const useNoticePublish = (
  noticeId: number | null,
  onSuccess: () => void,
): MasterWriteResult<Record<string, never>> => {
  const { client } = useApiClient();

  return useMasterWrite<Record<string, never>, Notice>({
    request: (_body, headers) =>
      client.POST('/app/notices/{noticeId}:publish', {
        params: {
          path: { noticeId: noticeId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
      }),
    etagPath: noticeId === null ? null : noticeDetailPath(noticeId),
    invalidateKeys: [noticeKeys.all],
    knownFields: [],
    keyLifetime: 'per-attempt',
    onSuccess,
  });
};

export const useNoticeClose = (
  noticeId: number | null,
  onSuccess: () => void,
): MasterWriteResult<Record<string, never>> => {
  const { client } = useApiClient();

  return useMasterWrite<Record<string, never>, Notice>({
    request: (_body, headers) =>
      client.POST('/app/notices/{noticeId}:close', {
        params: {
          path: { noticeId: noticeId ?? 0 },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
      }),
    etagPath: noticeId === null ? null : noticeDetailPath(noticeId),
    invalidateKeys: [noticeKeys.all],
    knownFields: [],
    keyLifetime: 'per-attempt',
    onSuccess,
  });
};

export const useAcknowledge = (
  noticeId: number | null,
  onSuccess: () => void,
): MasterWriteResult<Record<string, never>> => {
  const { client } = useApiClient();

  return useMasterWrite<Record<string, never>, undefined>({
    request: (_body, headers) =>
      client.POST('/app/notices/{noticeId}:acknowledge', {
        params: {
          path: { noticeId: noticeId ?? 0 },
          header: { 'Idempotency-Key': headers['Idempotency-Key'] },
        },
      }),
    etagPath: null,
    invalidateKeys: [noticeKeys.all],
    knownFields: [],
    keyLifetime: 'per-attempt',
    onSuccess,
  });
};
