import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { useFitFont } from './fit-line';
import { localName } from './master-name';
import { PopProductionTabs, useStepWorkOrderQuery } from './pop-production-tabs';
import type { PopScreen } from './pop-screen-catalog';
import { PuButton, PuChip } from './pop-uniform';
import { ApiRequestError } from './request';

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

const ENDED_STATUSES: ReadonlySet<string> = new Set(['CLOSED', 'CANCELLED']);

const NOT_OPEN_HTTP: ReadonlySet<number> = new Set([401, 403, 404]);

const EMERGENCY_TYPE = 'EMERGENCY';

export const PopWorkBar = ({
  workOrderId,
  entry,
  tabs,
  during,
  pathname,
  search,
  go,
  onLeave,
}: {
  workOrderId: number;
  entry: PopScreen | null;
  tabs: readonly PopScreen[];
  during: readonly PopScreen[];
  pathname: string;
  search: string;
  go: (screen: PopScreen) => void;
  onLeave: () => void;
}): ReactNode => {
  const query = useStepWorkOrderQuery(workOrderId);
  const workOrder = query.data;
  const isEnded =
    ENDED_STATUSES.has(workOrder?.statusCode ?? '') ||
    (query.error instanceof ApiRequestError && NOT_OPEN_HTTP.has(query.error.httpStatus ?? 0));
  const leftover = isLeftoverStep(pathname, search);
  const itemName = (workOrder?.itemName ?? '').trim();
  const itemCode = (workOrder?.itemCode ?? '').trim();
  const heading = itemName === '' ? itemCode : itemName;
  const headingRef = useFitFont<HTMLElement>(heading);
  const processName = (localName(workOrder?.processName, workOrder?.processNameVi) ?? '').trim();
  const details = [
    ...(itemName === '' ? [] : [itemCode]),
    workOrder?.workOrderNo ?? `#${String(workOrderId)}`,
    processName,
  ].filter((text) => text !== '');
  const detailsRef = useFitFont<HTMLSpanElement>(details.join(' '));

  return (
    <section className="pop-work-bar" aria-label={t.label}>
      {entry !== null && (
        <PuButton icon="back" className="pop-work-bar__back" onClick={onLeave}>
          {t.toList}
        </PuButton>
      )}
      <div className="pop-work-bar__work">
        <span className="pop-work-bar__item">
          <strong ref={headingRef}>{heading}</strong>
          {workOrder?.workOrderTypeCode === EMERGENCY_TYPE && (
            <PuChip tone="bad">{messages.popChrome.header.emergency}</PuChip>
          )}
        </span>
        <span ref={detailsRef} className="pop-work-bar__sub">
          {details.map((text) => (
            <span key={text}>{text}</span>
          ))}
        </span>
      </div>
      <PopProductionTabs
        workOrderId={workOrderId}
        screens={tabs}
        pathname={pathname}
        search={search}
        go={go}
        trailing={
          leftover ? (
            <button type="button" role="tab" aria-selected data-on="true" className="pop-prod-tab">
              <span className="pop-prod-tab__name">{t.leftover}</span>
            </button>
          ) : undefined
        }
      />
      {during.length > 0 && (
        <div className="pop-work-bar__during">
          {during.map((screen) => (
            <PuButton
              key={screen.path}
              aria-current={screen.path === pathname ? 'page' : undefined}
              data-on={screen.path === pathname ? 'true' : undefined}
              disabled={isEnded}
              onClick={() => {
                go(screen);
              }}
            >
              {t.during[screen.path] ?? screen.name}
            </PuButton>
          ))}
        </div>
      )}
    </section>
  );
};
