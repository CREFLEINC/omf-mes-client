import { useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';

const MIN_WIDTH = 768;
const EDGE = 32;
const KEY_STEP = 32;
const FULL_SCREEN_MAX = 768;

const maxWidth = (minWidth: number): number => Math.max(minWidth, window.innerWidth - EDGE);
const clampWidth = (width: number, minWidth: number): number =>
  Math.round(Math.min(maxWidth(minWidth), Math.max(minWidth, width)));

const readStored = (storageKey: string): number | null => {
  try {
    const value = Number(window.localStorage.getItem(storageKey));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
};

const store = (storageKey: string, width: number): void => {
  try {
    window.localStorage.setItem(storageKey, String(width));
  } catch {}
};

const resizeTo = (dialog: HTMLDialogElement, width: number): void => {
  dialog.style.width = `${String(width)}px`;
  dialog.style.maxWidth = `calc(100vw - ${String(EDGE)}px)`;
};

const swallowClickAfterDrag = (): void => {
  const swallow = (event: MouseEvent): void => event.stopPropagation();
  window.addEventListener('click', swallow, true);
  setTimeout(() => window.removeEventListener('click', swallow, true), 0);
};

export const DialogWidthGrip = ({
  label,
  storageKey,
  minWidth = MIN_WIDTH,
}: {
  label: string;
  storageKey: string;
  minWidth?: number;
}) => {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const dialogOf = (): HTMLDialogElement | null => anchorRef.current?.closest('dialog') ?? null;

  useLayoutEffect(() => {
    const stored = readStored(storageKey);
    const dialog = dialogOf();
    if (stored !== null && dialog !== null && window.innerWidth > FULL_SCREEN_MAX)
      resizeTo(dialog, clampWidth(stored, minWidth));
  }, [storageKey, minWidth]);

  const apply = (width: number): void => {
    const dialog = dialogOf();
    if (dialog === null) return;
    const next = clampWidth(width, minWidth);
    resizeTo(dialog, next);
    store(storageKey, next);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    const dialog = dialogOf();
    if (dialog === null) return;
    event.preventDefault();
    const handle = event.currentTarget;
    const side = handle.dataset.side === 'left' ? -1 : 1;
    const startX = event.clientX;
    const startWidth = dialog.getBoundingClientRect().width;
    const move = (moveEvent: globalThis.PointerEvent): void =>
      apply(startWidth + side * 2 * (moveEvent.clientX - startX));
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.classList.remove('dialog-width-resizing');
      handle.classList.remove('is-dragging');
      swallowClickAfterDrag();
    };
    document.body.classList.add('dialog-width-resizing');
    handle.classList.add('is-dragging');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const dialog = dialogOf();
    if (dialog === null) return;
    const side = event.currentTarget.dataset.side === 'left' ? -1 : 1;
    const width = dialog.getBoundingClientRect().width;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      apply(width + (event.key === 'ArrowRight' ? side : -side) * KEY_STEP);
    }
  };

  const reset = (): void => {
    const dialog = dialogOf();
    if (dialog === null) return;
    dialog.style.removeProperty('width');
    dialog.style.removeProperty('max-width');
    try {
      window.localStorage.removeItem(storageKey);
    } catch {}
  };

  const width = (): number => Math.round(dialogOf()?.getBoundingClientRect().width ?? 0);

  return (
    <span ref={anchorRef} className="dialog-width-grips">
      {(['left', 'right'] as const).map((side) => (
        <div
          key={side}
          className="dialog-width-grip"
          data-side={side}
          role="separator"
          aria-orientation="vertical"
          aria-label={label}
          title={label}
          aria-valuemin={minWidth}
          aria-valuemax={typeof window === 'undefined' ? minWidth : maxWidth(minWidth)}
          aria-valuenow={width()}
          tabIndex={0}
          onPointerDown={onPointerDown}
          onKeyDown={onKeyDown}
          onDoubleClick={reset}
        />
      ))}
    </span>
  );
};
