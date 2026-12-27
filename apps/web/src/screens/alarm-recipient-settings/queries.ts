import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages, type AllPagesResult } from '../../patterns/fetch-all-pages';
import { requireIfMatch, useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import type {
  Candidate,
  Department,
  NotificationEvent,
  Setting,
  SettingReplace,
  SettingSummary,
} from './types';

export const settingPath = (departmentId: number, eventCode: string): string =>
  `/app/notification-settings/${String(departmentId)}/${encodeURIComponent(eventCode)}`;

export const alarmRecipientKeys = {
  all: ['alarm-recipient-settings'] as const,
  events: ['alarm-recipient-settings', 'events'] as const,
  departments: ['alarm-recipient-settings', 'departments'] as const,
  summary: (departmentId: number | null) =>
    ['alarm-recipient-settings', 'summary', departmentId ?? 0] as const,
  detail: (departmentId: number | null, eventCode: string | null) =>
    ['alarm-recipient-settings', 'detail', departmentId ?? 0, eventCode ?? ''] as const,
  candidates: (keyword: string) => ['alarm-recipient-settings', 'candidates', keyword] as const,
};

export const useEvents = (): UseQueryResult<NotificationEvent[]> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: alarmRecipientKeys.events,
    queryFn: async ({ signal }) =>
      (await runRequest(() => client.GET('/app/notification-events', { signal }))).items,
  });
};

export const useDepartments = (): UseQueryResult<{ items: Department[]; truncated: boolean }> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: alarmRecipientKeys.departments,
    queryFn: async ({ signal }) => {
      const response = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/departments', {
            params: { query: { includeInactive: false, page, size } },
            signal,
          }),
        ),
      );
      return { items: response.items, truncated: response.page.total > response.items.length };
    },
  });
};

export const useSettingSummary = (departmentId: number | null): UseQueryResult<SettingSummary> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: alarmRecipientKeys.summary(departmentId),
    enabled: departmentId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/notification-settings', {
          params: { query: { departmentId: departmentId ?? 0 } },
          signal,
        }),
      ),
  });
};

export const useSettingDetail = (
  departmentId: number | null,
  eventCode: string | null,
): UseQueryResult<Setting> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: alarmRecipientKeys.detail(departmentId, eventCode),
    enabled: departmentId !== null && eventCode !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/app/notification-settings/{departmentId}/{eventCode}', {
          params: { path: { departmentId: departmentId ?? 0, eventCode: eventCode ?? '' } },
          signal,
        }),
      ),
  });
};

export const useRecipientCandidates = (
  keyword: string,
  enabled: boolean,
): UseQueryResult<AllPagesResult<Candidate>> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: alarmRecipientKeys.candidates(keyword),
    enabled,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/app/notification-settings/recipient-candidates', {
            params: { query: { ...(keyword === '' ? {} : { keyword }), page, size } },
            signal,
          }),
        ),
      ),
  });
};

export const useReplaceSetting = (
  departmentId: number | null,
  eventCode: string | null,
  onSuccess: (data: Setting) => void,
): MasterWriteResult<SettingReplace> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: (body, headers) =>
      client.PUT('/app/notification-settings/{departmentId}/{eventCode}', {
        params: {
          path: { departmentId: departmentId ?? 0, eventCode: eventCode ?? '' },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': requireIfMatch(headers),
          },
        },
        body,
      }),
    etagPath:
      departmentId === null || eventCode === null ? null : settingPath(departmentId, eventCode),
    invalidateKeys: [alarmRecipientKeys.summary(departmentId)],
    knownFields: [],
    onSuccess,
  });
};
