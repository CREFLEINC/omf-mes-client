import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';

import { useOngoingDowntime } from '../screens/downtime-register/queries';
import { useNow } from '../screens/downtime-register/use-now';
import { usePurgeList } from '../screens/production-result/purge/purge-api';
import { formatQty } from '../screens/production-result/quantity-draft';

import { useApiClient } from './api-context';
import { usePopIdentity } from './pop-identity';
import type { PopScreen } from './pop-screen-catalog';
import { runRequest } from './request';

const t = messages.popChrome.workSteps.tabs;

/** 생산 작업 탭이 가리키는 화면 주소(사용자 결정 2026-12-11). */
export const PRODUCTION_TAB_PATHS = {
  result: '/pop/production-result',
  input: '/pop/material-input',
  downtime: '/pop/downtime',
} as const;

type TabKey = keyof typeof PRODUCTION_TAB_PATHS | 'purge';

const TAB_ORDER: readonly TabKey[] = ['result', 'input', 'purge', 'downtime'];

/** 퍼지는 실적 화면(P-02-04) 안의 탭이다 — 화면 권한을 따로 두지 않고 주소에 `tab=purge` 만 붙인다. */
export const PURGE_TAB_PARAM = 'purge';

export const isPurgeTab = (pathname: string, search: string): boolean =>
  pathname === PRODUCTION_TAB_PATHS.result &&
  new URLSearchParams(search).get('tab') === PURGE_TAB_PARAM;

export const purgeTabUrl = (workOrderId: number): string =>
  `${PRODUCTION_TAB_PATHS.result}?workOrderId=${String(workOrderId)}&tab=${PURGE_TAB_PARAM}`;

const pathOfTab = (key: TabKey): string =>
  key === 'purge' ? PRODUCTION_TAB_PATHS.result : PRODUCTION_TAB_PATHS[key];

/** 이 주소가 생산 작업 탭 가운데 하나인가. 비가동은 작업지시를 달고 왔을 때만 탭이다 — 메뉴로 열면 따로 된 화면이다. */
export const isProductionTabPath = (pathname: string, search: string): boolean => {
  if (pathname === PRODUCTION_TAB_PATHS.result || pathname === PRODUCTION_TAB_PATHS.input)
    return true;
  return (
    pathname === PRODUCTION_TAB_PATHS.downtime && new URLSearchParams(search).has('workOrderId')
  );
};

const STALE_MS = 30_000;

/** 실적 탭 옆 「양품 / 계획」. W/O 상세의 진행을 읽는다 — 단계 줄이 이미 같은 W/O 를 읽는다. */
const useResultStatus = (workOrderId: number): string | null => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: ['pop-work-steps', 'work-order', workOrderId],
    staleTime: 60_000,
    queryFn: () =>
      runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}', {
          params: { path: { workOrderId } },
        }),
      ),
  });
  const data = query.data;
  /* 계획 수량을 모르면(받기 전 · 모양이 다른 답) 적지 않는다 — 「0/?」 같은 반쪽 값을 세우지 않는다. */
  if (data === undefined || typeof data.orderQty !== 'number') return null;
  const good = data.progress?.goodQty ?? 0;
  return `${formatQty(good)}/${formatQty(data.orderQty)}`;
};

/**
 * 투입 탭 옆 「투입한 LOT / 이 W/O 로 나온 LOT」. 출고 LOT 의 투입 상태(`inputState`)를 센다 — 스캔 · 관리자 확인 · 채움은
 * 투입한 것으로 본다. 나온 LOT 이 없으면 숫자를 적지 않는다.
 */
const useInputStatus = (workOrderId: number): { text: string; isShort: boolean } | null => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: ['pop-work-steps', 'issued-lots', workOrderId],
    staleTime: STALE_MS,
    queryFn: () =>
      runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/issued-lots', {
          params: { path: { workOrderId } },
        }),
      ),
  });
  const items = query.data?.items;
  if (items === undefined || items.length === 0) return null;
  const done = items.filter((row) => row.inputState !== 'NONE').length;
  return { text: t.inputDone(done, items.length), isShort: done < items.length };
};

/** 비가동 탭 옆 「진행 n분」 — 이 단말 설비에 끝나지 않은 비가동이 있을 때만. */
const useDowntimeStatus = (equipmentId: number | null): string | null => {
  const ongoing = useOngoingDowntime(equipmentId);
  const now = useNow();
  const started = ongoing.downtime === null ? null : new Date(ongoing.downtime.startedAt);
  if (started === null || Number.isNaN(started.getTime())) return null;
  const minutes = Math.max(0, Math.floor((now.getTime() - started.getTime()) / 60_000));
  return t.downtimeRunning(minutes);
};

/** 퍼지 탭 옆 「이 W/O 퍼지 합계」. 취소한 것은 빼고, 단위가 섞이면 적지 않는다. */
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

/**
 * ② 생산 작업의 탭(사용자 결정 2026-12-11) — 실적 · 투입 · 비가동을 한 단계 안에서 오간다. 탭마다 짧은 상태를 붙여
 * 다른 탭에 할 일이 남았는지(미투입 LOT · 진행 중 비가동) 지금 탭에서 보인다.
 *
 * ⭐ 탭은 화면 주소를 바꾼다 — 화면마다 따로 쓰던 입력 · 전송 규칙을 그대로 둔다. 작업지시는 주소로 따라간다.
 */
export const PopProductionTabs = ({
  workOrderId,
  screens,
  pathname,
  search,
  go,
}: {
  workOrderId: number;
  /** 이 단말이 열 수 있는 탭 화면(실적 · 투입 · 비가동). */
  screens: readonly PopScreen[];
  pathname: string;
  search: string;
  go: (screen: PopScreen) => void;
}): ReactNode => {
  const navigate = useNavigate();
  const { equipment } = usePopIdentity();
  const result = useResultStatus(workOrderId);
  const input = useInputStatus(workOrderId);
  const downtime = useDowntimeStatus(equipment?.equipmentId ?? null);
  const purge = usePurgeStatus(workOrderId);
  const active = tabKeyOf(pathname, search);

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
              /* 퍼지와 실적은 같은 화면 주소라 메뉴의 이동(같은 주소면 멈춤)을 쓰지 않는다. */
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
    </div>
  );
};
