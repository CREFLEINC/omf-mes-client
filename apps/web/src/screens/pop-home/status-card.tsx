import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { listDateTimeText } from '../../patterns/pop-list-order';
import { navIcon } from '../../patterns/pop-screen-nav';
import { restartPop, staleEquipmentNoticeOf } from '../../patterns/pop-terminal-revoked';
import {
  PuButton,
  PuEmpty,
  PuIcon,
  PuNote,
  PuScrollList,
  PuSection,
  PuSeg,
  puCx,
} from '../../patterns/pop-uniform';
import { HOME_STATUS_CODES, type HomeStatusCode, type WorkOrder } from './queries';
import {
  itemCodeOf,
  itemNameOf,
  useAnchoredWorkOrders,
  useWorkStatus,
  type OpenHomeWork,
  type OpenWorkOrder,
} from './use-work-status';

const t = messages.popChrome.home;
const stale = messages.popChrome.staleEquipment;

const PLAY_ICON = navIcon(<path d="M7 4v16l13-8z" />);
const CLOCK_ICON = navIcon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </>,
);
const CHECK_ICON = navIcon(<path d="m5 12 5 5L20 7" />);
const PlannedStart = ({ order }: { order: WorkOrder }) => {
  const start = listDateTimeText(order.plannedStartAt);

  return start === null ? null : <span>{t.plannedStart(start)}</span>;
};

const StaleNote = ({ children }: { children: ReactNode }) => (
  <PuNote
    tone="bad"
    action={
      <PuButton size="sm" onClick={restartPop}>
        {stale.restart}
      </PuButton>
    }
  >
    {children}
  </PuNote>
);

const WorkOrderRows = ({
  label,
  equipmentId,
  statusCode,
  earlierCount,
  onOpen,
}: {
  label: string;
  equipmentId: number | null;
  statusCode: HomeStatusCode;
  earlierCount: number;
  onOpen: OpenWorkOrder | null;
}) => {
  const { list, anchorId, loadMore } = useAnchoredWorkOrders(equipmentId, statusCode, earlierCount);

  if (list.error !== null) {
    const notice = staleEquipmentNoticeOf(list.error, stale.fallback);

    return notice === null ? (
      <PuNote tone="bad">{t.statusFailed}</PuNote>
    ) : (
      <StaleNote>{notice}</StaleNote>
    );
  }
  if (list.items.length === 0)
    return list.isPending ? null : <PuEmpty icon="list" title={t.listEmpty} />;

  return (
    <PuScrollList
      label={label}
      total={list.total}
      revealKey={anchorId}
      revealAt="start"
      onNearEnd={loadMore}
    >
      <div className="pu-list" role="list" aria-label={label}>
        {list.items.map((order) => (
          <div key={order.workOrderId} role="listitem" data-scroll-row={order.workOrderId}>
            <button
              type="button"
              className="pu-item home-row home-wo"
              disabled={onOpen === null}
              onClick={() => {
                onOpen?.(order);
              }}
            >
              <span className="main">
                <b>{itemNameOf(order)}</b>
                <span className="sub">
                  <span>{itemCodeOf(order)}</span>
                  <span>{order.workOrderNo}</span>
                  <PlannedStart order={order} />
                </span>
              </span>
              <strong>
                {order.progress === undefined
                  ? t.listPlan(order.orderQty.toLocaleString('ko-KR'))
                  : t.listQty(
                      order.progress.goodQty.toLocaleString('ko-KR'),
                      order.orderQty.toLocaleString('ko-KR'),
                    )}
              </strong>
              {onOpen !== null && <PuIcon name="chevr" />}
            </button>
          </div>
        ))}
      </div>
    </PuScrollList>
  );
};

export const StatusCard = ({ titleId, onNext }: { titleId: string; onNext: OpenHomeWork }) => {
  const {
    allEquipment,
    chooseScope,
    data,
    earlierCount,
    equipment,
    hasTerminal,
    isError,
    next,
    open,
    scopeEquipmentId,
    setView,
    staleNotice,
    view,
  } = useWorkStatus(onNext);
  const stats = [
    { key: 'run', label: t.inProgress, value: data?.inProgress, icon: PLAY_ICON, tone: 'info' },
    { key: 'wait', label: t.waiting, value: data?.waiting, icon: CLOCK_ICON, tone: 'idle' },
    { key: 'done', label: t.done, value: data?.done, icon: CHECK_ICON, tone: 'ok' },
  ] as const;
  const viewLabel = stats.find((stat) => stat.key === view)?.label ?? t.inProgress;

  return (
    <PuSection
      labelId={titleId}
      title={t.statusTitle}
      className="home-status"
      meta={
        equipment !== null ? (
          <PuSeg
            label={t.statusScopeLabel}
            value={allEquipment ? 'all' : 'mine'}
            onChange={(value) => {
              chooseScope(value === 'all');
            }}
            options={[
              {
                value: 'mine',
                label: t.statusMyEquipment(
                  equipment.equipmentName ??
                    equipment.equipmentCode ??
                    `#${String(equipment.equipmentId)}`,
                ),
              },
              { value: 'all', label: t.statusEveryEquipment },
            ]}
          />
        ) : hasTerminal ? (
          t.statusAllEquipment
        ) : undefined
      }
    >
      {staleNotice !== null ? (
        <StaleNote>{staleNotice}</StaleNote>
      ) : isError ? (
        <PuNote tone="bad">{t.statusFailed}</PuNote>
      ) : (
        <>
          <div className="home-stats">
            {stats.map((stat) => (
              <button
                key={stat.key}
                type="button"
                className={puCx('home-stat', stat.tone, view === stat.key && 'is-on')}
                aria-pressed={view === stat.key}
                onClick={() => {
                  setView(stat.key);
                }}
              >
                <small>
                  {stat.icon}
                  {stat.label}
                </small>
                <strong>{stat.value === undefined ? '–' : t.statusCount(stat.value)}</strong>
              </button>
            ))}
            <button
              type="button"
              className="home-next"
              disabled={open === null || next === null}
              onClick={() => {
                if (next !== null) open?.(next);
              }}
            >
              <span className="main">
                <small>{t.nextTitle}</small>
                {next === null ? (
                  <span className="sub">{data === undefined ? '–' : t.nextNone}</span>
                ) : (
                  <>
                    <b>{itemNameOf(next)}</b>
                    <span className="sub">
                      <span>{next.workOrderNo}</span>
                      <span>
                        {t.nextPlan(itemCodeOf(next), next.orderQty.toLocaleString('ko-KR'))}
                      </span>
                    </span>
                  </>
                )}
              </span>
              {next !== null && open !== null && <PuIcon name="chevr" />}
            </button>
          </div>
          {data !== undefined && earlierCount !== undefined && (
            <WorkOrderRows
              key={`${String(scopeEquipmentId)}|${view}|${new Date().toDateString()}`}
              label={t.listLabel(viewLabel)}
              equipmentId={scopeEquipmentId}
              statusCode={HOME_STATUS_CODES[view]}
              earlierCount={earlierCount}
              onOpen={open}
            />
          )}
        </>
      )}
    </PuSection>
  );
};
