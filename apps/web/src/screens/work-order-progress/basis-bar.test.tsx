import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { BasisBar } from './basis-bar';

const t = messages.workOrderProgress.basis;

const renderBar = () => {
  const onRefresh = vi.fn();

  render(<BasisBar onRefresh={onRefresh} />);

  return { onRefresh, user: userEvent.setup() };
};

describe('BasisBar', () => {
  it('갱신을 누르면 알린다', async () => {
    const { onRefresh, user } = renderBar();

    await user.click(screen.getByRole('button', { name: t.refresh }));

    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
});
