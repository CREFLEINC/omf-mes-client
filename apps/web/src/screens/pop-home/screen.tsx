import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useNavigate } from 'react-router';

import { usePopIdentity } from '../../patterns/pop-identity';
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
  PuPager,
  PuScreen,
  PuSection,
  PuSeg,
  puCx,
  puToast,
  useClientPage,
} from '../../patterns/pop-uniform';
import { useWorkerSession } from '../../patterns/worker-session';
import { useFitRows } from './fit-rows';
import {
  HOME_STATUS_CODES,
  useEarlierWorkOrderCount,
  useHomeWorkOrders,
  useHomeWorkStatus,
  useWarehouseStockSummary,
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

const TILE_COLUMNS = 6;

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
  const [page, setPage] = useState(1);
  const [pageChosen, setPageChosen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const fit = useFitRows(listRef, { rowSelector: '.home-row-link' });
  const viewTotal =
    data === undefined
      ? undefined
      : { run: data.inProgress, wait: data.waiting, done: data.done }[view];
  const hasPager = fit.paged >= 1 && (viewTotal === undefined || viewTotal > fit.all);
  const size = hasPager ? fit.paged : fit.all;
  const earlier = useEarlierWorkOrderCount(
    scopeEquipmentId,
    HOME_STATUS_CODES[view],
    isAsked && viewTotal !== undefined && !pageChosen,
  );
  const earlierCount = earlier.isError ? 0 : earlier.data;
  const todayPage = Math.min(
    Math.floor((earlierCount ?? 0) / Math.max(1, size)) + 1,
    Math.max(1, Math.ceil((viewTotal ?? 0) / Math.max(1, size))),
  );
  const shownPage = pageChosen ? page : todayPage;
  const list = useHomeWorkOrders(
    scopeEquipmentId,
    HOME_STATUS_CODES[view],
    shownPage,
    size,
    isAsked && viewTotal !== undefined && (pageChosen || earlierCount !== undefined),
  );
  const listTotal = list.data?.page.total ?? 0;
  const pages = Math.max(1, Math.ceil(listTotal / size));
  useEffect(() => {
    if (page > pages) setPage(pages);
  }, [page, pages]);
  const next = data?.next ?? null;
  const staleNotice = status.isError
    ? staleEquipmentNoticeOf(status.error, stale.fallback)
    : list.isError
      ? staleEquipmentNoticeOf(list.error, stale.fallback)
      : null;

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
              setPage(1);
              setPageChosen(false);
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
        <PuNote
          tone="bad"
          action={
            <PuButton size="sm" onClick={restartPop}>
              {stale.restart}
            </PuButton>
          }
        >
          {staleNotice}
        </PuNote>
      ) : status.isError ? (
        <PuNote tone="bad">{t.statusFailed}</PuNote>
      ) : (
        <div className="home-stats">
          {stats.map((stat) => (
            <button
              key={stat.key}
              type="button"
              className={puCx('home-stat', stat.tone, view === stat.key && 'is-on')}
              aria-pressed={view === stat.key}
              onClick={() => {
                setView(stat.key);
                setPage(1);
                setPageChosen(false);
              }}
            >
              <span className="ico">{stat.icon}</span>
              <span>
                <small>{stat.label}</small>
                <strong>{stat.value === undefined ? '–' : t.statusCount(stat.value)}</strong>
              </span>
            </button>
          ))}
          <button
            type="button"
            className="home-next"
            disabled={onNext === null || next === null}
            onClick={() => {
              if (next !== null)
                onNext?.(
                  next.workOrderId,
                  equipment === null || allEquipment,
                  isEmergencyOrder(next.workOrderTypeCode),
                );
            }}
          >
            <span className="txt">
              <small>{t.nextTitle}</small>
              {next === null ? (
                <span className="sub">{data === undefined ? '–' : t.nextNone}</span>
              ) : (
                <>
                  <b className="pu-mono">{next.workOrderNo}</b>
                  <span className="sub">
                    {t.nextPlan(
                      next.itemCode ?? `#${String(next.itemId)}`,
                      next.orderQty.toLocaleString(),
                    )}
                  </span>
                </>
              )}
            </span>
            {next !== null && onNext !== null && <PuIcon name="chevr" />}
          </button>
        </div>
      )}
      {staleNotice === null &&
        !status.isError &&
        (list.isError ? (
          <PuNote tone="bad">{t.statusFailed}</PuNote>
        ) : list.data !== undefined && list.data.items.length === 0 ? (
          <PuEmpty icon="list" title={t.listEmpty} />
        ) : (
          <div ref={listRef} className="home-rows pu-fit">
            {(list.data?.items ?? []).map((order) => (
              <button
                key={order.workOrderId}
                type="button"
                className="home-row-link home-wo"
                disabled={onNext === null}
                onClick={() => {
                  onNext?.(
                    order.workOrderId,
                    equipment === null || allEquipment,
                    isEmergencyOrder(order.workOrderTypeCode),
                  );
                }}
              >
                <b className="pu-mono">{order.workOrderNo}</b>
                <span className="item">{order.itemCode ?? `#${String(order.itemId)}`}</span>
                <strong>
                  {order.progress === undefined
                    ? t.listPlan(order.orderQty.toLocaleString())
                    : t.listQty(
                        order.progress.goodQty.toLocaleString(),
                        order.orderQty.toLocaleString(),
                      )}
                </strong>
                {onNext !== null && <PuIcon name="chevr" />}
              </button>
            ))}
            {hasPager && pages > 1 && (
              <PuPager
                total={listTotal}
                page={Math.min(shownPage, pages)}
                pages={pages}
                label={t.listPageNav}
                onPage={(chosen) => {
                  setPageChosen(true);
                  setPage(chosen);
                }}
              />
            )}
          </div>
        ))}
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
  withHints = false,
}: {
  titleId: string;
  locked: boolean;
  pending: readonly RemainingEntry[];
  withHints?: boolean;
}) => {
  const { go } = usePopNavigation();
  const total = pending.reduce((sum, entry) => sum + entry.count, 0);
  const listRef = useRef<HTMLDivElement>(null);
  const fit = useFitRows(listRef, { rowSelector: '.home-row-link' });
  const hasPager = fit.paged >= 1 && pending.length > fit.all;
  const shown = useClientPage(pending, hasPager ? fit.paged : fit.all);

  return (
    <PuSection
      labelId={titleId}
      title={t.remainingTitle}
      className="home-remaining"
      head={total > 0 ? <span className="home-rem-badge">{total}</span> : undefined}
    >
      {pending.length === 0 ? (
        <PuEmpty icon="ok" title={t.remainingNone} />
      ) : (
        <div ref={listRef} className="home-rows pu-fit">
          {shown.items.map(({ screen, count }) => (
            <button
              key={screen.path}
              type="button"
              className="home-row-link"
              aria-label={messages.popChrome.remaining.count(screen.name, count)}
              disabled={locked}
              onClick={() => {
                go(screen);
              }}
            >
              <span>{screen.name}</span>
              {withHints && t.remainingHints[screen.path] !== undefined && (
                <span className="hint">{t.remainingHints[screen.path]}</span>
              )}
              <strong>{t.remainingCount(count)}</strong>
              <PuIcon name="chevr" />
            </button>
          ))}
          {hasPager && shown.pages > 1 && (
            <PuPager
              total={shown.total}
              page={shown.page}
              pages={shown.pages}
              label={t.remainingPageNav}
              onPage={shown.setPage}
            />
          )}
        </div>
      )}
    </PuSection>
  );
};

