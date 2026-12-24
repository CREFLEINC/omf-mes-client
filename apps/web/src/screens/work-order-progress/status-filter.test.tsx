import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { StatusFilter, type StatusFilterProps } from './status-filter';

const t = messages.workOrderProgress.summary;

const LABELS: Record<string, string> = { SYN_PLAN: '편성', SYN_RUN: '진행', SYN_DONE: '완료' };

const renderFilter = (overrides: Partial<StatusFilterProps> = {}) => {
  const onSelect = vi.fn();
  render(
    <StatusFilter
      counts={{ SYN_RUN: 2, SYN_PLAN: 3, SYN_DONE: 0 }}
      labelOf={(code) => LABELS[code] ?? code}
      order={['SYN_PLAN', 'SYN_RUN', 'SYN_DONE']}
      selected=""
      total={5}
      onSelect={onSelect}
      {...overrides}
    />,
  );

  const group = screen.getByRole('radiogroup', { name: t.statusLabel });

  return {
    onSelect,
    user: userEvent.setup(),
    names: () =>
      within(group)
        .getAllByRole('radio')
        .map((radio) => radio.closest('label')?.textContent ?? ''),
    chip: (name: string) => within(group).getByRole('radio', { name }),
  };
};

describe('StatusFilter', () => {
  it('고른 상태를 다시 눌러도 조회를 다시 걸지 않는다', async () => {
    const { onSelect, user, chip } = renderFilter({ selected: 'SYN_RUN' });

    await user.click(chip('진행 2'));

    expect(onSelect).not.toHaveBeenCalled();
  });
});
