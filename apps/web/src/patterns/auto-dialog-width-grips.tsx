import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { messages } from '@omf-mes/i18n';

import { DialogWidthGrip } from './dialog-width-grip';

const MIN_WIDTH = 480;
const GRIPS = '.dialog-width-grips';
const DIALOGS = "dialog[open]:not(.pop-ui *, [class*='_right_'], [class*='_left_'])";

interface OpenDialog {
  element: HTMLDialogElement;
  storageKey: string;
  minWidth: number;
}

const hasOwnGrips = (dialog: HTMLDialogElement): boolean =>
  [...dialog.querySelectorAll(GRIPS)].some(
    (grips) => grips.parentElement !== dialog && grips.closest('dialog') === dialog,
  );

const withoutNumbered = (text: string): string =>
  text
    .split(/\s+/)
    .filter((word) => word !== '' && !/\d/.test(word))
    .join(' ');

const storageKeyOf = (dialog: HTMLDialogElement): string => {
  const path = window.location.pathname.replace(/\d+/g, '');
  const classes = [...dialog.classList].filter((name) => !name.startsWith('_')).join('.');
  const title =
    dialog.querySelector("[class*='_title_']")?.textContent ??
    dialog.getAttribute('aria-label') ??
    '';
  return `omf-mes:dialog-width:${path}:${classes}:${withoutNumbered(title)}`;
};

const describe = (element: HTMLDialogElement): OpenDialog => {
  const width = Math.round(element.getBoundingClientRect().width);
  return { element, storageKey: storageKeyOf(element), minWidth: Math.min(MIN_WIDTH, width) };
};

const nextDialogs = (previous: OpenDialog[]): OpenDialog[] => {
  const elements = [...document.querySelectorAll<HTMLDialogElement>(DIALOGS)].filter(
    (dialog) => !hasOwnGrips(dialog),
  );
  const isSame =
    elements.length === previous.length &&
    elements.every((element, index) => element === previous[index]?.element);
  if (isSame) return previous;
  return elements.map(
    (element) => previous.find((each) => each.element === element) ?? describe(element),
  );
};

export const AutoDialogWidthGrips = () => {
  const [dialogs, setDialogs] = useState<OpenDialog[]>([]);

  useEffect(() => {
    const sync = (): void => setDialogs(nextDialogs);
    const observer = new MutationObserver(sync);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['open'],
    });
    sync();
    return () => observer.disconnect();
  }, []);

  return dialogs.map(({ element, storageKey, minWidth }) =>
    createPortal(
      <DialogWidthGrip
        label={messages.common.dialogWidthGrip}
        storageKey={storageKey}
        minWidth={minWidth}
      />,
      element,
      storageKey,
    ),
  );
};
