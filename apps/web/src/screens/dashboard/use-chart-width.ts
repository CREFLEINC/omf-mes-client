import { useEffect, useState } from 'react';

export const useChartWidth = <T extends HTMLElement>(
  fallback = 600,
  min = 260,
): [(node: T | null) => void, number] => {
  const [element, setElement] = useState<T | null>(null);
  const [width, setWidth] = useState(fallback);

  useEffect(() => {
    if (element === null || typeof ResizeObserver === 'undefined') return undefined;

    const observer = new ResizeObserver((entries) => {
      const measured = entries[0]?.contentRect.width ?? 0;
      if (measured > 0) setWidth(Math.max(min, Math.round(measured)));
    });
    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [element, min]);

  return [setElement, width];
};
