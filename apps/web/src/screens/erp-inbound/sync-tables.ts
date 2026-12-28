import type { ChipStatus } from '@crefle/web-ui';
import type { components, paths } from '@omf-mes/api-client';
import { activeLocale, messages } from '@omf-mes/i18n';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { formatDateTime } from '../integration-sync/message-status';

const t = messages.erpInbound;

export const SYNC_RESULT = { succeeded: 'SUCCEEDED', failed: 'FAILED' } as const;

type ErpSyncTableStatus = components['schemas']['ErpSyncTableStatus'];

export type SyncTableStatus = Omit<ErpSyncTableStatus, 'lastStatusCode'> & {
  lastStatusCode: NonNullable<ErpSyncTableStatus['lastStatusCode']> | (string & {}) | null;
};

export type SyncTablesResult = Omit<components['schemas']['ErpSyncStatus'], 'items'> & {
  items: SyncTableStatus[];
};

export type SyncRunAccepted =
  paths['/integration/erp-sync/tables/{interfaceCode}:run']['post']['responses'][202]['content']['application/json'];

export const SYNC_POLL_MS = 3000;

/** 수신 항목 이름 — 서버는 한국어 이름만 주므로 한국어 화면은 서버 이름, 다른 언어는 코드로 문구를 찾는다(omf-all-around#501). */
export const tableNameOf = (item: Pick<SyncTableStatus, 'interfaceCode' | 'name'>): string =>
  activeLocale() === 'ko'
    ? item.name
    : (messages.integrationSync.labels.interfaces[item.interfaceCode] ?? item.name);

export const laneNameOf = (item: Pick<SyncTableStatus, 'laneCode' | 'laneName'>): string =>
  activeLocale() === 'ko'
    ? item.laneName
    : (messages.erpInbound.lanes[item.laneCode] ?? item.laneName);

export const syncTableKeys = {
  all: ['erp-sync-tables'] as const,
};

export const isSyncBusy = (data: SyncTablesResult | undefined): boolean =>
  data?.items.some((item) => item.requestedAt !== null || item.running) ?? false;

export const useSyncTables = (): UseQueryResult<SyncTablesResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: syncTableKeys.all,
    queryFn: ({ signal }) =>
      runRequest(() => client.GET('/integration/erp-sync/tables', { signal })),
    refetchInterval: (query) => (isSyncBusy(query.state.data) ? SYNC_POLL_MS : false),
  });
};

export const useRequestSyncRun = (): UseMutationResult<SyncRunAccepted, Error, string> => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (interfaceCode: string) =>
      runRequest(() =>
        client.POST('/integration/erp-sync/tables/{interfaceCode}:run', {
          params: { path: { interfaceCode } },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: syncTableKeys.all }),
  });
};

export interface SyncStateView {
  tone: ChipStatus;
  label: string;
  note: string | null;
}

export const toSyncStateView = (item: SyncTableStatus): SyncStateView => {
  if (item.running) return { tone: 'info', label: t.state.running, note: null };

  if (item.requestedAt !== null) {
    const at = formatDateTime(item.requestedAt);

    return {
      tone: 'info',
      label: t.state.requested,
      note: at === null ? null : t.requestedAt(at),
    };
  }

  switch (item.lastStatusCode) {
    case null:
      return { tone: 'idle', label: t.state.never, note: null };
    case SYNC_RESULT.succeeded:
      return { tone: 'success', label: t.state.succeeded, note: null };
    case SYNC_RESULT.failed:
      return { tone: 'error', label: t.state.failed, note: item.lastErrorMessage };
    default:
      return { tone: 'idle', label: item.lastStatusCode, note: item.lastErrorMessage };
  }
};

export const isRunFinished = (item: SyncTableStatus, baseline: string | null): boolean =>
  item.requestedAt === null && !item.running && item.lastFinishedAt !== baseline;
