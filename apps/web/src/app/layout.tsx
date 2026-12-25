import {
  AppShell,
  Badge,
  Breadcrumb,
  Button,
  Icon,
  SearchInput,
  Sidebar,
  SidebarItem,
  Topbar,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useState, type ReactNode } from 'react';
import { useHref, useLinkClickHandler, useLocation } from 'react-router';

import { LocaleToggle } from '../patterns/locale-toggle';
import { AppVersionText } from '../patterns/app-version-text';
import { localizedLabel } from '../patterns/localized-label';
import { PASSWORD_CHANGE_PATH, useSession, useSignOut } from '../patterns/session';
import { OA_ONLY_PATHS, type PlantMode, useOaAccess, usePlantMode } from '../patterns/oa-access';
import { PageHubContext, type PageHub } from '../patterns/page-hub';
import { PopoverButton } from '../patterns/popover-button';
import { toWebAccess } from '../patterns/web-access';
import {
  filterNavGroups,
  filterNavGroupsByAccess,
  hasNoNavMatch,
  isNavEntryAllowed,
  matchesNavEntry,
} from './nav-filter';
import {
  APPROVAL_INBOX_PATH,
  NOTIFICATION_CENTER_PATH,
  useApprovalPendingCount,
  useNotificationUnreadCount,
} from './inbox-pending';
import { HubTabs } from './hub-tabs';
import {
  INBOUND_WORK_RECORD_PATH,
  useInboundFinalizePendingCount,
} from './inbound-finalize-pending';
import {
  IQC_PATH,
  OQC_PATH,
  PQC_PATH,
  useInspectionPendingCount,
  useIqcPendingCount,
} from './iqc-pending';
import { NavGroup } from './nav-group';
import { OpenScreenTabs, useOpenScreens } from './open-screen-tabs';
import {
  NAV_GROUPS,
  NAV_LEAD,
  navEntryPaths,
  navSidebarLabel,
  type NavEntry,
  type NavTab,
} from './nav-tree';
import { SHELL_BRAND } from './shell-label';

const t = messages.shellNav;

const shell = messages.common.shell;

const isPathActive = (pathname: string, to: string): boolean =>
  pathname === to || pathname.startsWith(`${to}/`);

const isEntryActive = (pathname: string, entry: NavEntry): boolean =>
  navEntryPaths(entry).some((path) => isPathActive(pathname, path));

const findActiveHub = (
  groups: readonly { items: readonly NavEntry[] }[],
  pathname: string,
): { hub: NavEntry & { tabs: readonly NavTab[] }; activePath: string } | null => {
  for (const group of groups) {
    for (const item of group.items) {
      const tabs = item.tabs;
      const activeTab = tabs?.find((tab) => isPathActive(pathname, tab.to));

      if (tabs !== undefined && activeTab !== undefined) {
        return { hub: { ...item, tabs }, activePath: activeTab.to };
      }
    }
  }

  return null;
};

const currentTabOnly = (
  pathname: string,
): { hub: NavEntry & { tabs: readonly NavTab[] }; activePath: string } | null => {
  const found = findActiveHub(NAV_GROUPS, pathname);
  if (found === null) return null;

  return {
    hub: { ...found.hub, tabs: found.hub.tabs.filter((tab) => tab.to === found.activePath) },
    activePath: found.activePath,
  };
};

const findSingleCrumb = (pathname: string): string[] | null => {
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (item.tabs !== undefined || item.ownCrumb === true || item.screenTabs === true) continue;
      const paths = [item.to, ...(item.alsoFor ?? [])];
      if (paths.some((path) => isPathActive(pathname, path))) {
        return [localizedLabel(group), localizedLabel(item)];
      }
    }
  }
  return null;
};

interface NavItemProps {
  to: string;
  paths?: readonly string[];
  icon: string;
  children: ReactNode;
  className?: 'sidebar-lead' | 'nav-child';
  badge?: ReactNode;
  title?: string;
}

const NavItem = ({ to, paths = [to], icon, children, className, badge, title }: NavItemProps) => {
  const href = useHref(to);
  const handleClick = useLinkClickHandler(to);
  const location = useLocation();
  const isActive = paths.some((path) => isPathActive(location.pathname, path));

  return (
    <SidebarItem
      icon={icon}
      href={href}
      active={isActive}
      onClick={handleClick}
      className={className}
      badge={badge}
      title={title}
    >
      {children}
    </SidebarItem>
  );
};

const findActiveGroupLabel = (pathname: string): string | null =>
  NAV_GROUPS.find((group) => group.items.some((item) => isEntryActive(pathname, item)))?.label ??
  null;

const AppVersionBadge = () => <AppVersionText className="topbar-version" />;

interface AppLayoutProps {
  children: ReactNode;
}

