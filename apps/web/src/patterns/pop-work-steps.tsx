import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { useApiClient } from './api-context';
import { PRODUCTION_TAB_PATHS, PopProductionTabs, isProductionTabPath } from './pop-production-tabs';
import type { PopScreen } from './pop-screen-catalog';
import { ApiRequestError, runRequest } from './request';

const t = messages.popChrome.workSteps;

/** 주소의 `workOrderId`. 없거나 숫자가 아니면 `null`. */
export const workOrderIdOf = (search: string): number | null => {
  const raw = new URLSearchParams(search).get('workOrderId');
  const id = raw === null ? Number.NaN : Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
};

/**
 * 생산 작업 화면이 작업지시 마감 뒤 보이는 「남은 자재」 단계(사용자 결정 2026-12-10). 따로 화면 코드를 받지 않고 생산
 * 작업(P-02-04) 주소에 `step=leftover` 를 붙여 연다 — 단계 줄은 ③ 생산 작업을 지난 단계로 두고 ④ 남은 자재를 더한다.
 */
export const LEFTOVER_STEP_PATH = '/pop/production-result';

export const isLeftoverStep = (pathname: string, search: string): boolean =>
  pathname === LEFTOVER_STEP_PATH && new URLSearchParams(search).get('step') === 'leftover';

export const leftoverStepUrl = (workOrderId: number): string =>
  `${LEFTOVER_STEP_PATH}?workOrderId=${String(workOrderId)}&step=leftover`;

/** 박스 제목에 W/O 를 이미 보이는 화면 — 단계 줄에는 번호를 겹쳐 적지 않는다(사용자 지시 2026-11-17). */
const WO_IN_PANE: ReadonlySet<string> = new Set([
  '/pop/material-input',
  '/pop/production-result',
  /* 작업 중 화면도 본문 맨 위 작업지시 띠에 번호를 보인다(POP 통일 시안 #295). */
  '/pop/work-hold',
  '/pop/running-change',
  '/pop/tool-usage',
]);

/** 작업 중 화면을 열 수 없는 W/O 상태 — 생산 작업 화면이 마감 W/O 에 [작업 중단]을 두지 않던 것과 같다. */
const ENDED_STATUSES: ReadonlySet<string> = new Set(['CLOSED', 'CANCELLED']);

/**
 * W/O 상세를 «거절·없음»으로 답한 상태 코드. 서버는 POP 단말에 열린(배포됨·미완료·미마감·미취소) W/O 상세만
 * 보인다(단말 읽기 규칙) — 마감된 W/O 는 상태값 대신 이 답이 온다. 작업 중 화면도 그 W/O 를 다룰 수 없다.
 */
const NOT_OPEN_HTTP: ReadonlySet<number> = new Set([401, 403, 404]);

interface StepWorkOrder {
  /** 단계 줄 오른쪽에 보일 W/O 번호. 못 받으면 `null` — 그때는 번호(#id)로 적는다. */
  workOrderNo: string | null;
  /** 마감·취소됐거나 서버가 열린 W/O 로 보이지 않는가. 연결이 안 돼 모르면(오프라인 등) `false` — 모른다고 막지 않는다. */
  isEnded: boolean;
}

const useStepWorkOrder = (workOrderId: number | null): StepWorkOrder => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: ['pop-work-steps', 'work-order', workOrderId],
    enabled: workOrderId !== null,
    staleTime: 60_000,
    queryFn: () =>
      runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}', {
          params: { path: { workOrderId: workOrderId ?? 0 } },
        }),
      ),
  });
  return {
    workOrderNo: query.data?.workOrderNo ?? null,
    isEnded:
      ENDED_STATUSES.has(query.data?.statusCode ?? '') ||
      (query.error instanceof ApiRequestError && NOT_OPEN_HTTP.has(query.error.httpStatus ?? 0)),
  };
};

/**
 * 작업 단계 줄(#291 · 사용자 승인 2026-11-17) — 「작업지시 목록」 탭 아래에 ① 작업지시 선택 › ② 자재 투입 ›
 * ③ 생산 작업 을 차례로 보이고(④ 생산 포장은 omf-all-around#293 에서 없앴다), 오른쪽에 고른 W/O 와 작업 중 화면(작업 중단 등) 버튼을 둔다.
 *
 * ⭐ 작업지시를 고르기 전(주소에 `workOrderId` 가 없다)에는 ② 이후와 작업 중 버튼을 잠근다 — 그 화면들은
 *    작업지시 없이 열면 안내만 서고 할 일이 없다. 고른 뒤에는 어느 단계로든 가고 W/O 를 함께 싣는다.
 * ⛔ 각 화면의 [작업 시작]·[다음] 흐름은 바꾸지 않는다 — 이 줄은 «어디쯤인가»와 바로 가는 길만 더한다.
 */
