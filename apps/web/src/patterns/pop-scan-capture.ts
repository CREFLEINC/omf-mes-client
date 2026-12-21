import { PU_PAD_INPUT_ATTR, puKeyOf } from './pop-uniform/field';

export const POP_SCAN_ATTR = 'data-pop-scan';

const NON_TEXT_INPUT = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

const isTyping = (active: Element | null, event: KeyboardEvent): boolean => {
  if (active instanceof HTMLElement && active.hasAttribute(PU_PAD_INPUT_ATTR)) {
    return puKeyOf(event) !== null;
  }
  if (active instanceof HTMLInputElement) {
    return !active.readOnly && !active.disabled && !NON_TEXT_INPUT.has(active.type);
  }
  if (active instanceof HTMLTextAreaElement) return !active.readOnly && !active.disabled;
  if (active instanceof HTMLSelectElement) return true;
  return active instanceof HTMLElement && active.isContentEditable;
};

const isShown = (input: HTMLInputElement): boolean =>
  (input as { checkVisibility?: () => boolean }).checkVisibility?.() ?? true;

export const findScanInput = (doc: Document, keysOnly: boolean): HTMLInputElement | null => {
  const dialogs = doc.querySelectorAll('[role="dialog"]');
  const scope: ParentNode = dialogs.item(dialogs.length - 1) ?? doc;
  const selector = keysOnly ? `input[${POP_SCAN_ATTR}]` : `input[${POP_SCAN_ATTR}=""]`;

  for (const input of scope.querySelectorAll<HTMLInputElement>(selector)) {
    if (!input.disabled && !input.readOnly && isShown(input)) return input;
  }
  return null;
};

const startsText = (event: KeyboardEvent): boolean =>
  (event.key.length === 1 && event.key !== ' ') || event.key === 'Process';

export const installPopScanCapture = (doc: Document = document): (() => void) => {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!startsText(event) || isTyping(doc.activeElement, event)) return;
    findScanInput(doc, true)?.focus({ preventScroll: true });
  };

  const settle = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      const active = doc.activeElement;
      if (active !== null && active !== doc.body) return;
      findScanInput(doc, false)?.focus({ preventScroll: true });
    }, 0);
  };

  doc.addEventListener('keydown', onKeyDown, true);
  doc.addEventListener('focusout', settle);
  doc.addEventListener('click', settle);

  return () => {
    if (timer !== null) clearTimeout(timer);
    doc.removeEventListener('keydown', onKeyDown, true);
    doc.removeEventListener('focusout', settle);
    doc.removeEventListener('click', settle);
  };
};