const PlantModeToggle = () => {
  const { mixed, mode, setMode } = usePlantMode();
  if (!mixed) return null;
  const options: readonly { value: PlantMode; label: string }[] = [
    { value: 'oa', label: messages.common.plantMode.oa },
    { value: 'parts', label: messages.common.plantMode.parts },
  ];
  return (
    <div
      className="split-orientation-toggle topbar-plant-mode"
      role="group"
      aria-label={messages.common.plantMode.label}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="split-orientation-option"
          aria-pressed={mode === option.value}
          onClick={() => {
            setMode(option.value);
          }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
};

const SessionActions = ({ userName }: { userName: string }) => {
  const { signOut, isSigningOut } = useSignOut();
  const passwordHref = useHref(PASSWORD_CHANGE_PATH);
  const handlePasswordClick = useLinkClickHandler(PASSWORD_CHANGE_PATH);

  return (
    <div className="topbar-session">
      <PlantModeToggle />
      <LocaleToggle />
      <PopoverButton
        className="session-menu"
        trigger={
          <>
            <span>{userName}</span>
            <Icon name="expand_more" size={18} />
          </>
        }
      >
        {(close) => (
          <>
            <a
              className="topbar-link"
              href={passwordHref}
              onClick={(event) => {
                handlePasswordClick(event);
                close();
              }}
            >
              {messages.session.actions.changePassword}
            </a>
            <Button variant="text" size="sm" onClick={signOut} disabled={isSigningOut}>
              {messages.session.actions.signOut}
            </Button>
          </>
        )}
      </PopoverButton>
    </div>
  );
};

export const AppLayout = ({ children }: AppLayoutProps) => {
  const { session } = useSession();

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  const [query, setQuery] = useState('');

  const { pathname } = useLocation();
  const activeGroupLabel = findActiveGroupLabel(pathname);

  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(
    () => new Set(activeGroupLabel === null ? [] : [activeGroupLabel]),
  );

  useEffect(() => {
    if (activeGroupLabel === null) return;

    setOpenGroups((previous) =>
      previous.has(activeGroupLabel) ? previous : new Set(previous).add(activeGroupLabel),
    );
  }, [activeGroupLabel]);

  useEffect(() => {
    setQuery('');
  }, [pathname]);

  const openGroupFromRail = (label: string): void => {
    setIsSidebarCollapsed(false);
    setOpenGroups((previous) => (previous.has(label) ? previous : new Set(previous).add(label)));
  };

  const toggleGroup = (label: string): void => {
    setOpenGroups((previous) => {
      const next = new Set(previous);

      if (!next.delete(label)) next.add(label);

      return next;
    });
  };

  const activeQuery = isSidebarCollapsed ? '' : query;

  const isSearching = activeQuery.trim() !== '';

  const oaAccess = useOaAccess();
  const permissionAccess = toWebAccess(session?.permissions);
  const access = {
    ...permissionAccess,
    allows: (path: string) =>
      !(oaAccess === 'not-oa' && OA_ONLY_PATHS.has(path)) && permissionAccess.allows(path),
  };
  const allowedGroups = filterNavGroupsByAccess(NAV_GROUPS, access);

  const iqcCount = useIqcPendingCount(access.allows(IQC_PATH));
  const iqcBadge: ReactNode =
    iqcCount !== undefined && iqcCount > 0 ? (
      <Badge count={iqcCount} max={9} aria-label={t.iqcPending(iqcCount)} />
    ) : null;
  const pqcCount = useInspectionPendingCount('PQC', access.allows(PQC_PATH));
  const oqcCount = useInspectionPendingCount('OQC', access.allows(OQC_PATH));
  const pendingBadge = (count: number | undefined, label: (count: number) => string): ReactNode =>
    count !== undefined && count > 0 ? (
      <Badge count={count} max={9} aria-label={label(count)} />
    ) : null;
  const finalizePendingCount = useInboundFinalizePendingCount(
    access.allows(INBOUND_WORK_RECORD_PATH),
  );
  const tabBadgeOf = (path: string): ReactNode =>
    path === IQC_PATH
      ? iqcBadge
      : path === PQC_PATH
        ? pendingBadge(pqcCount, t.pqcPending)
        : path === OQC_PATH
          ? pendingBadge(oqcCount, t.oqcPending)
          : path === INBOUND_WORK_RECORD_PATH
            ? pendingBadge(finalizePendingCount, t.inboundFinalizePending)
            : null;
  const hubCount = (iqcCount ?? 0) + (pqcCount ?? 0) + (oqcCount ?? 0);
  const hubBadge = pendingBadge(hubCount, t.inspectionPending);
  const approvalCount = useApprovalPendingCount(access.allows(APPROVAL_INBOX_PATH));
  const approvalBadge = pendingBadge(approvalCount, t.approvalPending);
  const unreadCount = useNotificationUnreadCount(access.allows(NOTIFICATION_CENTER_PATH));
  const unreadBadge = pendingBadge(unreadCount, t.notificationUnread);
  const badgeOf = (paths: readonly string[]): ReactNode =>
    paths.includes(IQC_PATH) || paths.includes(PQC_PATH) || paths.includes(OQC_PATH)
      ? hubBadge
      : paths.includes(APPROVAL_INBOX_PATH)
        ? approvalBadge
        : paths.includes(NOTIFICATION_CENTER_PATH)
          ? unreadBadge
          : null;
  const isLeadAllowed = isNavEntryAllowed(NAV_LEAD, access);

  const allowedEntries = [
    ...(isLeadAllowed ? [NAV_LEAD] : []),
    ...allowedGroups.flatMap((group) => group.items),
  ];

  const visibleGroups = filterNavGroups(allowedGroups, activeQuery);
  const openScreens = useOpenScreens(session?.userId ?? null, (entry) =>
    allowedEntries.some((allowed) => allowed.to === entry.to),
  );

  const activeHub = findActiveHub(allowedGroups, pathname) ?? currentTabOnly(pathname);
  const hubTabs =
    activeHub !== null && activeHub.hub.tabs.length > 0 && activeHub.hub.inlineTabs !== true ? (
      <HubTabs hub={activeHub.hub} activePath={activeHub.activePath} badgeOf={tabBadgeOf} />
    ) : null;
  const singleCrumb = hubTabs === null ? findSingleCrumb(pathname) : null;
  const pageCrumb =
    singleCrumb === null ? null : (
      <div className="page-crumb-bar">
        <Breadcrumb
          aria-label={messages.common.shell.breadcrumb}
          items={singleCrumb.map((label) => ({ label }))}
        />
      </div>
    );
  const pageHub: PageHub | null =
    hubTabs !== null && activeHub !== null ? { title: localizedLabel(activeHub.hub) } : null;
  const isLeadVisible = isLeadAllowed && matchesNavEntry(NAV_LEAD, activeQuery);

  return (
    <AppShell
      className="app-shell"
      data-nav-group={activeGroupLabel ?? undefined}
      mainLabel={shell.main}
      skipLinkLabel={shell.skipToMain}
      collapsed={isSidebarCollapsed}
      onCollapsedChange={setIsSidebarCollapsed}
      topbar={
        <Topbar
          className="app-topbar"
          brand={
            <>
              <span className="topbar-brand">
                <strong>{localizedLabel(SHELL_BRAND)}</strong>
                <AppVersionBadge />
              </span>
              <OpenScreenTabs state={openScreens} />
            </>
          }
          actions={session === null ? undefined : <SessionActions userName={session.userName} />}
        />
      }
      sidebar={
        <Sidebar
          aria-label={shell.mainMenu}
          collapsed={isSidebarCollapsed}
          onCollapsedChange={setIsSidebarCollapsed}
          header={
            isSidebarCollapsed ? undefined : (
              <SearchInput
                size="sm"
                fullWidth
                aria-label={t.search.label}
                placeholder={t.search.placeholder}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onClear={() => setQuery('')}
                clearLabel={messages.common.clear}
              />
            )
          }
        >
          {isLeadVisible ? (
            <NavItem
              to={openScreens.hrefOf(NAV_LEAD)}
              paths={[NAV_LEAD.to]}
              icon={NAV_LEAD.icon}
              className="sidebar-lead"
              title={localizedLabel(NAV_LEAD)}
            >
              {localizedLabel(NAV_LEAD)}
            </NavItem>
          ) : null}
          {isSidebarCollapsed
            ? visibleGroups.map((group) => (
                <SidebarItem
                  key={group.label}
                  icon={group.icon}
                  active={group.label === activeGroupLabel}
                  badge={
                    group.items.some((item) => badgeOf(navEntryPaths(item)) !== null) ? (
                      <Badge dot aria-label={t.group.hasWork} role="img" />
                    ) : undefined
                  }
                  onClick={() => openGroupFromRail(group.label)}
                >
                  {localizedLabel(group)}
                </SidebarItem>
              ))
            : visibleGroups.map((group) => {
                const isOpen = isSearching || openGroups.has(group.label);

                return (
                  <NavGroup
                    key={group.label}
                    label={localizedLabel(group)}
                    icon={group.icon}
                    count={group.items.reduce((sum, item) => sum + navEntryPaths(item).length, 0)}
                    isOpen={isOpen}
                    isLocked={isSearching}
                    onToggle={() => toggleGroup(group.label)}
                    hasWork={group.items.some((item) => badgeOf(navEntryPaths(item)) !== null)}
                  >
                    {group.items.map((item) => (
                      <NavItem
                        key={`${item.to} ${item.label}`}
                        to={openScreens.hrefOf(item)}
                        paths={navEntryPaths(item)}
                        icon={item.icon}
                        className="nav-child"
                        badge={badgeOf(navEntryPaths(item))}
                        title={localizedLabel(item)}
                      >
                        {navSidebarLabel(item)}
                      </NavItem>
                    ))}
                  </NavGroup>
                );
              })}
          {hasNoNavMatch(allowedEntries, activeQuery) ? (
            <p className="nav-search-empty">{t.search.empty}</p>
          ) : null}
        </Sidebar>
      }
    >
      {hubTabs ?? pageCrumb}
      <PageHubContext.Provider value={pageHub}>{children}</PageHubContext.Provider>
    </AppShell>
  );
};
