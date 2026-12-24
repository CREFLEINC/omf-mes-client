import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../test/api-harness';
import { PopSelect } from './pop-select';

const OPTIONS = Array.from({ length: 7 }, (_, index) => ({
  value: `value-${String(index + 1)}`,
  label: `항목 ${String(index + 1)}`,
}));

describe('PopSelect — 항목 뒤 표시·맨 위 묶음(D-10)', () => {
  it('맨 위 묶음에서 고르면 목록에서 고른 것과 같이 값을 내고 닫는다', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(
      <PopSelect
        aria-label="사유"
        options={OPTIONS}
        value={null}
        onChange={onChange}
        actionBadge={<i>점</i>}
        dialogLead={(choose) => (
          <button type="button" onClick={() => choose('value-7')}>
            바로 가기
          </button>
        )}
      />,
    );

    expect(
      within(screen.getByRole('combobox', { name: '사유' })).getByText('점'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: '사유' }));
    await user.click(screen.getByRole('button', { name: '바로 가기' }));

    expect(onChange).toHaveBeenCalledWith('value-7');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
