import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PageNav } from './page-nav';
import { toPageView } from './pagination';

type Meta = Parameters<typeof toPageView>[0];

const renderNav = (meta: Meta, shown: number, isLocked = false) => {
  const onChange = vi.fn<(page: number) => void>();

  render(<PageNav view={toPageView(meta, shown)} isLocked={isLocked} onChange={onChange} />);

  return { onChange, user: userEvent.setup() };
};

describe('PageNav — 공용 쪽 이동 줄', () => {
  it('처음 · 이전 · 다음 · 마지막이 옮길 쪽을 알린다', async () => {
    const { onChange, user } = renderNav({ page: 2, size: 20, total: 45 }, 20);

    await user.click(screen.getByRole('button', { name: '처음' }));
    await user.click(screen.getByRole('button', { name: '이전' }));
    await user.click(screen.getByRole('button', { name: '다음' }));
    await user.click(screen.getByRole('button', { name: '마지막' }));

    expect(onChange.mock.calls).toEqual([[1], [1], [3], [3]]);
  });
});
