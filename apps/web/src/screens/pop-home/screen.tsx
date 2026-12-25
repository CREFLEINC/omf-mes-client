import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';

import { usePopIdentity } from '../../patterns/pop-identity';
import { listDateTimeText } from '../../patterns/pop-list-order';
import { restartPop, staleEquipmentNoticeOf } from '../../patterns/pop-terminal-revoked';
import type { PopScreen } from '../../patterns/pop-screen-catalog';
import { countOf, GROUP_ICONS, navIcon, usePopNavigation } from '../../patterns/pop-screen-nav';
import {
  PuButton,
  PuChip,
  PuCount,
  PuEmpty,
  PuIcon,
  PuNote,
  PuScreen,
  PuScrollList,
  PuSection,
  PuSeg,
  puCx,
  puToast,
} from '../../patterns/pop-uniform';
import { useWorkerSession } from '../../patterns/worker-session';
import { IssueRequestCard } from './issue-request-card';
import {
  HOME_LIST_SIZE,
  HOME_STATUS_CODES,
  useEarlierWorkOrderCount,
  useHeldItemCount,
  useHomeWorkOrders,
  useHomeWorkStatus,
  useMaterialStockCounts,
  useWarehouseStockSummary,
  type HomeStatusCode,
  type WorkOrder,
} from './queries';
import {
  DEFAULT_SHORTCUT_PATHS,
  DEFAULT_WAREHOUSE_SHORTCUT_PATHS,
  MAX_SHORTCUTS,
  readShortcutPaths,
  writeShortcutPaths,
} from './shortcuts';
import type { WorkStartEntryState } from '../work-start/entry-state';
import './uniform.css';

const EMERGENCY_WORK_ORDER_TYPE_CODE = 'EMERGENCY';
const isEmergencyOrder = (typeCode: string | null | undefined): boolean =>
  (typeCode ?? '').trim() === EMERGENCY_WORK_ORDER_TYPE_CODE;

const t = messages.popChrome.home;
const stale = messages.popChrome.staleEquipment;

const SHORTCUT_ICONS: readonly { path: string; icon: ReactNode }[] = [
  {
    path: '/pop/production-result',
    icon: navIcon(
      <>
        <path d="M3 21V10l5 3v-3l5 3V6l5-3v18z" />
        <path d="M3 21h18" />
      </>,
    ),
  },
  {
    path: '/pop/work-start',
    icon: navIcon(
      <>
        <path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z" />
        <path d="M14 3v5h5M9 13h6M9 17h6" />
      </>,
    ),
  },
  {
    path: '/pop/work-hold',
    icon: navIcon(
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M10 9v6M14 9v6" />
      </>,
    ),
  },
  {
    path: '/pop/material-input',
    icon: navIcon(<path d="M12 3v12m-5-5 5 5 5-5M5 21h14" />),
  },
];

const pad = (value: number) => String(value).padStart(2, '0');

const useClock = () => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} (${
    t.weekdays[now.getDay()] ?? ''
  }) ${pad(now.getHours())}:${pad(now.getMinutes())}`;
};

const PLAY_ICON = navIcon(<path d="M7 4v16l13-8z" />);
const CLOCK_ICON = navIcon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </>,
);
const CHECK_ICON = navIcon(<path d="m5 12 5 5L20 7" />);
const PENCIL_ICON = (
  <svg
    className="pu-ic"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
);

const iconOf = (screen: PopScreen): ReactNode =>
  SHORTCUT_ICONS.find((entry) => entry.path === screen.path)?.icon ?? GROUP_ICONS[screen.group];

type OpenWorkOrder = (workOrder: WorkOrder) => void;

const itemNameOf = (order: WorkOrder): string =>
  (order.itemName ?? '').trim() || (order.itemCode ?? '').trim() || `#${String(order.itemId)}`;