export const PopWorkSteps = ({
  entry,
  steps,
  tabs = [],
  during,
  pathname,
  search,
  go,
}: {
  /** ① 작업지시 선택 화면(작업지시 목록). 이 단말이 못 가면 `null`. */
  entry: PopScreen | null;
  steps: readonly PopScreen[];
  /**
   * ② 생산 작업 안의 탭으로 여는 화면(자재 투입 · 비가동 · 사용자 결정 2026-12-11). 작업지시를 고른 뒤에는 생산 작업
   * 단계 자리에 실적 · 투입 · 비가동 탭이 선다.
   */
  tabs?: readonly PopScreen[];
  during: readonly PopScreen[];
  pathname: string;
  search: string;
  go: (screen: PopScreen) => void;
}): ReactNode => {
  const workOrderId = workOrderIdOf(search);
  const showWorkOrder = workOrderId !== null && !WO_IN_PANE.has(pathname);
  const { workOrderNo, isEnded } = useStepWorkOrder(workOrderId);
  /*
   * ② 생산 작업 자리 — 실적 화면이 그 단계다. 실적 화면을 못 여는 단말이면 첫 탭 화면이 그 자리를 맡는다.
   */
  const tabAnchor =
    steps.find((screen) => screen.path === PRODUCTION_TAB_PATHS.result) ?? tabs[0] ?? null;
  const stepScreens =
    tabAnchor !== null && !steps.includes(tabAnchor) ? [...steps, tabAnchor] : steps;
  const tabScreens =
    tabAnchor === null ? tabs : [tabAnchor, ...tabs.filter((screen) => screen !== tabAnchor)];
  const all = entry === null ? stepScreens : [entry, ...stepScreens];
  const hasWorkOrder = workOrderId !== null;
  /*
   * 지난 단계는 초록 ✓(POP 통일 규칙 12 · #295). 작업 중 화면(작업 중단 등)에 있으면 앞 두 단계(작업지시 선택 ·
   * 자재 투입)를 지난 단계로 본다 — 그 화면들은 자재 투입 뒤에 연다.
   */
  const leftover = isLeftoverStep(pathname, search);
  /* 탭 화면(자재 투입 · 비가동)에 있으면 ② 생산 작업 단계에 있는 것이다. */
  const stepPath =
    !leftover && tabAnchor !== null && isProductionTabPath(pathname, search)
      ? tabAnchor.path
      : pathname;
  const nowIndex = leftover ? -1 : all.findIndex((screen) => screen.path === stepPath);
  const isDuring = during.some((screen) => screen.path === pathname);
  const doneBefore = leftover
    ? all.length
    : nowIndex >= 0
      ? nowIndex
      : isDuring
        ? Math.min(2, all.length)
        : 0;

  return (
    <div className="pop-work-steps">
      <ol className="pop-work-steps__list" aria-label={t.label}>
        {all.map((screen, index) => {
          const on = !leftover && screen.path === stepPath;
          const isEntry = screen === entry;
          const locked = !isEntry && !hasWorkOrder;
          if (on && workOrderId !== null && screen === tabAnchor) {
            return (
              <li key={screen.path} className="pop-work-steps__item">
                {index > 0 && (
                  <span className="pop-work-steps__sep" aria-hidden="true">
                    ›
                  </span>
                )}
                <span className="pop-work-step__no pop-work-step__no--on" aria-hidden="true">
                  {index + 1}
                </span>
                <PopProductionTabs
                  workOrderId={workOrderId}
                  screens={tabScreens}
                  pathname={pathname}
                  search={search}
                  go={go}
                />
              </li>
            );
          }
          return (
            <li key={screen.path} className="pop-work-steps__item">
              {index > 0 && (
                <span className="pop-work-steps__sep" aria-hidden="true">
                  ›
                </span>
              )}
              <button
                type="button"
                className="pop-work-step"
                aria-current={on ? 'step' : undefined}
                data-on={on ? 'true' : undefined}
                data-done={index < doneBefore ? 'true' : undefined}
                disabled={locked}
                onClick={() => {
                  if (!on) go(screen);
                }}
              >
                <span className="pop-work-step__no" aria-hidden="true">
                  {index < doneBefore ? '✓' : index + 1}
                </span>
                {isEntry ? t.pickWorkOrder : screen.name}
              </button>
            </li>
          );
        })}
        {leftover && (
          <li className="pop-work-steps__item">
            <span className="pop-work-steps__sep" aria-hidden="true">
              ›
            </span>
            <button type="button" className="pop-work-step" aria-current="step" data-on="true">
              <span className="pop-work-step__no" aria-hidden="true">
                {all.length + 1}
              </span>
              {t.leftover}
            </button>
          </li>
        )}
      </ol>
      <div className="pop-work-steps__side">
        {showWorkOrder && (
          <span className="pop-work-steps__wo">{workOrderNo ?? `#${String(workOrderId)}`}</span>
        )}
        {during.map((screen) => (
          <button
            key={screen.path}
            type="button"
            className="pop-work-steps__during"
            aria-current={screen.path === pathname ? 'page' : undefined}
            data-on={screen.path === pathname ? 'true' : undefined}
            disabled={!hasWorkOrder || isEnded}
            onClick={() => {
              go(screen);
            }}
          >
            {t.during[screen.path] ?? screen.name}
          </button>
        ))}
      </div>
    </div>
  );
};
