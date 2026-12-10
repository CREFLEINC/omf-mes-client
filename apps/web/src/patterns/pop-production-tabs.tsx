import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { useOngoingDowntime } from '../screens/downtime-register/queries';
import { useNow } from '../screens/downtime-register/use-now';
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

type TabKey = keyof typeof PRODUCTION_TAB_PATHS;

const TAB_ORDER: readonly TabKey[] = ['result', 'input', 'downtime'];

/** 이 주소가 생산 작업 탭 가운데 하나인가. 비가동은 작업지시를 달고 왔을 때만 탭이다 — 메뉴로 열면 따로 된 화면이다. */
export const isProductionTabPath = (pathname: string, search: string): boolean => {
  if (pathname === PRODUCTION_TAB_PATHS.result || pathname === PRODUCTION_TAB_PATHS.input) return true;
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

const tabKeyOf = (pathname: string): TabKey | null =>
  TAB_ORDER.find((key) => PRODUCTION_TAB_PATHS[key] === pathname) ?? null;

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
  go,
}: {
  workOrderId: number;
  /** 이 단말이 열 수 있는 탭 화면(실적 · 투입 · 비가동). */
  screens: readonly PopScreen[];
  pathname: string;
  go: (screen: PopScreen) => void;
}): ReactNode => {
  const { equipment } = usePopIdentity();
  const result = useResultStatus(workOrderId);
  const input = useInputStatus(workOrderId);
  const downtime = useDowntimeStatus(equipment?.equipmentId ?? null);
  const active = tabKeyOf(pathname);

  const tabs = TAB_ORDER.flatMap((key) => {
    const screen = screens.find((one) => one.path === PRODUCTION_TAB_PATHS[key]);
    return screen === undefined ? [] : [{ key, screen }];
  });

  const statusOf = (key: TabKey): { text: string; tone?: 'warn' | 'bad' } | null => {
    switch (key) {
      case 'result':
        return result === null ? null : { text: result };
      case 'input':
        return input === null ? null : { text: input.text, tone: input.isShort ? 'warn' : undefined };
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
              if (!on) go(screen);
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
