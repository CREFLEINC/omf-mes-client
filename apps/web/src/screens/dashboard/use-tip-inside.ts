import { useEffect } from 'react';

const EDGE_GAP = 4;

const px = (value: string): number => Number.parseFloat(value) || 0;

const tipHostOf = (target: EventTarget | null): HTMLElement | null => {
  if (!(target instanceof Element)) return null;
  const host = target.closest('[data-tip]') ?? target.querySelector('[data-tip]');

  return host instanceof HTMLElement && host.closest('.dash-panel') !== null ? host : null;
};

const tipEdgesOf = (host: HTMLElement): Edges | null => {
  const tip = getComputedStyle(host, '::after');
  const width =
    px(tip.width) +
    (tip.boxSizing === 'border-box'
      ? 0
      : px(tip.paddingLeft) +
        px(tip.paddingRight) +
        px(tip.borderLeftWidth) +
        px(tip.borderRightWidth));
  if (tip.content === 'none' || tip.content === 'normal' || width <= 0) return null;
  const rect = host.getBoundingClientRect();
  if (tip.position === 'absolute') {
    const shift = tip.transform === 'none' ? 0 : new DOMMatrixReadOnly(tip.transform).m41;
    const left = rect.left + host.clientLeft + px(tip.left) + shift;

    return { left, right: left + width };
  }

  return { left: rect.right - width, right: rect.right };
};

interface Edges {
  left: number;
  right: number;
}

export const tipShiftOf = (tip: Edges, bounds: Edges): number => {
  if (tip.left < bounds.left || tip.right - tip.left > bounds.right - bounds.left)
    return bounds.left - tip.left;
  if (tip.right > bounds.right) return bounds.right - tip.right;

  return 0;
};

export const useTipInside = (): void => {
  useEffect(() => {
    const place = (event: Event): void => {
      const host = tipHostOf(event.target);
      if (host === null) return;
      requestAnimationFrame(() => {
        const edges = tipEdgesOf(host);
        const card = host.closest('.dash-panel')?.getBoundingClientRect();
        if (edges === null || card === undefined) return;
        const shift = tipShiftOf(edges, {
          left: Math.max(card.left, 0) + EDGE_GAP,
          right: Math.min(card.right, document.documentElement.clientWidth) - EDGE_GAP,
        });
        if (shift === 0) host.style.removeProperty('--tip-shift');
        else host.style.setProperty('--tip-shift', `${String(Math.round(shift))}px`);
      });
    };
    document.addEventListener('pointerover', place);
    document.addEventListener('focusin', place);

    return () => {
      document.removeEventListener('pointerover', place);
      document.removeEventListener('focusin', place);
    };
  }, []);
};
