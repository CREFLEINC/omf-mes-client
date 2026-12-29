import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { EmptyList, RefreshBar } from './empty-list';

it('목록이 비었다는 한 줄을 보인다', () => {
  render(<EmptyList text="피킹할 요청이 없습니다" />);

  expect(screen.getByRole('status')).toHaveTextContent('피킹할 요청이 없습니다');
});

it('새로고침을 누르면 다시 불러온다', async () => {
  const onRefresh = vi.fn();
  render(<RefreshBar refreshing={false} onRefresh={onRefresh} />);

  await userEvent.click(screen.getByRole('button', { name: '새로고침' }));
  expect(onRefresh).toHaveBeenCalledOnce();
});

it('불러오는 동안에는 새로고침을 다시 누를 수 없다', () => {
  render(<RefreshBar refreshing onRefresh={vi.fn()} />);

  expect(screen.getByRole('button')).toBeDisabled();
});
