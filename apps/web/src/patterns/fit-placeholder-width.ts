import { type RefCallback, useLayoutEffect, useState } from 'react';

export const FIT_PLACEHOLDER_CLASS = 'fit-placeholder-width';

const px = (value: string): number => Number.parseFloat(value) || 0;

const sides = (style: CSSStyleDeclaration): number =>
  px(style.paddingLeft) +
  px(style.paddingRight) +
  px(style.borderLeftWidth) +
  px(style.borderRightWidth);

const measurePlaceholder = (input: HTMLInputElement): number => {
  const style = getComputedStyle(input, '::placeholder');
  const span = document.createElement('span');
  span.textContent = input.placeholder;
  span.style.position = 'absolute';
  span.style.visibility = 'hidden';
  span.style.whiteSpace = 'pre';
  span.style.fontStyle = style.fontStyle;
  span.style.fontWeight = style.fontWeight;
  span.style.fontSize = style.fontSize;
  span.style.fontFamily = style.fontFamily;
  span.style.letterSpacing = style.letterSpacing;
  document.body.append(span);
  const width = span.getBoundingClientRect().width;
  span.remove();
  return width;
};

const searchClearReserve = (input: HTMLInputElement, text: number): number => {
  const parent = input.parentElement;
  if (input.type !== 'search' || parent === null) return 0;
  const overflow = (type: 'search' | 'text'): number => {
    const probe = input.cloneNode(false) as HTMLInputElement;
    probe.removeAttribute('id');
    probe.type = type;
    probe.value = input.placeholder;
    probe.tabIndex = -1;
    probe.setAttribute('aria-hidden', 'true');
    probe.style.position = 'absolute';
    probe.style.visibility = 'hidden';
    probe.style.width = `${String(Math.max(32, Math.floor(text / 2)))}px`;
    parent.append(probe);
    const over = probe.scrollWidth - probe.clientWidth;
    probe.remove();
    return over;
  };
  return Math.max(0, overflow('search') - overflow('text'));
};

const fit = (input: HTMLInputElement): void => {
  const box = input.closest<HTMLElement>(`.${FIT_PLACEHOLDER_CLASS}`);
  if (box === null || input.placeholder === '') return;
  const text = measurePlaceholder(input);
  if (text === 0) return;

  let width = text + sides(getComputedStyle(input)) + searchClearReserve(input, text);
  for (let node: Element = input; node !== box;) {
    const parent = node.parentElement;
    if (parent === null) return;
    const style = getComputedStyle(parent);
    width += sides(style);
    if (style.display.includes('flex') && style.flexDirection.startsWith('row')) {
      for (
        let prev = node.previousElementSibling;
        prev !== null;
        prev = prev.previousElementSibling
      ) {
        width += prev.getBoundingClientRect().width + px(style.columnGap);
      }
    }
    node = parent;
  }

  const size = `${String(Math.ceil(width) + 1)}px`;
  box.style.width = size;
  box.style.flex = `0 0 ${size}`;
};

export const useFitPlaceholderWidth = (placeholder: string): RefCallback<HTMLInputElement> => {
  const [input, setInput] = useState<HTMLInputElement | null>(null);

  useLayoutEffect(() => {
    if (input === null) return undefined;
    fit(input);
    let alive = true;
    const fonts = (document as Partial<Document>).fonts;
    void fonts?.ready.then(() => {
      if (alive) fit(input);
    });
    return () => {
      alive = false;
    };
  }, [input, placeholder]);

  return setInput;
};
