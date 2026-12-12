import type { ReactNode } from 'react';
import { useHref, useLinkClickHandler } from 'react-router';

import { HUB_ACTIONS_ID } from '../patterns/hub-actions';
import { localizedLabel } from '../patterns/localized-label';
import type { NavEntry, NavTab } from './nav-tree';

interface HubTabLinkProps {
  tab: NavTab;
  isActive: boolean;
  badge?: ReactNode;
}

const HubTabLink = ({ tab, isActive, badge }: HubTabLinkProps) => {
  const href = useHref(tab.to);
  const handleClick = useLinkClickHandler(tab.to);

  return (
    <a
      className="hub-tab"
      href={href}
      aria-current={isActive ? 'page' : undefined}
      onClick={handleClick}
    >
      {localizedLabel(tab)}
      {badge === undefined || badge === null ? null : (
        <span className="hub-tab-badge">{badge}</span>
      )}
    </a>
  );
};

export interface HubTabsProps {
  hub: NavEntry & { tabs: readonly NavTab[] };
  activePath: string;
  badgeOf?: (path: string) => ReactNode;
}

export const HubTabs = ({ hub, activePath, badgeOf }: HubTabsProps) => (
  <div className="hub-bar">
    <nav className="hub-tabs" aria-label={localizedLabel(hub)}>
      {hub.tabs.map((tab) => (
        <HubTabLink
          key={tab.to}
          tab={tab}
          isActive={tab.to === activePath}
          badge={badgeOf?.(tab.to)}
        />
      ))}
    </nav>
    <div id={HUB_ACTIONS_ID} className="hub-actions" />
  </div>
);
