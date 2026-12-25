import './open-screen-tabs.css';

import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useRef, useState } from 'react';
import { useHref, useLinkClickHandler, useLocation, useNavigate } from 'react-router';

import { navSidebarLabel, type NavEntry } from './nav-tree';
import {
  canCloseScreen,
  closeOpenScreen,
  closeOtherScreens,
  readOpenScreens,
  screenEntryByKey,
  screenEntryOf,
  withOpenScreen,
  writeOpenScreens,
  type OpenScreen,
} from './open-screens';

const t = messages.shellNav.openScreens;

export interface OpenScreensState {
  screens: readonly OpenScreen[];
  activeKey: string | null;
  hrefOf: (entry: NavEntry) => string;
  close: (key: string) => void;
  closeOthers: () => void;
}

interface StoredScreens {
  userId: number | null;
  screens: readonly OpenScreen[];
  closingKey: string | null;
}

export const useOpenScreens = (
  userId: number | null,
  isAllowed: (entry: NavEntry) => boolean,
): OpenScreensState => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const activeEntry = screenEntryOf(pathname);
  const activeKey = activeEntry === null ? null : activeEntry.to;
  const href = `${pathname}${search}`;
  const [stored, setStored] = useState<StoredScreens>(() => ({
    userId,
    screens: userId === null ? [] : readOpenScreens(userId),
    closingKey: null,
  }));
  const owned =
    stored.userId === userId ? stored.screens : userId === null ? [] : readOpenScreens(userId);
  const closingKey = stored.closingKey === activeKey ? activeKey : null;
  const current =
    activeKey === null || closingKey !== null ? owned : withOpenScreen(owned, activeKey, href);

  useEffect(() => {
    if (
      stored.userId === userId &&
      stored.screens === current &&
      stored.closingKey === closingKey
    ) {
      return;
    }
    setStored({ userId, screens: current, closingKey });
    if (userId !== null) writeOpenScreens(userId, current);
  }, [stored, userId, current, closingKey]);

  const save = (screens: readonly OpenScreen[], closing: string | null): void => {
    setStored({ userId, screens, closingKey: closing });
    if (userId !== null) writeOpenScreens(userId, screens);
  };

  const screens = current.filter((screen) => {
    const entry = screenEntryByKey(screen.key);
    return entry !== null && (screen.key === activeKey || isAllowed(entry));
  });

  return {
    screens,
    activeKey,
    hrefOf: (entry) =>
      entry.to === activeKey
        ? entry.to
        : (screens.find((screen) => screen.key === entry.to)?.href ?? entry.to),
    close: (key) => {
      const closed = closeOpenScreen(current, key, activeKey);
      if (closed.screens === current) return;
      save(closed.screens, closed.nextHref === null ? null : key);
      if (closed.nextHref !== null) void navigate(closed.nextHref);
    },
    closeOthers: () => {
      save(closeOtherScreens(current, activeKey), null);
    },
  };
};

interface OpenScreenTabProps {
  screen: OpenScreen;
  label: string;
  isActive: boolean;
  canClose: boolean;
  onClose: () => void;
}

const OpenScreenTab = ({ screen, label, isActive, canClose, onClose }: OpenScreenTabProps) => {
  const href = useHref(screen.href);
  const handleClick = useLinkClickHandler(screen.href);
  const tab = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = tab.current;
    if (!isActive || element === null || typeof element.scrollIntoView !== 'function') return;
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [isActive]);

  return (
    <div ref={tab} className="open-screen-tab" data-active={isActive ? '' : undefined}>
      <a
        className="open-screen-link"
        href={href}
        aria-current={isActive ? 'page' : undefined}
        onClick={handleClick}
      >
        {label}
      </a>
      {canClose && (
        <button
          type="button"
          className="open-screen-close"
          aria-label={t.close(label)}
          onClick={onClose}
        >
          <Icon name="close" size={16} />
        </button>
      )}
    </div>
  );
};

export const OpenScreenTabs = ({ state }: { state: OpenScreensState }) => {
  const { screens, activeKey, close, closeOthers } = state;
  if (screens.length === 0) return null;

  return (
    <div className="open-screens">
      <nav className="open-screen-tabs" aria-label={t.label}>
        {screens.map((screen) => {
          const entry = screenEntryByKey(screen.key);
          if (entry === null) return null;

          return (
            <OpenScreenTab
              key={screen.key}
              screen={screen}
              label={navSidebarLabel(entry)}
              isActive={screen.key === activeKey}
              canClose={canCloseScreen(screens, screen.key, activeKey)}
              onClose={() => {
                close(screen.key);
              }}
            />
          );
        })}
      </nav>
      {screens.some((screen) => screen.key !== activeKey) && activeKey !== null && (
        <button type="button" className="open-screens-close-others" onClick={closeOthers}>
          {t.closeOthers}
        </button>
      )}
    </div>
  );
};
