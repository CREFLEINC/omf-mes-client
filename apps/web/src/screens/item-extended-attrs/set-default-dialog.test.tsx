import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SetDefaultDialog } from './set-default-dialog';

const renderDialog = (overrides: Partial<Parameters<typeof SetDefaultDialog>[0]> = {}) => {
  const onClose = vi.fn<() => void>();
  const onConfirm = vi.fn<() => void>();

  render(
    <SetDefaultDialog
      bomName="SYN-BOM-01 · Rev 1"
      isSaving={false}
      banner={null}
      onClose={onClose}
      onConfirm={onConfirm}
      {...overrides}
    />,
  );

  return { onClose, onConfirm, user: userEvent.setup() };
};

describe('SetDefaultDialog', () => {
  it('확인이 바깥에 알린다', async () => {
    const { onConfirm, user } = renderDialog();

    await user.click(screen.getByRole('button', { name: '기본으로 지정' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('취소가 바깥에 알린다', async () => {
    const { onClose, onConfirm, user } = renderDialog();

    await user.click(screen.getByRole('button', { name: '취소' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
