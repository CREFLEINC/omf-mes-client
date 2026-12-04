import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { CheckFilter, RadioFilter } from './check-filter';

const OPTIONS = [
  { value: 'A', label: '대기' },
  { value: 'B', label: '배포' },
] as const;

describe('CheckFilter', () => {
  it('아무것도 고르지 않으면 「전체」가 켜져 있고, 하나를 누르면 그 값을 더한다', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <CheckFilter
        label="상태"
        allLabel="전체"
        options={OPTIONS}
        selected={[]}
        onChange={onChange}
      />,
    );

    expect(screen.getByRole('group', { name: '상태' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '전체' })).toBeChecked();

    await user.click(screen.getByRole('checkbox', { name: '배포' }));
    expect(onChange).toHaveBeenLastCalledWith(['B']);
  });

  it('고른 값을 다시 누르면 빼고, 「전체」를 누르면 모두 푼다', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <CheckFilter
        label="상태"
        allLabel="전체"
        options={OPTIONS}
        selected={['A', 'B']}
        onChange={onChange}
      />,
    );

    expect(screen.getByRole('checkbox', { name: '전체' })).not.toBeChecked();

    await user.click(screen.getByRole('checkbox', { name: '대기' }));
    expect(onChange).toHaveBeenLastCalledWith(['B']);

    await user.click(screen.getByRole('checkbox', { name: '전체' }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });
});

describe('RadioFilter', () => {
  it('빈 값이 「전체」이고, 고르면 그 값 하나를 알린다', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <RadioFilter label="구분" allLabel="전체" options={OPTIONS} value="" onChange={onChange} />,
    );

    expect(screen.getByRole('radio', { name: '전체' })).toBeChecked();

    await user.click(screen.getByRole('radio', { name: '대기' }));
    expect(onChange).toHaveBeenLastCalledWith('A');
  });
});
