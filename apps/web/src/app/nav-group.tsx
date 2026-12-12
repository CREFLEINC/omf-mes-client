import { Badge, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, type ReactNode } from 'react';

const t = messages.shellNav;

export interface NavGroupProps {
  label: string;
  icon: string;
  count: number;
  isOpen: boolean;
  isLocked?: boolean;
  onToggle: () => void;
  hasWork?: boolean;
  children: ReactNode;
}

export const NavGroup = ({
  label,
  icon,
  count,
  isOpen,
  isLocked = false,
  onToggle,
  hasWork = false,
  children,
}: NavGroupProps) => {
  const controlsId = useId();

  return (
    <div className="nav-group" role="group" aria-label={label}>
      <button
        type="button"
        className="nav-group-toggle"
        aria-expanded={isOpen}
        aria-controls={controlsId}
        aria-label={t.group.name(label, count)}
        title={label}
        disabled={isLocked}
        onClick={onToggle}
      >
        <Icon name={icon} size={24} className="nav-group-icon" />
        <span className="nav-group-label">{label}</span>
        {hasWork && !isOpen ? (
          <Badge dot className="nav-group-dot" aria-label={t.group.hasWork} role="img" />
        ) : null}
        <Icon
          name={isOpen ? 'expand_less' : 'expand_more'}
          size={20}
          className="nav-group-chevron"
        />
      </button>
      <div id={controlsId} className="nav-group-items">
        {isOpen ? children : null}
      </div>
    </div>
  );
};
