import { Badge, Button, Chip } from '@crefle/web-ui';
import { messages, named } from '@omf-mes/i18n';
import { useQueryClient, type Query, type QueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { useApiClient } from './api-context';
import { useAccessiblePopScreens } from './pop-access';
import { usePopIdentity } from './pop-identity';
import { usePopConnection } from './pop-online';
import {
  POP_ENTRY_SCREEN_PATH,
  POP_HOME_PATH,
  POP_SCREEN_GROUPS,
  POP_SETTINGS_PATH,
  POP_SETTINGS_TABS,
  POP_WORK_ENTRY_PATH,
  popSettingsPath,
  popSettingsTabOf,
  type PopScreen,
  type PopScreenGroupKey,
} from './pop-screen-catalog';
import { isLabelHubPath, mergeLabelScreens } from './pop-label-hub';
import { useTerminalWarehouse } from './pop-terminal-warehouse';
import { usePopViewMode } from './pop-view-mode';
import { PopWarehouseSwitch } from './pop-warehouse-switch';
import { PopLocaleSwitch } from './pop-locale-switch';
import { PopVersionTag } from './pop-update';
import { usePopTabCounts, usePopWorkCounts, type PopWorkCounts } from './pop-work-counts';
import { PRODUCTION_TAB_PATHS, isProductionTabPath } from './pop-production-tabs';
import { PopWorkBar, workOrderIdOf } from './pop-work-steps';
import { usePopWorkOrderCancelWatch } from './pop-work-order-cancel-watch';
import { setWorkerSession, useWorkerSession } from './worker-session';

const isReferenceQuery = (query: Query): boolean =>
  query.observers.length > 0 &&
  query.observers.every((observer) => {
    const { staleTime } = observer.options;
    return staleTime === Infinity || staleTime === 'static';
  });

export const refreshScreen = (queryClient: QueryClient): Promise<void> =>
  queryClient.invalidateQueries({
    type: 'active',
    predicate: (query) => !isReferenceQuery(query),
  });

const nav = messages.popChrome.nav;
const remainingText = messages.popChrome.remaining;
const headerText = messages.popChrome.header;
const common = messages.common.connection;
const settingsText = messages.popChrome.settingsScreen;

export const countOf = (screen: PopScreen, counts: PopWorkCounts['counts']): number =>
  screen.countKey === undefined ? 0 : (counts?.[screen.countKey] ?? 0);

const WorkBadge = ({ count, max = 9 }: { count: number; max?: number }) =>
  count > 0 ? (
    <Badge count={count} max={max} tone="neutral" className="pop-work-badge" aria-hidden="true" />
  ) : null;

const TAB_COUNT_MAX = 999;

export const destinationOf = (screen: PopScreen, search: string): string => {
  const workOrderId = new URLSearchParams(search).get('workOrderId');
  const hasWorkOrder = workOrderId !== null && workOrderId !== '';
  if (screen.workFlow !== undefined && !hasWorkOrder) return POP_WORK_ENTRY_PATH;
  if (screen.acceptsWorkOrderId !== true || !hasWorkOrder) return screen.path;

  return `${screen.path}?workOrderId=${encodeURIComponent(workOrderId)}`;
};

export interface PopNavigation {
  pathname: string;
  search: string;
  screenPathOf: (path: string) => string;
  access: ReturnType<typeof useAccessiblePopScreens>;
  workCounts: PopWorkCounts;
  pending: { screen: PopScreen; count: number }[];
  tabCount: (screen: PopScreen) => number;
  total: number;
  go: (screen: PopScreen) => void;
}

export const usePopNavigation = (): PopNavigation => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const granted = useAccessiblePopScreens();
  const { workerNo, plantId = null, warehouseId = null } = usePopIdentity();
  const isPc = usePopViewMode(warehouseId) === 'pc';
  const screens = isPc
    ? mergeLabelScreens(granted.screens)
    : granted.screens.filter((screen) => screen.pcOnly !== true);
  const access = { ...granted, screens };
  const hubPath = isPc ? screens.find((each) => isLabelHubPath(each.path))?.path : null;
  const screenPathOf = (path: string): string =>
    hubPath != null && isLabelHubPath(path) ? hubPath : path;
  const canCount = workerNo !== null && access.state === 'ready';
  const workCounts = usePopWorkCounts(canCount);
  const tabCounts = usePopTabCounts(
    canCount,
    plantId,
    granted.screens.map((screen) => screen.path),
    { isOn: isPc, warehouseId },
  );
  const ownCount = (screen: PopScreen): number =>
    canCount ? countOf(screen, workCounts.counts) + (tabCounts[screen.path] ?? 0) : 0;
  const tabCount = (screen: PopScreen): number =>
    granted.screens
      .filter((each) => screenPathOf(each.path) === screen.path)
      .reduce((sum, each) => sum + ownCount(each), 0);
  const countForTotal =
    warehouseId === null ? (screen: PopScreen) => countOf(screen, workCounts.counts) : ownCount;
  const pending = (canCount ? granted.screens : [])
    .map((screen) => ({ screen, count: countForTotal(screen) }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count);

  return {
    pathname: screenPathOf(pathname),
    search,
    screenPathOf,
    access,
    workCounts,
    pending,
    total: pending.reduce((sum, entry) => sum + entry.count, 0),
    tabCount,
    go: (screen: PopScreen) => {
      if (screen.path === pathname) return;
      void navigate(destinationOf(screen, search));
    },
  };
};

export const navIcon = (path: ReactNode): ReactNode => (
  <svg
    className="pop-nav-icon"
    viewBox="0 0 24 24"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {path}
  </svg>
);

const HOME_ICON = navIcon(
  <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
);

export const GROUP_ICONS: Record<PopScreenGroupKey, ReactNode> = {
  warehouse: navIcon(
    <>
      <path d="M3 21V9l9-5 9 5v12" />
      <path d="M7 21v-8h10v8M7 17h10" />
    </>,
  ),
  production: navIcon(
    <>
      <path d="M3 21V10l5 3v-3l5 3V6l5-3v18z" />
      <path d="M3 21h18" />
    </>,
  ),
  quality: navIcon(
    <>
      <path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" />
      <path d="m9 12 2 2 4-4" />
    </>,
  ),
  shipping: navIcon(
    <>
      <path d="M3 6h11v10H3zM14 10h4l3 3v3h-7" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="17" cy="18" r="2" />
    </>,
  ),
};

const CHEVRON = navIcon(<path d="m6 9 6 6 6-6" />);

const USER_ICON = navIcon(
  <>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
    <path d="M15.5 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2a6.5 6.5 0 0 1 3.5 5.8" />
  </>,
);

const REFRESH_ICON = navIcon(
  <>
    <path d="M20 12a8 8 0 1 1-2.34-5.66" />
    <path d="M20 4v5h-5" />
  </>,
);

const SETTINGS_ICON = navIcon(
  <>
    <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
    <circle cx="12" cy="12" r="3" />
  </>,
);

const pad2 = (value: number): string => String(value).padStart(2, '0');

export const formatRefreshedAt = (at: Date): string =>
  `${pad2(at.getMonth() + 1)}-${pad2(at.getDate())} ${pad2(at.getHours())}:${pad2(
    at.getMinutes(),
  )}:${pad2(at.getSeconds())}`;

export const quitPopScreen = (): void => {
  const shell = (globalThis as { pop?: { app?: { quit?: () => Promise<void> } } }).pop;

  if (typeof shell?.app?.quit === 'function') {
    void shell.app.quit();
    return;
  }

  window.close();
};

interface ChipTextProps {
  text: string;
  value: string | null;
}

const ChipText = ({ text, value }: ChipTextProps) => {
  const at = value === null || value === '' ? -1 : text.lastIndexOf(value);
  if (at <= 0) return <>{text}</>;
  return (
    <>
      <span className="pop-nav-top__chip-label">{text.slice(0, at).trim()}</span>{' '}
      <span className="pop-nav-top__chip-value">{text.slice(at)}</span>
    </>
  );
};

const TopBar = ({
  terminalCode,
  printer,
  update,
  statusRef,
  printerRef,
  onLogin,
}: {
  terminalCode: string | null;
  printer: ReactNode;
  update: ReactNode;
  statusRef?: (element: HTMLElement | null) => void;
  printerRef?: (element: HTMLElement | null) => void;
  onLogin?: () => void;
}) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { workerNo, equipment, warehouses = [] } = usePopIdentity();
  const warehouse = useTerminalWarehouse();
  const session = useWorkerSession();
  const { baseUrl } = useApiClient();
  const connection = usePopConnection(`${baseUrl}/health`);
  const queryClient = useQueryClient();
  const [refreshedAt, setRefreshedAt] = useState(() => new Date());

  useEffect(() => {
    setRefreshedAt(new Date());
  }, [pathname]);

  const workerName =
    session !== null && session.worker.workerNo === workerNo ? session.worker.workerName : null;
  const terminalText =
    terminalCode === null ? headerText.terminalUnknown : headerText.terminalLabel(terminalCode);

  const topRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const top = topRef.current;
    if (top === null) return undefined;
    const fit = () => {
      const chips = [...top.querySelectorAll<HTMLElement>('.pop-nav-top__chip')];
      top.classList.remove('is-stacked');
      top.classList.add('is-measuring');
      const natural = chips.map((chip) => chip.getBoundingClientRect().width);
      top.classList.remove('is-measuring');
      const cut = chips.some(
        (chip, index) => (natural[index] ?? 0) - chip.getBoundingClientRect().width > 0.05,
      );
      top.classList.toggle('is-stacked', cut);
    };
    fit();
    let alive = true;
    void document.fonts?.ready.then(() => {
      if (alive) fit();
    });
    if (typeof ResizeObserver === 'undefined') {
      return () => {
        alive = false;
      };
    }
    const observer = new ResizeObserver(fit);
    observer.observe(top);
    for (const item of top.children) {
      if (!item.classList.contains('pop-nav-top__chip')) observer.observe(item);
    }
    return () => {
      alive = false;
      observer.disconnect();
    };
  });

  return (
    <div className="pop-nav-top" ref={topRef}>
      <Chip
        variant="status"
        size="md"
        status={
          connection === 'online' ? 'success' : connection === 'offline' ? 'warning' : 'error'
        }
      >
        {connection === 'online'
          ? common.online
          : connection === 'offline'
            ? common.offline
            : common.serverDown}
      </Chip>
      <span className="pop-nav-top__brand">{nav.brand}</span>
      <PopVersionTag />
      <span className="pop-nav-top__chip pop-nav-top__terminal" title={terminalText}>
        <ChipText text={terminalText} value={terminalCode} />
      </span>
      {warehouse.kind === 'unset' && (
        <span className="pop-nav-top__chip pop-nav-top__warehouse">
          <ChipText
            text={headerText.warehouseUnset}
            value={
              headerText.warehouseUnset.startsWith(headerText.warehouseLabel('', null))
                ? headerText.warehouseUnset.slice(headerText.warehouseLabel('', null).length)
                : null
            }
          />
        </span>
      )}
      {warehouse.kind === 'set' && warehouse.code !== null && warehouses.length > 1 && (
        <PopWarehouseSwitch
          warehouses={warehouses}
          title={headerText.warehouseLabel(warehouse.code, warehouse.name)}
        >
          <ChipText
            text={headerText.warehouseLabel(warehouse.code, warehouse.name)}
            value={named(warehouse.name, warehouse.code)}
          />
        </PopWarehouseSwitch>
      )}
      {warehouse.kind === 'set' && warehouse.code !== null && warehouses.length <= 1 && (
        <span
          className="pop-nav-top__chip pop-nav-top__warehouse"
          title={headerText.warehouseLabel(warehouse.code, warehouse.name)}
        >
          <ChipText
            text={headerText.warehouseLabel(warehouse.code, warehouse.name)}
            value={named(warehouse.name, warehouse.code)}
          />
        </span>
      )}
      {equipment !== null && (
        <span
          className="pop-nav-top__chip pop-nav-top__equipment"
          title={headerText.equipmentTitle(
            equipment.equipmentCode ?? '',
            equipment.equipmentName ?? '',
          )}
        >
          <ChipText
            text={headerText.equipmentLabel(
              equipment.equipmentCode ?? `#${String(equipment.equipmentId)}`,
              equipment.equipmentName ?? '',
            )}
            value={
              (equipment.equipmentName ?? '').trim() === ''
                ? (equipment.equipmentCode ?? `#${String(equipment.equipmentId)}`)
                : (equipment.equipmentName ?? '')
            }
          />
        </span>
      )}
      <span className="pop-nav-top__status" ref={statusRef} />
      <PopLocaleSwitch />
      <Button
        className={workerNo === null ? 'pop-logout pop-nav-top__login' : 'pop-logout'}
        variant="outlined"
        size="md"
        title={workerNo === null ? undefined : headerText.workerTitle(workerNo, workerName)}
        aria-label={`${workerNo === null ? messages.popChrome.login : messages.popChrome.userSwitch}: ${
          workerNo === null ? headerText.workerUnset : headerText.workerLabel(workerNo, workerName)
        }`}
        disabled={workerNo === null && onLogin === undefined}
        onClick={() => {
          if (workerNo === null) {
            onLogin?.();
            return;
          }
          setWorkerSession(null);
          void navigate(POP_ENTRY_SCREEN_PATH, { replace: true });
          onLogin?.();
        }}
      >
        {USER_ICON}
        {workerNo === null ? headerText.workerUnset : headerText.workerLabel(workerNo, workerName)}
        <span className="pop-nav-top__switch" aria-hidden>
          {workerNo === null ? messages.popChrome.login : messages.popChrome.switchShort}
        </span>
      </Button>
      {update}
      <span className="pop-nav-top__screen-printer" ref={printerRef} />
      {printer !== null && <span className="pop-nav-top__printer">{printer}</span>}
      <Button
        className="pop-logout pop-nav-top__icon-button"
        variant="outlined"
        size="md"
        aria-label={messages.popChrome.refresh}
        onClick={() => {
          void refreshScreen(queryClient).then(() => {
            setRefreshedAt(new Date());
          });
        }}
      >
        {REFRESH_ICON}
      </Button>
      <span className="pop-nav-top__refreshed">
        <span>{messages.popChrome.refreshedAt(formatRefreshedAt(refreshedAt).slice(0, 5))}</span>{' '}
        <span>{formatRefreshedAt(refreshedAt).slice(6)}</span>
      </span>
    </div>
  );
};