const itemCodeOf = (order: WorkOrder): string => order.itemCode ?? `#${String(order.itemId)}`;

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
  const [firstToday] = useState(earlierCount);
  const [pageCount, setPageCount] = useState(Math.floor(firstToday / HOME_LIST_SIZE) + 1);
  const list = useHomeWorkOrders(equipmentId, statusCode, pageCount, true);

  const [anchorId, setAnchorId] = useState<number | null>(null);
  const anchor = list.isPending
    ? undefined
    : list.items[Math.min(firstToday, list.items.length - 1)];
  if (firstToday > 0 && anchorId === null && anchor !== undefined) setAnchorId(anchor.workOrderId);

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
      onNearEnd={() => {
        if (!list.isFetching && pageCount * HOME_LIST_SIZE < list.total)
          setPageCount(pageCount + 1);
      }}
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

const StatusCard = ({
  titleId,
  onNext,
}: {
  titleId: string;
  onNext: ((workOrderId: number, allEquipment: boolean, isEmergency: boolean) => void) | null;
}) => {
  const { equipment, terminalId } = usePopIdentity();
  const [allEquipment, setAllEquipment] = useState(false);
  const scopeEquipmentId = equipment === null || allEquipment ? null : equipment.equipmentId;
  const isAsked = equipment !== null || terminalId !== null;
  const status = useHomeWorkStatus(scopeEquipmentId, isAsked);
  const data = status.data;
  const stats = [
    { key: 'run', label: t.inProgress, value: data?.inProgress, icon: PLAY_ICON, tone: 'info' },
    { key: 'wait', label: t.waiting, value: data?.waiting, icon: CLOCK_ICON, tone: 'idle' },
    { key: 'done', label: t.done, value: data?.done, icon: CHECK_ICON, tone: 'ok' },
  ] as const;
  const [view, setView] = useState<(typeof stats)[number]['key']>('run');
  const earlier = useEarlierWorkOrderCount(
    scopeEquipmentId,
    HOME_STATUS_CODES[view],
    isAsked && data !== undefined,
  );
  const earlierCount = earlier.isError ? 0 : earlier.data;
  const viewLabel = stats.find((stat) => stat.key === view)?.label ?? t.inProgress;
  const open: OpenWorkOrder | null =
    onNext === null
      ? null
      : (order) => {
          onNext(
            order.workOrderId,
            equipment === null || allEquipment,
            isEmergencyOrder(order.workOrderTypeCode),
          );
        };
  const next = data?.next ?? null;
  const staleNotice = status.isError ? staleEquipmentNoticeOf(status.error, stale.fallback) : null;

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
              setAllEquipment(value === 'all');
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
        ) : terminalId !== null ? (
          t.statusAllEquipment
        ) : undefined
      }
    >
      {staleNotice !== null ? (
        <StaleNote>{staleNotice}</StaleNote>
      ) : status.isError ? (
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

const STOCK_PATH = '/pop/stock';

interface RemainingEntry {
  screen: PopScreen;
  count: number;
}

const RemainingCard = ({
  titleId,
  locked,
  pending,
}: {
  titleId: string;
  locked: boolean;
  pending: readonly RemainingEntry[];
}) => {
  const { go } = usePopNavigation();
  const total = pending.reduce((sum, entry) => sum + entry.count, 0);

  return (
    <PuSection
      labelId={titleId}
      title={t.remainingTitle}
      className="home-remaining"
      meta={total > 0 ? <b className="home-total">{t.remainingCount(total)}</b> : undefined}
    >
      {pending.length === 0 ? (
        <PuEmpty icon="ok" title={t.remainingNone} />
      ) : (
        <PuScrollList label={t.remainingTitle}>
          <div className="pu-list" role="list" aria-label={t.remainingTitle}>
            {pending.map(({ screen, count }) => (
              <div key={screen.path} role="listitem" data-scroll-row={screen.path}>
                <button
                  type="button"
                  className="pu-item home-row"
                  aria-label={messages.popChrome.remaining.count(screen.name, count)}
                  disabled={locked}
                  onClick={() => {
                    go(screen);
                  }}
                >
                  <span className="main">
                    <b>{screen.name}</b>
                  </span>
                  <strong className="count">{t.remainingCount(count)}</strong>
                  <PuIcon name="chevr" />
                </button>
              </div>
            ))}
          </div>
        </PuScrollList>
      )}
    </PuSection>
  );
};

const StockCard = ({
  titleId,
  warehouseId,
  stockScreen,
  locked,
}: {
  titleId: string;
  warehouseId: number;
  stockScreen: PopScreen;
  locked: boolean;
}) => {
  const { go } = usePopNavigation();
  const stock = useWarehouseStockSummary(warehouseId);
  const held = useHeldItemCount(warehouseId);
  const material = useMaterialStockCounts(usePopIdentity().plantId ?? null, warehouseId);
  const summary = stock.isError ? undefined : stock.data;
  const counts = material.isError ? undefined : material.data;
  const rows = [
    { key: 'short', label: t.stockRequestShort, count: counts?.requestShort, tone: 'is-bad' },
    {
      key: 'held',
      label: t.stockHeld,
      count: held.isError ? undefined : held.data,
      tone: 'is-warn',
    },
    { key: 'incoming', label: t.stockIncoming, count: counts?.incoming, tone: null },
  ];
  const open = () => {
    go(stockScreen);
  };

  return (
    <PuSection
      labelId={titleId}
      title={t.stockTitle}
      className="home-stock"
      grow={false}
      meta={
        summary === undefined ? undefined : (
          <span className="home-hint">{t.stockTotals(summary.itemCount, summary.lotCount)}</span>
        )
      }
    >
      {(stock.isError || held.isError || material.isError) && (
        <PuNote tone="bad">{t.stockFailed}</PuNote>
      )}
      <div className="home-figs">
        {rows.map(({ key, label, count, tone }) => (
          <button
            key={key}
            type="button"
            className="pu-item home-fig"
            disabled={locked}
            onClick={open}
          >
            <span>{label}</span>
            <strong className={puCx(count !== undefined && count > 0 && tone)}>
              {count === undefined ? '–' : t.stockItemCount(count)}
            </strong>
          </button>
        ))}
      </div>
    </PuSection>
  );
};

const LoginHint = () => {
  const [before = '', after = ''] = messages.popChrome.home.greetingLoginHint.split('{login}');
  return (
    <>
      {before}
      <PuChip>{messages.popChrome.login}</PuChip>
      {after}
    </>
  );
};

export const PopHomeScreen = (): ReactNode => {
  const titleId = useId();
  const { workerNo, warehouseId = null } = usePopIdentity();
  const session = useWorkerSession();
  const { access, workCounts, pending, go } = usePopNavigation();
  const isWarehouse = warehouseId !== null;
  const navigate = useNavigate();
  const clock = useClock();
  const [pickedPaths, setPickedPaths] = useState<string[] | null>(readShortcutPaths);
  const [isEditing, setIsEditing] = useState(false);
  const workerName =
    session !== null && session.worker.workerNo === workerNo ? session.worker.workerName : null;
  const name = workerName ?? workerNo ?? '';
  const paths =
    pickedPaths ?? (isWarehouse ? DEFAULT_WAREHOUSE_SHORTCUT_PATHS : DEFAULT_SHORTCUT_PATHS);
  const shortcuts = paths
    .flatMap((path) => {
      const screen = access.screens.find((candidate) => candidate.path === path);
      return screen === undefined ? [] : [screen];
    })
    .slice(0, MAX_SHORTCUTS);
  const stockScreen = access.screens.find((screen) => screen.path === STOCK_PATH) ?? null;
  const workStart = access.screens.find((screen) => screen.path === '/pop/work-start') ?? null;

  const savePaths = (next: string[] | null) => {
    setPickedPaths(next);
    writeShortcutPaths(next);
  };

  const isLocked = workerNo === null;

  return (
    <PuScreen className="home-u" labelledBy={titleId}>
      <h1 id={titleId} className="pop-visually-hidden">
        {t.title}
      </h1>
      <div className="home-greet">
        <h2>{name === '' ? t.greetingAnonymous : t.greeting(name)}</h2>
        <span className="when">
          <PuIcon name="clock" />
          {clock}
        </span>
        <p>{isLocked ? <LoginHint /> : t.greetingSub}</p>
      </div>

      {isEditing ? null : isWarehouse ? (
        <div className="home-top is-warehouse">
          <IssueRequestCard titleId={`${titleId}-issue`} warehouseId={warehouseId} />
          <div className="home-side">
            {stockScreen !== null && (
              <StockCard
                titleId={`${titleId}-stock`}
                warehouseId={warehouseId}
                stockScreen={stockScreen}
                locked={isLocked}
              />
            )}
            <RemainingCard titleId={`${titleId}-rem`} locked={isLocked} pending={pending} />
          </div>
        </div>
      ) : (
        <div className="home-top">
          <StatusCard
            titleId={`${titleId}-status`}
            onNext={
              workStart === null || isLocked
                ? null
                : (workOrderId, allEquipment, isEmergency) => {
                    const state: WorkStartEntryState = { workOrderId, allEquipment };
                    void navigate(
                      isEmergency ? `${workStart.path}?type=emergency` : workStart.path,
                      {
                        state,
                      },
                    );
                  }
            }
          />
          <RemainingCard titleId={`${titleId}-rem`} locked={isLocked} pending={pending} />
        </div>
      )}

      <PuSection
        labelId={`${titleId}-sc`}
        title={t.shortcutsTitle}
        grow={isEditing}
        className={puCx('home-shortcuts', isEditing && 'is-editing')}
        head={
          isEditing ? (
            <>
              <PuChip tone="info">{t.editCount(shortcuts.length, MAX_SHORTCUTS)}</PuChip>
              <span className="home-hint">{t.editHint(MAX_SHORTCUTS)}</span>
            </>
          ) : undefined
        }
        meta={
          isEditing ? (
            <>
              <PuButton
                onClick={() => {
                  savePaths(null);
                }}
              >
                {t.editReset}
              </PuButton>
              <PuButton
                variant="primary"
                onClick={() => {
                  setIsEditing(false);
                  puToast(t.editSaved);
                }}
              >
                {t.editDone}
              </PuButton>
            </>
          ) : (
            <PuButton
              size="sm"
              className="home-edit"
              onClick={() => {
                setIsEditing(true);
              }}
            >
              {PENCIL_ICON}
              {t.edit}
            </PuButton>
          )
        }
      >
        {isEditing ? (
          <div className="home-tiles is-edit">
            {access.screens.map((screen) => {
              const picked = shortcuts.includes(screen);
              const isFull = !picked && shortcuts.length >= MAX_SHORTCUTS;
              return (
                <button
                  key={screen.path}
                  type="button"
                  className={puCx('home-tile', picked && 'is-on')}
                  aria-pressed={picked}
                  aria-label={picked ? t.editPicked(screen.name) : screen.name}
                  disabled={isFull}
                  onClick={() => {
                    const visible = shortcuts.map((entry) => entry.path);
                    savePaths(
                      picked
                        ? visible.filter((path) => path !== screen.path)
                        : [...visible, screen.path],
                    );
                  }}
                >
                  {iconOf(screen)}
                  <span className="name">{screen.name}</span>
                  <span className={puCx('pu-tick', picked && 'is-on')} aria-hidden="true">
                    {picked && <PuIcon name="check" />}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="home-tiles">
            {shortcuts.map((screen) => {
              const count = countOf(screen, workCounts.counts);
              return (
                <button
                  key={screen.path}
                  type="button"
                  className="home-tile"
                  aria-label={
                    count > 0 ? messages.popChrome.remaining.count(screen.name, count) : undefined
                  }
                  disabled={isLocked}
                  onClick={() => {
                    go(screen);
                  }}
                >
                  {iconOf(screen)}
                  <span className="name">{screen.name}</span>
                  {count > 0 && (
                    <span className="cnt" aria-hidden="true">
                      <PuCount>{count}</PuCount>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </PuSection>
    </PuScreen>
  );
};