const timeOf = (iso: string): string => {
  const at = new Date(iso);
  return `${pad(at.getHours())}:${pad(at.getMinutes())}`;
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
  const summary = stock.isError ? undefined : stock.data;
  const figures = [
    { key: 'items', label: t.stockItems, value: summary && t.stockItemCount(summary.itemCount) },
    { key: 'lots', label: t.stockLots, value: summary && t.stockLotCount(summary.lotCount) },
  ];

  return (
    <PuSection
      labelId={titleId}
      title={t.stockTitle}
      className="home-stock"
      meta={
        summary === undefined ? undefined : (
          <span className="home-hint">{t.stockAsOf(timeOf(summary.asOf))}</span>
        )
      }
    >
      {stock.isError ? (
        <PuNote tone="bad">{t.stockFailed}</PuNote>
      ) : (
        <div className="home-stock-figs">
          {figures.map((figure) => (
            <div key={figure.key} className="home-stock-fig">
              <small>{figure.label}</small>
              <strong>{figure.value ?? '–'}</strong>
            </div>
          ))}
        </div>
      )}
      <PuButton
        className="home-stock-open"
        disabled={locked}
        onClick={() => {
          go(stockScreen);
        }}
      >
        {t.stockOpen}
      </PuButton>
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

  const tilesStyle = {
    '--home-tile-rows': String(Math.max(1, Math.ceil(access.screens.length / TILE_COLUMNS))),
  } as CSSProperties;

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

      {isWarehouse ? (
        <div className={puCx('home-top', 'is-warehouse', stockScreen === null && 'is-solo')}>
          <RemainingCard titleId={`${titleId}-rem`} locked={isLocked} pending={pending} withHints />
          {stockScreen !== null && (
            <StockCard
              titleId={`${titleId}-stock`}
              warehouseId={warehouseId}
              stockScreen={stockScreen}
              locked={isLocked}
            />
          )}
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
        grow={false}
        className="home-shortcuts"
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
                size="sm"
                onClick={() => {
                  savePaths(null);
                }}
              >
                {t.editReset}
              </PuButton>
              <PuButton
                size="sm"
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
          <div className="home-tiles is-edit" style={tilesStyle}>
            {access.screens.map((screen) => {
              const picked = paths.includes(screen.path);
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
                  {picked && (
                    <span className="chk">
                      <PuIcon name="ok" />
                    </span>
                  )}
                  {iconOf(screen)}
                  <span className="name">{screen.name}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="home-tiles" style={tilesStyle}>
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
                  {count > 0 && (
                    <span className="cnt" aria-hidden="true">
                      <PuCount>{count}</PuCount>
                    </span>
                  )}
                  {iconOf(screen)}
                  <span className="name">{screen.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </PuSection>
    </PuScreen>
  );
};
