import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Segmented } from './segmented';

const OPTIONS = [
  { value: 'table', label: '표', icon: 'table_rows' },
  { value: 'timeline', label: '일정', icon: 'view_timeline' },
] as const;

const renderSegmented = (value: 'table' | 'timeline' = 'table') => {
  const onChange = vi.fn();
  render(<Segmented label="보기" options={OPTIONS} value={value} onChange={onChange} />);

  const group = screen.getByRole('group', { name: '보기' });

  return {
    onChange,
    user: userEvent.setup(),
    option: (name: string) => within(group).getByRole('button', { name }),
  };
};

describe('Segmented', () => {
  it('다른 칸을 누르면 그 값을 알린다', async () => {
    const { onChange, user, option } = renderSegmented('table');

    await user.click(option('일정'));

    expect(onChange).toHaveBeenCalledWith('timeline');
  });

  it('⛔ 고른 칸을 다시 눌러도 알리지 않는다', async () => {
    const { onChange, user, option } = renderSegmented('table');

    await user.click(option('표'));

    expect(onChange).not.toHaveBeenCalled();
  });

  it('키보드로도 고른다', async () => {
    const { onChange, user, option } = renderSegmented('table');

    option('일정').focus();
    await user.keyboard('{Enter}');

    expect(onChange).toHaveBeenCalledWith('timeline');
  });
});
