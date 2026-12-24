import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { navigateInspectionGrid } from './inspection-grid-navigation';

describe('inspection input grid', () => {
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
