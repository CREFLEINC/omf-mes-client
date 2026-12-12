import type { KeyboardEvent, MouseEvent } from 'react';

export const ROW_PICK_CLASS = 'row-pick';

export const ROW_PICK_SELECTOR = [
  `.${ROW_PICK_CLASS}`,
  '.board-table-pick',
  '.users-roles-row-pick',
  '.inspection-standard-plan-open',
  '.inspection-sheet-template-open',
  '.inspection-sheet-open',
  '[data-row-pick]',
].join(', ');

export const isRowPicked = (picker: Element): boolean =>
  picker.getAttribute('aria-current') === 'true' ||
  picker.getAttribute('aria-pressed') === 'true' ||
  picker.closest('tr')?.getAttribute('aria-selected') === 'true';

export const INTERACTIVE =
  'button, a, input, select, textarea, label, [role="checkbox"], [role="combobox"], [role="button"]';

const pickOf = (row: Element | null | undefined): HTMLButtonElement | null =>
  row?.querySelector<HTMLButtonElement>(`.${ROW_PICK_CLASS}:not(:disabled)`) ?? null;

export const rowPickHandlers = {
  onClick: (event: MouseEvent<HTMLElement>): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest(INTERACTIVE) !== null) return;
    pickOf(target.closest('tbody tr'))?.click();
  },
  onKeyDown: (event: KeyboardEvent<HTMLElement>): void => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.classList.contains(ROW_PICK_CLASS)) return;
    const step = (row: Element | null | undefined): Element | null | undefined =>
      event.key === 'ArrowDown' ? row?.nextElementSibling : row?.previousElementSibling;
    let row = step(target.closest('tr'));
    while (row != null && pickOf(row) === null) row = step(row);
    const next = pickOf(row);
    if (next === null) return;
    event.preventDefault();
    next.focus();
  },
};
