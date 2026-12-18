import type { ClipboardEvent } from 'react';

/** Excel clipboard text is TSV; quoted cells may contain tabs, newlines or doubled quotes. */
export const clipboardRows = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(/\r\n?/gu, '\n');
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (char === '"' && (quoted || cell === '')) {
      if (quoted && source[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = !quoted;
    } else if (!quoted && (char === '\t' || char === '\n')) {
      row.push(cell);
      cell = '';
      if (char === '\n') {
        rows.push(row);
        row = [];
      }
    } else cell += char;
  }
  if (cell !== '' || row.length > 0 || !source.endsWith('\n')) rows.push([...row, cell]);
  return rows;
};

export interface PastedInput {
  input: HTMLInputElement;
  text: string;
}

/** Preserve the copied rectangle: disabled/missing targets are skipped without shifting cells. */
export const inspectionPasteOf = (
  event: ClipboardEvent<HTMLElement>,
  selector: string,
): PastedInput[] | null => {
  const input = event.target;
  if (
    !(input instanceof HTMLInputElement) ||
    !input.matches(selector) ||
    input.disabled ||
    input.readOnly
  )
    return null;
  const matrix = clipboardRows(event.clipboardData.getData('text/plain'));
  if (matrix.length <= 1 && (matrix[0]?.length ?? 0) <= 1) return null;
  const rows = [...event.currentTarget.querySelectorAll('tr')].filter(
    (row) => row.parentElement?.tagName === 'TBODY',
  );
  const start = rows.indexOf(input.closest('tr') as HTMLTableRowElement);
  if (start < 0) return null;
  // Measurement grids carry sample indexes so absent sample cells cannot shift later columns.
  const columnOf = (cell: HTMLInputElement, index: number) => Number(cell.dataset.sample ?? index);
  const peers = [...rows[start]!.querySelectorAll<HTMLInputElement>(selector)];
  const column = columnOf(input, peers.indexOf(input));
  const edits: PastedInput[] = [];
  matrix.forEach((values, rowOffset) => {
    const row = rows[start + rowOffset];
    if (row === undefined) return;
    const cells = [...row.querySelectorAll<HTMLInputElement>(selector)];
    values.forEach((text, colOffset) => {
      const target = cells.find((cell, index) => columnOf(cell, index) === column + colOffset);
      if (target !== undefined && !target.disabled && !target.readOnly)
        edits.push({ input: target, text: text.trim() });
    });
  });
  event.preventDefault();
  return edits;
};
