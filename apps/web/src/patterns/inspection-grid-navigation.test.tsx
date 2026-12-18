import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { navigateInspectionGrid } from './inspection-grid-navigation';

describe('inspection input grid', () => {
  it('moves in four directions and Enter starts the next row at the left', () => {
    render(
      <section onKeyDown={navigateInspectionGrid}>
        <table>
          <tbody>
            {[0, 1].map((row) => (
              <tr key={row}>
                {[0, 1].map((column) => (
                  <td key={column}>
                    <input
                      aria-label={`${row}/${column}`}
                      data-inspection-cell
                      defaultValue="123"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>,
    );
    const cell = (name: string) => screen.getByRole('textbox', { name });
    cell('0/0').focus();
    fireEvent.keyDown(cell('0/0'), { key: 'ArrowRight' });
    expect(cell('0/1')).toHaveFocus();
    fireEvent.keyDown(cell('0/1'), { key: 'ArrowDown' });
    expect(cell('1/1')).toHaveFocus();
    fireEvent.keyDown(cell('1/1'), { key: 'ArrowUp' });
    expect(cell('0/1')).toHaveFocus();
    fireEvent.keyDown(cell('0/1'), { key: 'Enter' });
    expect(cell('1/0')).toHaveFocus();
    fireEvent.keyDown(cell('1/0'), { key: 'ArrowRight' });
    fireEvent.keyDown(cell('1/1'), { key: 'ArrowLeft' });
    expect(cell('1/0')).toHaveFocus();
    fireEvent.keyDown(cell('1/0'), { key: 'Enter' });
    expect(cell('1/0')).toHaveFocus();
  });

  it('does not submit on Enter, or navigate while composing or using modified keys', () => {
    const submit = vi.fn((event) => event.preventDefault());
    render(
      <form onSubmit={submit}>
        <section onKeyDown={navigateInspectionGrid}>
          <table>
            <tbody>
              <tr>
                <td>
                  <input aria-label="first" data-inspection-cell />
                </td>
              </tr>
              <tr>
                <td>
                  <input aria-label="last" data-inspection-cell />
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      </form>,
    );
    const first = screen.getByRole('textbox', { name: 'first' });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowDown', isComposing: true });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: 'ArrowDown', ctrlKey: true });
    expect(first).toHaveFocus();
    expect(fireEvent.keyDown(first, { key: 'Enter' })).toBe(false);
    expect(screen.getByRole('textbox', { name: 'last' })).toHaveFocus();
    expect(submit).not.toHaveBeenCalled();
  });
});
