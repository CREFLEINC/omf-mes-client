import { Icon } from '@crefle/web-ui';
import { useEffect, useRef } from 'react';

import { ignoreScannerEnter } from './scanner-enter';
import './action-menu.css';

export interface ActionMenuItem {
  icon: string;
  label: string;
  disabled?: boolean;
  onSelect: () => void;
}

export const ActionMenu = ({
  label,
  items,
  onClose,
  aboveBottomBar = false,
}: {
  label: string;
  items: readonly ActionMenuItem[];
  onClose: () => void;
  aboveBottomBar?: boolean;
}) => {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <>
      <div className="action-menu__scrim" onClick={onClose} />
      <div
        ref={ref}
        className={aboveBottomBar ? 'action-menu action-menu--above-bottom-bar' : 'action-menu'}
        role="menu"
        aria-label={label}
        onKeyDown={ignoreScannerEnter}
      >
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            className="action-menu__item"
            disabled={item.disabled}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
          >
            <Icon name={item.icon} size={20} />
            <span>{item.label}</span>
          </button>
        ))}
      </div>
    </>
  );
};
