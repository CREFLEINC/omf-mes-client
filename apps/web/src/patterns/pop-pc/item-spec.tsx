import { useEffect, useRef, useState } from 'react';

import { useItemText, type ItemRef } from '../item-text';

const EMPTY = '—';

const canObserve = (): boolean => typeof IntersectionObserver !== 'undefined';

export const PcItemSpec = ({ of }: { of: ItemRef }) => {
  const boxRef = useRef<HTMLSpanElement>(null);
  const [isSeen, setSeen] = useState(() => !canObserve());
  const text = useItemText(isSeen ? of : { itemId: null });

  useEffect(() => {
    if (isSeen || boxRef.current === null) return;

    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setSeen(true);
    });
    observer.observe(boxRef.current);

    return () => {
      observer.disconnect();
    };
  }, [isSeen]);

  return (
    <span ref={boxRef} title={text?.spec ?? undefined}>
      {isSeen && text !== undefined ? (text.spec ?? EMPTY) : '\u00a0'}
    </span>
  );
};