const SettingsTabs = ({ search }: { search: string }) => {
  const navigate = useNavigate();
  const current = popSettingsTabOf(search);

  return (
    <nav className="pop-nav-tabs pop-nav-tabs--settings" aria-label={settingsText.tabsLabel}>
      {POP_SETTINGS_TABS.map((tab) => (
        <button
          key={tab}
          type="button"
          className="pop-nav-tab"
          aria-current={tab === current ? 'page' : undefined}
          data-on={tab === current ? 'true' : undefined}
          onClick={() => {
            if (tab !== current) void navigate(popSettingsPath(tab), { replace: true });
          }}
        >
          {settingsText.tabs[tab]}
        </button>
      ))}
    </nav>
  );
};

export const PopScreenNav = ({
  terminalCode,
  printer = null,
  update = null,
  statusRef,
  printerRef,
  onLogin,
}: {
  terminalCode: string | null;
  printer?: ReactNode;
  update?: ReactNode;
  statusRef?: (element: HTMLElement | null) => void;
  printerRef?: (element: HTMLElement | null) => void;
  onLogin?: () => void;
}): ReactNode => {
  const navigate = useNavigate();
  const { pathname, search, access, workCounts, pending, total, go, tabCount } = usePopNavigation();
  const { workerNo, warehouseId = null } = usePopIdentity();
  const viewMode = usePopViewMode(warehouseId);
  const isLocked = workerNo === null;
  const current = access.screens.find((screen) => screen.path === pathname) ?? null;
  const [open, setOpen] = useState(false);
  const currentTab = useRef<HTMLButtonElement | null>(null);

  const tabsRow = useRef<HTMLElement | null>(null);
  const [tabsMore, setTabsMore] = useState({ start: false, end: false });

  useEffect(() => {
    currentTab.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [pathname, access.state]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    window.addEventListener('keydown', onKeyDown);

    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const isHome = pathname === POP_HOME_PATH;
  const isSettings = pathname === POP_SETTINGS_PATH;
  const entryScreen = access.screens.find((screen) => screen.path === POP_WORK_ENTRY_PATH) ?? null;
  const isTabOutsideCatalog =
    current !== null && current.workFlow === undefined && isProductionTabPath(pathname, search);
  const inWorkFlow =
    current !== null &&
    (current.workFlow !== undefined || current === entryScreen || isTabOutsideCatalog);
  const shownGroup =
    inWorkFlow && entryScreen !== null ? entryScreen.group : (current?.group ?? null);
  const tabPath =
    (current?.workFlow !== undefined || isTabOutsideCatalog) && entryScreen !== null
      ? entryScreen.path
      : pathname;
  const groups = POP_SCREEN_GROUPS.map((group) => {
    const all = access.screens.filter((screen) => screen.group === group.key);
    const screens = all.filter((screen) => screen.workFlow === undefined);
    const count = all.reduce((sum, screen) => sum + tabCount(screen), 0);
    return { ...group, screens, count };
  }).filter((group) => group.screens.length > 0);
  const tabs = groups.find((group) => group.key === shownGroup) ?? null;
  const workBarOrderId = inWorkFlow && current !== entryScreen ? workOrderIdOf(search) : null;
  usePopWorkOrderCancelWatch(workBarOrderId);
  const tabsKey = tabs === null ? '' : tabs.screens.map((screen) => screen.path).join('|');

  const resume = useRef<{
    workerNo: string | null;
    byGroup: Partial<Record<PopScreenGroupKey, string>>;
  }>({ workerNo, byGroup: {} });
  const currentAcceptsWorkOrder = current?.acceptsWorkOrderId === true;
  useEffect(() => {
    if (resume.current.workerNo !== workerNo) resume.current = { workerNo, byGroup: {} };
    if (shownGroup === null) return;
    const workOrderId = new URLSearchParams(search).get('workOrderId');
    if (currentAcceptsWorkOrder && workOrderId !== null && workOrderId !== '') {
      resume.current.byGroup[shownGroup] = `${pathname}${search}`;
    } else {
      delete resume.current.byGroup[shownGroup];
    }
  }, [pathname, search, workerNo, shownGroup, currentAcceptsWorkOrder]);
  const resumeOf = (group: PopScreenGroupKey): string | null => {
    const address =
      resume.current.workerNo === workerNo ? resume.current.byGroup[group] : undefined;
    if (address === undefined) return null;
    const path = address.split('?')[0];
    return access.screens.some((screen) => screen.path === path) ? address : null;
  };

  useEffect(() => {
    const row = tabsRow.current;

    if (row === null) return;

    const measure = () => {
      const max = row.scrollWidth - row.clientWidth;
      const start = row.scrollLeft > 1;
      const end = row.scrollLeft < max - 1;
      setTabsMore((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    };

    measure();
    row.addEventListener('scroll', measure, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(row);
    for (const tab of Array.from(row.children)) observer?.observe(tab);

    return () => {
      row.removeEventListener('scroll', measure);
      observer?.disconnect();
    };
  }, [tabsKey, workBarOrderId]);
  const reason =
    access.state === 'unknown' ? nav.unknown : access.state === 'empty' ? nav.empty : null;

  return (
    <div className="pop-nav" data-view={viewMode}>
      <TopBar
        terminalCode={terminalCode}
        printer={printer}
        update={update}
        statusRef={statusRef}
        printerRef={printerRef}
        onLogin={onLogin}
      />
      <div className="pop-nav-groups">
        <nav className="pop-nav-groups__list" aria-label={nav.groupsLabel}>
          {viewMode === 'pc' ? null : (
            <button
              type="button"
              className="pop-nav-group pop-nav-group--home"
              aria-current={isHome ? 'page' : undefined}
              data-on={isHome ? 'true' : undefined}
              onClick={() => {
                if (!isHome) void navigate(POP_HOME_PATH);
              }}
            >
              {HOME_ICON}
              {nav.home}
            </button>
          )}
          {groups.map((group) => (
            <button
              key={group.key}
              type="button"
              className="pop-nav-group"
              disabled={isLocked}
              aria-pressed={shownGroup === group.key}
              data-on={shownGroup === group.key ? 'true' : undefined}
              aria-label={group.count > 0 ? nav.groupCount(group.name, group.count) : undefined}
              onClick={() => {
                if (shownGroup === group.key) return;
                const back = resumeOf(group.key);
                if (back !== null) {
                  void navigate(back);
                  return;
                }
                const first = group.screens[0];
                if (first !== undefined) go(first);
              }}
            >
              {GROUP_ICONS[group.key]}
              {group.name}
              <WorkBadge count={group.count} max={TAB_COUNT_MAX} />
            </button>
          ))}
          {reason !== null && <span className="pop-nav-groups__reason">{reason}</span>}
        </nav>
        <button
          type="button"
          className="pop-nav-group pop-nav-group--settings"
          aria-current={isSettings ? 'page' : undefined}
          data-on={isSettings ? 'true' : undefined}
          onClick={() => {
            if (!isSettings) void navigate(POP_SETTINGS_PATH);
          }}
        >
          {SETTINGS_ICON}
          {settingsText.title}
        </button>
        <div className="pop-remaining">
          <button
            type="button"
            className="pop-remaining__button"
            aria-expanded={open}
            aria-haspopup="dialog"
            aria-label={remainingText.buttonLabel(total)}
            disabled={isLocked || access.state !== 'ready'}
            onClick={() => {
              if (!open) workCounts.refresh();
              setOpen(!open);
            }}
          >
            {remainingText.button}
            <span className="pop-remaining__total" aria-hidden="true">
              {total}
            </span>
            {CHEVRON}
          </button>
          {open && (
            <>
              <div
                className="pop-remaining__scrim"
                aria-hidden="true"
                onClick={() => {
                  setOpen(false);
                }}
              />
              <div
                className="pop-remaining__panel"
                role="dialog"
                aria-label={remainingText.title(total)}
              >
                <div className="pop-remaining__head">
                  <strong>{remainingText.title(total)}</strong>
                  <button
                    type="button"
                    className="pop-remaining__close"
                    aria-label={remainingText.close}
                    onClick={() => {
                      setOpen(false);
                    }}
                  >
                    ✕
                  </button>
                </div>
                {pending.length === 0 ? (
                  <p className="pop-remaining__none">{remainingText.none}</p>
                ) : (
                  <>
                    <p className="pop-remaining__hint">{remainingText.hint}</p>
                    {pending.map(({ screen, count }) => (
                      <button
                        key={screen.path}
                        type="button"
                        className="pop-remaining__item"
                        aria-label={remainingText.count(screen.name, count)}
                        aria-current={screen.path === pathname ? 'page' : undefined}
                        onClick={() => {
                          setOpen(false);
                          go(screen);
                        }}
                      >
                        <span className="pop-remaining__name">
                          <strong>{screen.name}</strong>
                          <small>
                            {POP_SCREEN_GROUPS.find((group) => group.key === screen.group)?.name}
                          </small>
                        </span>
                        <WorkBadge count={count} />
                        <span className="pop-remaining__move">{remainingText.move}</span>
                      </button>
                    ))}
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      {isSettings && <SettingsTabs search={search} />}
      {tabs !== null && workBarOrderId === null && (
        <nav
          ref={tabsRow}
          className="pop-nav-tabs"
          aria-label={nav.screensLabel(tabs.name)}
          data-more-start={tabsMore.start ? 'true' : undefined}
          data-more-end={tabsMore.end ? 'true' : undefined}
        >
          {tabs.screens.map((screen) => {
            const count = tabCount(screen);
            const on = screen.path === tabPath;
            return (
              <button
                key={screen.path}
                ref={on ? currentTab : undefined}
                type="button"
                className="pop-nav-tab"
                aria-current={on ? 'page' : undefined}
                data-on={on ? 'true' : undefined}
                aria-label={count > 0 ? remainingText.count(screen.name, count) : undefined}
                onClick={() => {
                  go(screen);
                }}
              >
                {screen.name}
                <WorkBadge count={count} max={TAB_COUNT_MAX} />
              </button>
            );
          })}
        </nav>
      )}
      {workBarOrderId !== null && (
        <PopWorkBar
          workOrderId={workBarOrderId}
          entry={entryScreen}
          tabs={access.screens.filter(
            (screen) =>
              screen.path === PRODUCTION_TAB_PATHS.result ||
              screen.workFlow === 'tab' ||
              screen.path === PRODUCTION_TAB_PATHS.downtime,
          )}
          during={access.screens.filter((screen) => screen.workFlow === 'during')}
          pathname={pathname}
          search={search}
          go={go}
          onLeave={() => {
            void navigate(POP_WORK_ENTRY_PATH);
          }}
        />
      )}
    </div>
  );
};
