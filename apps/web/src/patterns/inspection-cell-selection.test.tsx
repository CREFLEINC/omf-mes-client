import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { dragInspectionCells, gridPointer } from '../test/inspection-grid-pointer';
import { useInspectionCellSelection } from './inspection-cell-selection';

const Grid = ({ locked = false }: { locked?: boolean }) => {
  const batch = useInspectionCellSelection(['0/0', '0/1', '0/2', '1/0', '1/1', '1/2'], locked);
  return (
    <section {...batch.bind}>
      <table>
        <tbody>
          {[0, 1].map((row) => (
            <tr key={row}>
              {[0, 1, 2].map((col) => (
                <td key={col}>
                  <input
                    aria-label={`${row}/${col}`}
                    data-batch-cell={`${row}/${col}`}
                    data-sample={col}
                    disabled={locked || (row === 1 && col === 1)}
                    defaultValue="123"
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
};
const cell = (key: string) => screen.getByRole('textbox', { name: key });
const selected = () =>
  screen
    .getAllByRole('textbox')
    .filter((input) => input.hasAttribute('data-batch-selected'))
    .map((input) => input.getAttribute('aria-label'));

describe('inspection cell drag selection', () => {
  it('selects a rectangle in reverse, skips disabled cells and keeps the anchor ready for typing', () => {
    render(<Grid />);
    dragInspectionCells(cell('1/2'), cell('0/1'));
    expect(selected()).toEqual(['0/1', '0/2', '1/2']);
    expect(cell('1/2')).toHaveFocus();
    expect((cell('1/2') as HTMLInputElement).selectionStart).toBe(0);
    expect((cell('1/2') as HTMLInputElement).selectionEnd).toBe(3);
    expect(cell('0/0')).toHaveValue('123');
    fireEvent.keyDown(cell('1/2'), { key: 'Escape' });
    expect(selected()).toEqual([]);
  });

  it('stops selecting on mouse release outside the grid and preserves plain click editing', () => {
    render(<Grid />);
    dragInspectionCells(cell('0/0'), cell('0/1'));
    gridPointer(cell('1/2'), 'pointermove');
    expect(selected()).toEqual(['0/0', '0/1']);
    gridPointer(cell('0/2'), 'pointerdown');
    gridPointer(window, 'pointerup');
    expect(selected()).toEqual(['0/2']);
  });

  it('does not select locked results', () => {
    render(<Grid locked />);
    dragInspectionCells(cell('0/0'), cell('0/2'));
    expect(selected()).toEqual([]);
  });
});
