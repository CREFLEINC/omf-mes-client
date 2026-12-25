import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

const TITLE_ROW = '.po-board-list-head';
const SLOT = 'page-nav-slot';
const CARD =
  '.po-board-pane, .list-detail-list, .list-detail-detail, .pane, dialog, [role="dialog"], main';
const CARD_GROUP = '.po-board-split, .list-collapsible, .erp-wo-adjustable-grid';

export const findTitleRow = (marker: Element): HTMLElement | null => {
  const isTitled = (row: Element): boolean => row.querySelector('.pane-title') !== null;
  const isAbove = (row: Element): boolean =>
    (row.compareDocumentPosition(marker) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

  for (let box = marker.parentElement; box !== null; box = box.parentElement) {
    const row = [...box.querySelectorAll<HTMLElement>(TITLE_ROW)]
      .filter((candidate) => isTitled(candidate) && isAbove(candidate))
      .at(-1);
    if (row !== undefined) return row;
    if (box.matches(CARD) || box.parentElement?.matches(CARD_GROUP)) return null;
  }
  return null;
};

export const useTitleRowSlot = (): {
  markerRef: RefObject<HTMLSpanElement | null>;
  slot: HTMLElement | null;
} => {
  const markerRef = useRef<HTMLSpanElement>(null);
  const slotRef = useRef<HTMLElement | null>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const row = markerRef.current === null ? null : findTitleRow(markerRef.current);
    const current = slotRef.current;
    if (current !== null && current.parentElement === row) return;

    current?.remove();
    slotRef.current = null;
    if (row !== null && row.querySelector(`:scope > .${SLOT}`) === null) {
      const next = document.createElement('div');
      next.className = SLOT;
      row.insertBefore(next, row.querySelector(':scope > .po-board-list-action'));
      slotRef.current = next;
    }
    setSlot(slotRef.current);
  });

  useLayoutEffect(
    () => () => {
      slotRef.current?.remove();
      slotRef.current = null;
    },
    [],
  );

  return { markerRef, slot };
};
