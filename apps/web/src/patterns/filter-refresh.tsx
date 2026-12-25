import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const SLOT_ATTRIBUTE = 'data-filter-refresh-slot';

export const FilterRefreshSlot = () => (
  <span className="filter-refresh-slot" {...{ [SLOT_ATTRIBUTE]: '' }} />
);

export const FilterRefresh = ({ children }: { children: ReactNode }) => {
  const marker = useRef<HTMLSpanElement>(null);
  const [slot, setSlot] = useState<HTMLElement | null | undefined>(undefined);

  useLayoutEffect(() => {
    const scope = marker.current?.closest('main') ?? document;
    setSlot(scope.querySelector<HTMLElement>(`[${SLOT_ATTRIBUTE}]`));
  }, []);

  return (
    <>
      <span ref={marker} hidden />
      {slot === undefined ? null : slot === null ? children : createPortal(children, slot)}
    </>
  );
};
