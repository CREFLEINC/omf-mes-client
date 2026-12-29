import { messages } from '@omf-mes/i18n';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';

import { PuIcon } from './icon';
import { puCx } from './layout';

const t = messages.popUniform.scrollList;

const DRAG_START_PX = 8;

export interface ScrollView {
  first: number;
  last: number;
  total: number;
  canUp: boolean;
  canDown: boolean;
}

const ROW_SELECTOR = '[data-scroll-row]';

const EMPTY_VIEW: ScrollView = { first: 0, last: 0, total: 0, canUp: false, canDown: false };

const rowsOf = (box: HTMLElement): HTMLElement[] => [
  ...box.querySelectorAll<HTMLElement>(ROW_SELECTOR),
];

const insetsOf = (box: HTMLElement): { top: number; bottom: number } => ({
  top: box.querySelector<HTMLElement>('thead')?.offsetHeight ?? 0,
  bottom: box.querySelector<HTMLElement>('tfoot')?.offsetHeight ?? 0,
});

const zoomOf = (box: HTMLElement): number =>
  box.offsetHeight > 0 ? box.getBoundingClientRect().height / box.offsetHeight : 1;

interface RowSpan {
  top: number;
  bottom: number;
}

const spansOf = (box: HTMLElement): RowSpan[] => {
  const zoom = zoomOf(box) || 1;
  const origin = box.getBoundingClientRect().top;
  const inset = insetsOf(box).top;
  return rowsOf(box).map((row) => {
    const rect = row.getBoundingClientRect();
    return {
      top: (rect.top - origin) / zoom - inset,
      bottom: (rect.bottom - origin) / zoom - inset,
    };
  });
};

const roomOf = (box: HTMLElement): number => {
  const { top, bottom } = insetsOf(box);
  return box.clientHeight - top - bottom;
};

export const viewOf = (
  spans: readonly RowSpan[],
  room: number,
  canUp: boolean,
  canDown: boolean,
): ScrollView => {
  const isShown = ({ top, bottom }: RowSpan): boolean => {
    const middle = (top + bottom) / 2;
    return middle > 0 && middle < room;
  };
  const first = spans.findIndex(isShown);
  const shown = spans.filter(isShown).length;
  return {
    first: first + 1,
    last: first < 0 ? 0 : first + shown,
    total: spans.length,
    canUp,
    canDown,
  };
};

export const nextOffset = (
  spans: readonly RowSpan[],
  room: number,
  direction: 'up' | 'down',
): number => {
  if (direction === 'down') {
    const cut = spans.find(({ bottom }) => bottom > room + 1);
    if (cut === undefined) return room;
    return cut.top > 1 ? cut.top : room;
  }
  const target = spans.find(({ top }) => top >= -room - 1);
  if (target === undefined || target.top >= -1) return -room;
  return target.top;
};

const useMouseDrag = (box: () => HTMLElement | null) => {
  const drag = useRef<{ id: number; startY: number; startTop: number; moved: boolean } | null>(
    null,
  );
  const swallowClick = useRef(false);

  return {
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
      swallowClick.current = false;
      const element = box();
      if (event.pointerType !== 'mouse' || event.button !== 0 || element === null) return;
      drag.current = {
        id: event.pointerId,
        startY: event.clientY,
        startTop: element.scrollTop,
        moved: false,
      };
    },
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
      const element = box();
      const now = drag.current;
      if (now === null || element === null || now.id !== event.pointerId) return;
      if (event.buttons === 0) {
        drag.current = null;
        return;
      }
      const delta = event.clientY - now.startY;
      if (!now.moved && Math.abs(delta) < DRAG_START_PX) return;
      now.moved = true;
      element.scrollTop = now.startTop - delta / (zoomOf(element) || 1);
    },
    onPointerUp: () => {
      swallowClick.current = drag.current?.moved === true;
      drag.current = null;
    },
    onClickCapture: (event: { stopPropagation: () => void; preventDefault: () => void }) => {
      if (!swallowClick.current) return;
      swallowClick.current = false;
      event.stopPropagation();
      event.preventDefault();
    },
  };
};

