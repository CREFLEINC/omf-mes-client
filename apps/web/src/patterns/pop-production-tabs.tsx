import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';

import { useOngoingDowntime } from './pop-ongoing-downtime';
import { usePurgeList } from './pop-purge-list';
import { useNow } from './use-now';

import { useApiClient } from './api-context';
import { fetchAllPages } from './fetch-all-pages';
import { usePopIdentity } from './pop-identity';
import { shortItemIds, unfinishedItemIds } from './pop-material-status';
import type { PopScreen } from './pop-screen-catalog';
import { runRequest } from './request';

const t = messages.popChrome.workSteps.tabs;

const formatQty = (value: number): string => value.toLocaleString('ko-KR');

export const PRODUCTION_TAB_PATHS = {
  result: '/pop/production-result',
  input: '/pop/material-input',
  downtime: '/pop/downtime',
} as const;

type TabKey = keyof typeof PRODUCTION_TAB_PATHS | 'purge';

const TAB_ORDER: readonly TabKey[] = ['input', 'result', 'purge', 'downtime'];

export const PURGE_TAB_PARAM = 'purge';

export const isPurgeTab = (pathname: string, search: string): boolean =>
  pathname === PRODUCTION_TAB_PATHS.result &&
  new URLSearchParams(search).get('tab') === PURGE_TAB_PARAM;

export const purgeTabUrl = (workOrderId: number): string =>
  `${PRODUCTION_TAB_PATHS.result}?workOrderId=${String(workOrderId)}&tab=${PURGE_TAB_PARAM}`;

const pathOfTab = (key: TabKey): string =>
  key === 'purge' ? PRODUCTION_TAB_PATHS.result : PRODUCTION_TAB_PATHS[key];

export const isProductionTabPath = (pathname: string, search: string): boolean => {
  if (pathname === PRODUCTION_TAB_PATHS.result || pathname === PRODUCTION_TAB_PATHS.input)
    return true;
  return (
    pathname === PRODUCTION_TAB_PATHS.downtime && new URLSearchParams(search).has('workOrderId')
  );
};

const STALE_MS = 30_000;

export const popWorkStepKeys = {
  all: ['pop-work-steps'] as const,
  workOrder: (workOrderId: number | null) => ['pop-work-steps', 'work-order', workOrderId] as const,
  issuedLots: (workOrderId: number) => ['pop-work-steps', 'issued-lots', workOrderId] as const,
  inputs: (workOrderId: number) => ['pop-work-steps', 'inputs', workOrderId] as const,
};

export const useStepWorkOrderQuery = (workOrderId: number | null) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: popWorkStepKeys.workOrder(workOrderId),
    enabled: workOrderId !== null,
    staleTime: 60_000,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}', {
          params: { path: { workOrderId: workOrderId ?? 0 }, query: { withProgress: true } },
          signal,
        }),
      ),
  });
};

const useResultStatus = (workOrderId: number): string | null => {
  const query = useStepWorkOrderQuery(workOrderId);
  const data = query.data;
  if (data === undefined || typeof data.orderQty !== 'number') return null;
  const good = data.progress?.goodQty ?? 0;
  return `${formatQty(good)} / ${formatQty(data.orderQty)}`;
};

const useInputStatus = (workOrderId: number): { text: string; isShort: boolean } | null => {
  const { client } = useApiClient();
  const isScanManaged = useStepWorkOrderQuery(workOrderId).data?.materialInputManaged !== false;
  const query = useQuery({
    queryKey: popWorkStepKeys.issuedLots(workOrderId),
    staleTime: STALE_MS,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/issued-lots', {
          params: { path: { workOrderId } },
          signal,
        }),
      ),
  });
  const items = query.data?.items ?? [];
  const pendingIssues = query.data?.pendingIssues ?? [];
  const requirements = query.data?.requirements ?? [];
  const inputs = useQuery({
    queryKey: popWorkStepKeys.inputs(workOrderId),
    enabled: isScanManaged && requirements.length > 0,
    staleTime: STALE_MS,
    queryFn: async ({ signal }) => {
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/production/material-consumptions', {
            params: { query: { workOrderId, page, size } },
            signal,
          }),
        ),
      );
      return data.items;
    },
  });
  if (!isScanManaged) return null;
  if (items.length === 0 && pendingIssues.length === 0 && requirements.length === 0) return null;
  if (requirements.length > 0 && inputs.isPending) return null;
  const open = new Set([
    ...unfinishedItemIds(items, pendingIssues),
    ...(inputs.data === undefined ? [] : shortItemIds(requirements, inputs.data)),
  ]).size;
  return { text: open === 0 ? t.inputDone : t.inputOpen(open), isShort: open > 0 };
};

