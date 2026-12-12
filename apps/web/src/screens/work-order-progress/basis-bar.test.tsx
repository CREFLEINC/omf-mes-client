import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { BasisBar } from './basis-bar';

const t = messages.workOrderProgress.basis;

const BASIS_AT = new Date(2026, 6, 15, 9, 0, 30);

const renderBar = (basisAt = BASIS_AT) => {
  const onRefresh = vi.fn();

  render(<BasisBar basisAt={basisAt} onRefresh={onRefresh} />);

  return { onRefresh, user: userEvent.setup() };
};

describe('BasisBar', () => {
  it('받아 낸 시각을 보인다', () => {
    renderBar();

    expect(screen.getByText(t.label('2026-07-15 09:00'))).toBeInTheDocument();
  });

  it('⛔ 다른 시각을 받으면 보이는 값도 바뀐다 — 굳어 있지 않다', () => {
    const other = new Date(2026, 6, 16, 10, 30);
    renderBar(other);

    expect(screen.getByText(t.label('2026-07-16 10:30'))).toBeInTheDocument();
    expect(screen.queryByText(t.label('2026-07-15 09:00'))).not.toBeInTheDocument();
  });

  it('갱신을 누르면 알린다', async () => {
    const { onRefresh, user } = renderBar();

    await user.click(screen.getByRole('button', { name: t.refresh }));

    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('⛔ 고치는 컨트롤을 두지 않는다', () => {
    renderBar();

    for (const role of ['textbox', 'combobox', 'checkbox'] as const) {
      expect(screen.queryAllByRole(role)).toHaveLength(0);
    }
  });
});
