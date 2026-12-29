import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { EmptyList } from './empty-list';

it('목록이 비었다는 한 줄과 새로고침 단추를 보이고, 누르면 다시 불러온다', async () => {
  const onRefresh = vi.fn();
  render(<EmptyList text="피킹할 요청이 없습니다" refreshing={false} onRefresh={onRefresh} />);

  expect(screen.getByRole('status')).toHaveTextContent('피킹할 요청이 없습니다');
  await userEvent.click(screen.getByRole('button', { name: '새로고침' }));
  expect(onRefresh).toHaveBeenCalledOnce();
});

it('불러오는 동안에는 새로고침을 다시 누를 수 없다', () => {
  render(<EmptyList text="피킹할 요청이 없습니다" refreshing onRefresh={vi.fn()} />);

  expect(screen.getByRole('button')).toBeDisabled();
});