export const PuScrollList = ({
  label,
  children,
  revealKey = null,
  revealAt = 'nearest',
  total,
  onNearEnd,
  aside,
  heading,
  className,
  unit,
  compact = false,
}: {
  label: string;
  children: ReactNode;
  revealKey?: string | number | null;
  revealAt?: 'nearest' | 'start';
  total?: number;
  onNearEnd?: () => void;
  aside?: ReactNode;
  heading?: ReactNode;
  className?: string;
  unit?: string;
  compact?: boolean;
}) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<ScrollView>(EMPTY_VIEW);

  const measure = useCallback(() => {
    const box = boxRef.current;
    if (box === null) return;
    const { top, bottom } = insetsOf(box);
    box.parentElement?.style.setProperty('--pu-scroll-top', `${String(top)}px`);
    box.parentElement?.style.setProperty('--pu-scroll-bottom', `${String(bottom)}px`);
    const max = box.scrollHeight - box.clientHeight;
    const next = viewOf(spansOf(box), roomOf(box), box.scrollTop > 1, box.scrollTop < max - 1);
    setView((prev) =>
      prev.first === next.first &&
      prev.last === next.last &&
      prev.total === next.total &&
      prev.canUp === next.canUp &&
      prev.canDown === next.canDown
        ? prev
        : next,
    );
  }, []);

  useLayoutEffect(measure);

  useEffect(() => {
    const box = boxRef.current;
    if (box === null || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => {
      observer.disconnect();
    };
  }, [measure]);

  const isLong = view.canUp || view.canDown;
  const seen = useRef<string | null>(null);
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (revealKey === null) {
      seen.current = null;
      return;
    }
    const token = `${String(revealKey)}|${String(isLong)}`;
    if (box === null || seen.current === token) return;
    const index = rowsOf(box).findIndex((row) => row.dataset.scrollRow === String(revealKey));
    const span = spansOf(box)[index];
    if (span === undefined) return;
    seen.current = token;
    const room = roomOf(box);
    if (span.top < 0 || revealAt === 'start') box.scrollTop += span.top;
    else if (span.bottom > room) box.scrollTop += Math.min(span.bottom - room, span.top);
    measure();
  });

  const move = (direction: 'up' | 'down'): void => {
    const box = boxRef.current;
    if (box === null) return;
    box.scrollBy?.({ top: nextOffset(spansOf(box), roomOf(box), direction), behavior: 'smooth' });
  };

  const rowsLeft = view.total - view.last;
  const isNearEnd = view.last > 0 && rowsLeft <= view.last - view.first + 1;
  useEffect(() => {
    if (isNearEnd) onNearEnd?.();
  });

  const drag = useMouseDrag(() => boxRef.current);

  const controls = isLong && (
    <nav className="pu-scroll-bar" aria-label={t.region(label)}>
      <span className="pu-scroll-pos" aria-live="polite">
        {t.position(view.first, view.last, total ?? view.total, unit)}
      </span>
      {aside}
      <button
        type="button"
        className={puCx('pu-btn', compact && 'x')}
        aria-label={t.up}
        disabled={!view.canUp}
        onClick={() => {
          move('up');
        }}
      >
        <PuIcon name="up" />
        {!compact && t.up}
      </button>
      <button
        type="button"
        className={puCx('pu-btn', compact && 'x')}
        aria-label={t.down}
        disabled={!view.canDown}
        onClick={() => {
          move('down');
        }}
      >
        <PuIcon name="down" />
        {!compact && t.down}
      </button>
    </nav>
  );

  return (
    <div className={puCx('pu-scroll', isLong && 'is-long', className)}>
      {heading !== undefined && (
        <div className="pu-scroll-head">
          {heading}
          {controls}
        </div>
      )}
      <div
        className="pu-scroll-view"
        data-more-up={view.canUp || undefined}
        data-more-down={view.canDown || undefined}
      >
        <div ref={boxRef} className="pu-scroll-box" onScroll={measure} {...drag}>
          {children}
        </div>
      </div>
      {heading === undefined && controls}
    </div>
  );
};
