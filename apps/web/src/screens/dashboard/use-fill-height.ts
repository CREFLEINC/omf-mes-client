import { useEffect, useState } from 'react';

const scrollParentOf = (element: HTMLElement): HTMLElement | null => {
  for (let node = element.parentElement; node !== null; node = node.parentElement) {
    const overflowY = getComputedStyle(node).overflowY;
    if (overflowY === 'auto' || overflowY === 'scroll') return node;
  }

  return null;
};

const trailingSpaceOf = (element: HTMLElement, scroller: HTMLElement | null): number => {
  const px = (value: string): number => Number.parseFloat(value) || 0;
  let total = px(getComputedStyle(element).marginBottom);
  for (
    let node = element.parentElement;
    node !== null && node !== scroller;
    node = node.parentElement
  ) {
    const style = getComputedStyle(node);
    total += px(style.paddingBottom) + px(style.borderBottomWidth) + px(style.marginBottom);
    if (node === document.body) break;
  }
  if (scroller !== null) total += px(getComputedStyle(scroller).paddingBottom);

  return total;
};

export const useFillHeight = (element: HTMLElement | null): number | null => {
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    if (element === null || typeof ResizeObserver === 'undefined') return undefined;
    const scroller = scrollParentOf(element);

    const measure = (): void => {
      const viewTop = scroller === null ? 0 : scroller.getBoundingClientRect().top;
      const scrollTop = scroller === null ? window.scrollY : scroller.scrollTop;
      const visible = scroller === null ? window.innerHeight : scroller.clientHeight;
      const rect = element.getBoundingClientRect();
      const top = rect.top - viewTop + scrollTop;
      setHeight(Math.max(0, Math.floor(visible - top - trailingSpaceOf(element, scroller))));
    };

    const observer = new ResizeObserver(measure);
    observer.observe(element.parentElement ?? element);
    if (scroller !== null) observer.observe(scroller);
    window.addEventListener('resize', measure);
    measure();

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [element]);

  return height;
};