const useDowntimeStatus = (equipmentId: number | null): string | null => {
  const ongoing = useOngoingDowntime(equipmentId);
  const now = useNow();
  const started = ongoing.downtime === null ? null : new Date(ongoing.downtime.startedAt);
  if (started === null || Number.isNaN(started.getTime())) return null;
  const minutes = Math.max(0, Math.floor((now.getTime() - started.getTime()) / 60_000));
  return t.downtimeRunning(minutes);
};

const usePurgeStatus = (workOrderId: number): string | null => {
  const list = usePurgeList(workOrderId);
  const live = (list.data ?? []).filter((row) => row.cancelledAt === null);
  if (live.length === 0) return null;
  const uomIds = new Set(live.map((row) => row.uomId));
  if (uomIds.size > 1) return null;
  return formatQty(live.reduce((sum, row) => sum + row.purgeQty, 0));
};

const tabKeyOf = (pathname: string, search: string): TabKey | null =>
  isPurgeTab(pathname, search)
    ? 'purge'
    : (TAB_ORDER.find((key) => key !== 'purge' && pathOfTab(key) === pathname) ?? null);

export const PopProductionTabs = ({
  workOrderId,
  screens,
  pathname,
  search,
  go,
  trailing,
}: {
  workOrderId: number;
  screens: readonly PopScreen[];
  pathname: string;
  search: string;
  go: (screen: PopScreen) => void;
  trailing?: ReactNode;
}): ReactNode => {
  const navigate = useNavigate();
  const { equipment } = usePopIdentity();
  const result = useResultStatus(workOrderId);
  const input = useInputStatus(workOrderId);
  const downtime = useDowntimeStatus(equipment?.equipmentId ?? null);
  const purge = usePurgeStatus(workOrderId);
  const active = trailing === undefined ? tabKeyOf(pathname, search) : null;

  const tabs = TAB_ORDER.flatMap((key) => {
    const screen = screens.find((one) => one.path === pathOfTab(key));
    return screen === undefined ? [] : [{ key, screen }];
  });

  const statusOf = (key: TabKey): { text: string; tone?: 'warn' | 'bad' } | null => {
    switch (key) {
      case 'result':
        return result === null ? null : { text: result };
      case 'input':
        return input === null
          ? null
          : { text: input.text, tone: input.isShort ? 'warn' : undefined };
      case 'purge':
        return purge === null ? null : { text: purge };
      case 'downtime':
        return downtime === null ? null : { text: downtime, tone: 'bad' };
    }
  };

  return (
    <div className="pop-prod-tabs" role="tablist" aria-label={t.label}>
      {tabs.map(({ key, screen }) => {
        const on = key === active;
        const status = statusOf(key);
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={on}
            className="pop-prod-tab"
            data-on={on ? 'true' : undefined}
            onClick={() => {
              if (on) return;
              if (key === 'purge') {
                void navigate(purgeTabUrl(workOrderId));
              } else if (active === 'purge' && key === 'result') {
                void navigate(`${PRODUCTION_TAB_PATHS.result}?workOrderId=${String(workOrderId)}`);
              } else {
                go(screen);
              }
            }}
          >
            <span className="pop-prod-tab__name">{t[key]}</span>
            {status !== null && (
              <span className="pop-prod-tab__status" data-tone={status.tone}>
                {status.text}
              </span>
            )}
          </button>
        );
      })}
      {trailing}
    </div>
  );
};
