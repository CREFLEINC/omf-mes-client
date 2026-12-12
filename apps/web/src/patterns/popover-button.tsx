import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export interface PopoverButtonProps {
  trigger: ReactNode;
  label?: string;
  className?: string;
  children: (close: () => void) => ReactNode;
}

const isInsideOwnedLayer = (root: HTMLElement | null, target: Node): boolean => {
  if (root === null) return false;
  return [...root.querySelectorAll('[aria-controls]')].some((owner) => {
    const layerId = owner.getAttribute('aria-controls');
    if (layerId === null || layerId === '') return false;
    return document.getElementById(layerId)?.contains(target) === true;
  });
};

export const PopoverButton = ({ trigger, label, className, children }: PopoverButtonProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!isOpen) return undefined;

    const handlePointerDown = (event: PointerEvent): void => {
      if (!(event.target instanceof Node)) return;
      if (rootRef.current?.contains(event.target) === true) return;
      if (isInsideOwnedLayer(rootRef.current, event.target)) return;
      setIsOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      setIsOpen(false);
      buttonRef.current?.focus();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const close = (): void => setIsOpen(false);

  return (
    <div className={className === undefined ? 'popover' : `popover ${className}`} ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="popover-trigger"
        aria-label={label}
        title={label}
        aria-expanded={isOpen}
        aria-controls={isOpen ? panelId : undefined}
        onClick={() => setIsOpen((open) => !open)}
      >
        {trigger}
      </button>
      {isOpen ? (
        <div id={panelId} className="popover-panel">
          {children(close)}
        </div>
      ) : null}
    </div>
  );
};

export const MoreMenu = ({
  className,
  label = messages.common.shell.moreActions,
  children,
}: {
  className?: string;
  label?: string;
  children: (close: () => void) => ReactNode;
}) => (
  <PopoverButton
    className={className === undefined ? 'more-menu' : `more-menu ${className}`}
    label={label}
    trigger={<Icon name="more_horiz" size={20} />}
  >
    {children}
  </PopoverButton>
);
