import { useEffect, useRef, type ReactNode } from 'react';

import { scrollerOf } from './fill-height';
import './sticky-list-head.css';

export const showListFromStart = (head: HTMLElement | null): void => {
  const list = head?.nextElementSibling;
  const scroller = head === null ? null : scrollerOf(head);
  if (head === null || list === null || list === undefined || scroller === null) return;

  scroller.scrollTop +=
    list.getBoundingClientRect().top -
    scroller.getBoundingClientRect().top -
    head.getBoundingClientRect().height;
};

const coversList = (head: HTMLElement): boolean => {
  const list = head.nextElementSibling;

  return (
    list !== null && list.getBoundingClientRect().top < head.getBoundingClientRect().bottom - 1
  );
};

export const StickyListHead = ({
  term,
  children,
}: {
  term: string | null;
  children: ReactNode;
}) => {
  const headRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (headRef.current !== null && coversList(headRef.current)) showListFromStart(headRef.current);
  }, [term]);

  return (
    <div ref={headRef} className="sticky-list-head">
      {children}
    </div>
  );
};
