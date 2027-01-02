import { Icon } from '@crefle/web-ui';
import { useEffect, useId, useRef, type ReactNode } from 'react';

import { Button } from './button';
import './bottom-action-bar.css';

export interface BottomAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  busy?: boolean;
}

export interface PrimaryBottomAction extends BottomAction {
  note?: string | undefined;
  lockReason?: string;
}

export interface SecondaryBottomAction extends BottomAction {
  icon?: string;
  menuOpen?: boolean;
}

export interface BottomActionBarProps {
  primary?: PrimaryBottomAction;
  secondary?: SecondaryBottomAction;
  alternatives?: [BottomAction, BottomAction];
  prompt?: ReactNode;
  compact?: boolean;
}

export const BottomActionBar = ({
  primary,
  secondary,
  alternatives,
  prompt,
  compact = false,
}: BottomActionBarProps) => {
  const reasonId = useId();
  const locked = primary?.disabled === true && primary.lockReason !== undefined;
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const bar = barRef.current;

    if (bar === null) {
      return;
    }

    const root = document.documentElement;
    const record = () => {
      root.style.setProperty('--bottom-action-bar-height', `${String(bar.offsetHeight)}px`);
    };

    record();

    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(record) : null;
    observer?.observe(bar);

    return () => {
      observer?.disconnect();
      root.style.removeProperty('--bottom-action-bar-height');
    };
  }, []);

  return (
    <div
      ref={barRef}
      className={compact ? 'bottom-action-bar bottom-action-bar--compact' : 'bottom-action-bar'}
    >
      {prompt === undefined ? null : <div className="bottom-action-bar__prompt">{prompt}</div>}
      {locked ? (
        <p id={reasonId} className="bottom-action-bar__reason">
          <Icon name="lock" size={16} />
          <span>{primary?.lockReason}</span>
        </p>
      ) : null}
      {primary === undefined ? null : (
        <Button
          variant="filled"
          size="2xl"
          className="bottom-action-bar__button"
          disabled={primary.disabled}
          loading={primary.busy}
          note={primary.note}
          aria-describedby={locked ? reasonId : undefined}
          onClick={primary.onClick}
        >
          {primary.label}
        </Button>
      )}
      {secondary === undefined ? null : (
        <Button
          variant="outlined"
          size="xl"
          className={
            secondary.menuOpen === undefined
              ? 'bottom-action-bar__button'
              : 'bottom-action-bar__button bottom-action-bar__button--menu'
          }
          aria-label={secondary.menuOpen === undefined ? undefined : secondary.label}
          aria-haspopup={secondary.menuOpen === undefined ? undefined : 'menu'}
          aria-expanded={secondary.menuOpen}
          disabled={secondary.disabled}
          loading={secondary.busy}
          leadingIcon={
            secondary.icon === undefined ? undefined : <Icon name={secondary.icon} size={20} />
          }
          onClick={secondary.onClick}
        >
          {secondary.menuOpen === undefined ? secondary.label : <Icon name="more_vert" size={28} />}
        </Button>
      )}
      {alternatives === undefined ? null : (
        <div className="bottom-action-bar__alternatives">
          {alternatives.map((each) => (
            <Button
              key={each.label}
              variant="outlined"
              size="lg"
              className="bottom-action-bar__button"
              disabled={each.disabled}
              loading={each.busy}
              onClick={each.onClick}
            >
              {each.label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
};
