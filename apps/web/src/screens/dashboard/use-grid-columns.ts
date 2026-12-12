import { useEffect, useState, type RefObject } from 'react';

export const useGridColumns = (
  ref: RefObject<HTMLElement | null>,
  fallback: number,
  active: boolean,
): number => {
  const [columns, setColumns] = useState(fallback);

  useEffect(() => {
    const element = ref.current;
    if (element === null || typeof ResizeObserver === 'undefined') return undefined;

    const read = (): void => {
      const tracks = getComputedStyle(element).gridTemplateColumns.split(' ').filter(Boolean);
      setColumns(tracks.length > 0 ? tracks.length : fallback);
    };
    const observer = new ResizeObserver(read);
    observer.observe(element);
    read();

    return () => {
      observer.disconnect();
    };
  }, [ref, fallback, active]);

  return columns;
};
