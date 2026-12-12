import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { useApiClient } from './api-context';
import { PRODUCTION_TAB_PATHS, PopProductionTabs, isProductionTabPath } from './pop-production-tabs';
import type { PopScreen } from './pop-screen-catalog';
import { ApiRequestError, runRequest } from './request';

const t = messages.popChrome.workSteps;

export const workOrderIdOf = (search: string): number | null => {
  const raw = new URLSearchParams(search).get('workOrderId');
  const id = raw === null ? Number.NaN : Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
};

export const LEFTOVER_STEP_PATH = '/pop/production-result';

export const isLeftoverStep = (pathname: string, search: string): boolean =>
  pathname === LEFTOVER_STEP_PATH && new URLSearchParams(search).get('step') === 'leftover';

export const leftoverStepUrl = (workOrderId: number): string =>
  `${LEFTOVER_STEP_PATH}?workOrderId=${String(workOrderId)}&step=leftover`;

const WO_IN_PANE: ReadonlySet<string> = new Set([
  '/pop/material-input',
  '/pop/production-result',
  '/pop/work-hold',
  '/pop/running-change',
  '/pop/tool-usage',
]);

const ENDED_STATUSES: ReadonlySet<string> = new Set(['CLOSED', 'CANCELLED']);

const NOT_OPEN_HTTP: ReadonlySet<number> = new Set([401, 403, 404]);

interface StepWorkOrder {
  workOrderNo: string | null;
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

export const PopWorkSteps = ({
  entry,
  steps,
  tabs = [],
  during,
  pathname,
  search,
  go,
}: {
  entry: PopScreen | null;
  steps: readonly PopScreen[];
  tabs?: readonly PopScreen[];
  during: readonly PopScreen[];
  pathname: string;
  search: string;
  go: (screen: PopScreen) => void;
}): ReactNode => {
  const workOrderId = workOrderIdOf(search);
  const showWorkOrder = workOrderId !== null && !WO_IN_PANE.has(pathname);
  const { workOrderNo, isEnded } = useStepWorkOrder(workOrderId);
  const tabAnchor =
    steps.find((screen) => screen.path === PRODUCTION_TAB_PATHS.result) ?? tabs[0] ?? null;
  const stepScreens =
    tabAnchor !== null && !steps.includes(tabAnchor) ? [...steps, tabAnchor] : steps;
  const tabScreens =
    tabAnchor === null ? tabs : [tabAnchor, ...tabs.filter((screen) => screen !== tabAnchor)];
  const all = entry === null ? stepScreens : [entry, ...stepScreens];
  const hasWorkOrder = workOrderId !== null;
  const leftover = isLeftoverStep(pathname, search);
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
