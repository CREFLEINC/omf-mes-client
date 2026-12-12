import { useEffect, useState } from 'react';

import { CUT_HINT_DELAY_MS, HintBubble } from './cut-hint';

const CELL_SELECTOR = 'td, th, [role="cell"], [role="gridcell"], [role="columnheader"]';
const OWN_HINT_SELECTOR = '[data-cut-hint]';
const CLIPPING = new Set(['hidden', 'clip']);

interface Hint {
  anchor: HTMLElement;
  text: string;
}

const isClipped = (element: HTMLElement): boolean =>
  element.scrollWidth > element.clientWidth &&
  CLIPPING.has(window.getComputedStyle(element).overflowX);

export const findCutText = (target: Element): Hint | null => {
  if (target.closest(OWN_HINT_SELECTOR) !== null) return null;
  const cell = target.closest<HTMLElement>(CELL_SELECTOR);
  if (cell === null) return null;

  for (let element: Element | null = target; element !== null; element = element.parentElement) {
    if (element instanceof HTMLElement && isClipped(element)) {
      const text = (element.innerText || element.textContent || '').replace(/\s+/g, ' ').trim();
      return text === '' ? null : { anchor: element, text };
    }
    if (element === cell) break;
  }
  return null;
};

export const TableCutHint = () => {
  const [hint, setHint] = useState<Hint | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let anchor: HTMLElement | null = null;

    const clearTimer = (): void => {
      if (timer === null) return;
      clearTimeout(timer);
      timer = null;
    };
    const close = (): void => {
      clearTimer();
      anchor = null;
      setHint(null);
    };

    const onOver = (event: PointerEvent): void => {
      if (event.pointerType === 'touch' || !(event.target instanceof Element)) return;
      if (anchor?.contains(event.target) === true) return;
      const next = findCutText(event.target);
      close();
      if (next === null) return;
      anchor = next.anchor;
      timer = setTimeout(() => setHint(next), CUT_HINT_DELAY_MS);
    };
    const onOut = (event: PointerEvent): void => {
      if (anchor === null) return;
      const to = event.relatedTarget;
      if (to instanceof Node && anchor.contains(to)) return;
      close();
    };

    document.addEventListener('pointerover', onOver);
    document.addEventListener('pointerout', onOut);
    document.addEventListener('pointerdown', close, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('blur', close);
    return () => {
      clearTimer();
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerout', onOut);
      document.removeEventListener('pointerdown', close, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('blur', close);
    };
  }, []);

  return hint === null ? null : <HintBubble anchor={hint.anchor} text={hint.text} />;
};
