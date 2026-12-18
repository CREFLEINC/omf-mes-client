import type { KeyboardEvent } from 'react';

/** Navigate only marked result inputs, leaving dates, attachments and ND buttons alone. */
export const navigateInspectionGrid = (event: KeyboardEvent<HTMLElement>): boolean => {
  if (
    event.nativeEvent.isComposing ||
    event.shiftKey ||
    event.ctrlKey ||
    event.altKey ||
    event.metaKey
  )
    return false;
  if (!['Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key))
    return false;
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !input.hasAttribute('data-inspection-cell'))
    return false;
  const inputs = [
    ...event.currentTarget.querySelectorAll<HTMLInputElement>('input[data-inspection-cell]'),
  ].filter((cell) => !cell.disabled && !cell.readOnly);
  const rows = [...new Set(inputs.map((cell) => cell.closest('tr')))];
  const row = input.closest('tr');
  const rowIndex = rows.indexOf(row);
  const peers = inputs.filter((cell) => cell.closest('tr') === row);
  const column = peers.indexOf(input);
  let target: HTMLInputElement | undefined;
  if (event.key === 'Enter') {
    target = inputs.find((cell) => cell.closest('tr') === rows[rowIndex + 1]);
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    target = peers[column + (event.key === 'ArrowLeft' ? -1 : 1)];
  } else {
    const direction = event.key === 'ArrowUp' ? -1 : 1;
    for (let index = rowIndex + direction; index >= 0 && index < rows.length; index += direction) {
      target = inputs.filter((cell) => cell.closest('tr') === rows[index])[column];
      if (target !== undefined) break;
    }
  }
  event.preventDefault();
  target?.focus();
  target?.select();
  return true;
};
