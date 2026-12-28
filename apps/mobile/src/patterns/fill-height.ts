const MIN_HEIGHT = 160;

const BOTTOM_GAP = 16;

export const scrollerOf = (box: HTMLElement): HTMLElement | null => {
  for (let node = box.parentElement; node !== null; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === 'auto' || overflowY === 'scroll') return node;
  }

  return null;
};

const spaceBelow = (box: HTMLElement, scroller: HTMLElement): number => {
  let below = 0;

  for (let node: HTMLElement = box; node !== scroller;) {
    const parent = node.parentElement;
    if (parent === null) break;

    const style = getComputedStyle(parent);
    const gap = parseFloat(style.rowGap) || 0;
    for (
      let sibling = node.nextElementSibling;
      sibling !== null;
      sibling = sibling.nextElementSibling
    ) {
      const own = getComputedStyle(sibling);
      if (own.display === 'none' || own.position === 'fixed' || own.position === 'absolute') {
        continue;
      }
      below += gap + sibling.getBoundingClientRect().height;
    }

    below += (parseFloat(style.paddingBottom) || 0) + (parseFloat(style.borderBottomWidth) || 0);
    node = parent;
  }

  return below;
};

const fitTo =
  (gap: number) =>
  (box: HTMLElement | null): (() => void) | undefined => {
    if (box === null) return undefined;
    const scroller = scrollerOf(box);
    if (scroller === null) return undefined;

    const fit = () => {
      const top =
        box.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
      const height = Math.max(
        MIN_HEIGHT,
        Math.floor(scroller.clientHeight - top - spaceBelow(box, scroller) - gap),
      );
      const value = `${String(height)}px`;
      if (box.style.maxHeight !== value) box.style.maxHeight = value;
    };

    fit();
    window.addEventListener('resize', fit);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    observer?.observe(scroller);
    if (box.parentElement !== null) observer?.observe(box.parentElement);
    let content: HTMLElement = box;
    while (content.parentElement !== null && content.parentElement !== scroller) {
      content = content.parentElement;
    }
    observer?.observe(content);

    return () => {
      window.removeEventListener('resize', fit);
      observer?.disconnect();
    };
  };

export const fillHeightRef = fitTo(BOTTOM_GAP);

export const fillAboveBarRef = fitTo(12 + 2);
