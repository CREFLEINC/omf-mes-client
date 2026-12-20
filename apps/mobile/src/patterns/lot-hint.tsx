import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';

import './lot-hint.css';

const HOLD_MS = 500;
const MOVE_PX = 10;

/** Full values live on the original label, including labels showing only a LOT suffix. */
export const LotHint = () => {
  const id = useId();
  const [hint, setHint] = useState<{ value: string; top: number; host: Element } | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let press: { source: HTMLElement; pointerId: number; x: number; y: number } | null = null;
    let shownSource: HTMLElement | null = null;
    let previousDescription: string | null = null;
    let suppressClick = false;

    const dismiss = () => {
      clearTimeout(timer);
      press = null;
      if (shownSource !== null) {
        if (previousDescription === null) shownSource.removeAttribute('aria-describedby');
        else shownSource.setAttribute('aria-describedby', previousDescription);
      }
      shownSource = null;
      setHint(null);
    };
    const sourceOf = (target: EventTarget | null) =>
      target instanceof Element ? target.closest<HTMLElement>('[data-full-lot]') : null;
    const down = (event: PointerEvent) => {
      dismiss();
      suppressClick = false;
      if (event.button !== 0 || event.isPrimary === false) return;
      const source = sourceOf(event.target);
      const value = source?.dataset.fullLot?.trim();
      if (source === null || !value) return;
      press = { source, pointerId: event.pointerId, x: event.clientX, y: event.clientY };
      timer = setTimeout(() => {
        if (press === null || !source.isConnected) return;
        suppressClick = true;
        shownSource = source;
        previousDescription = source.getAttribute('aria-describedby');
        source.setAttribute(
          'aria-describedby',
          [previousDescription, id].filter(Boolean).join(' '),
        );
        setHint({
          value,
          top: Math.max(12, Math.min(event.clientY + 24, window.innerHeight - 140)),
          // A modal dialog occupies the browser top layer; a body portal would be hidden behind it.
          host: source.closest('dialog[open]') ?? document.body,
        });
      }, HOLD_MS);
    };
    const move = (event: PointerEvent) => {
      if (
        press !== null &&
        event.pointerId === press.pointerId &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) > MOVE_PX
      )
        dismiss();
    };
    const up = (event: PointerEvent) => {
      if (press?.pointerId === event.pointerId) dismiss();
    };
    const click = (event: MouseEvent) => {
      if (!suppressClick) return;
      suppressClick = false;
      if (sourceOf(event.target) === null) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const context = (event: MouseEvent) => {
      if (sourceOf(event.target) !== null) event.preventDefault();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss();
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointermove', move, true);
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', up, true);
    document.addEventListener('click', click, true);
    document.addEventListener('contextmenu', context, true);
    document.addEventListener('keydown', key, true);
    document.addEventListener('scroll', dismiss, true);
    window.addEventListener('blur', dismiss);
    window.addEventListener('resize', dismiss);
    return () => {
      dismiss();
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('pointermove', move, true);
      document.removeEventListener('pointerup', up, true);
      document.removeEventListener('pointercancel', up, true);
      document.removeEventListener('click', click, true);
      document.removeEventListener('contextmenu', context, true);
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('blur', dismiss);
      window.removeEventListener('resize', dismiss);
    };
  }, [id]);

  return hint === null
    ? null
    : createPortal(
        <div id={id} role="tooltip" className="lot-hint" style={{ top: hint.top }}>
          {hint.value}
        </div>,
        hint.host,
      );
};
