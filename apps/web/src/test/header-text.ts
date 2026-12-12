export const headerText = (cell: Element): string =>
  (cell.textContent ?? '').replace('drag_indicator', '').trim();
