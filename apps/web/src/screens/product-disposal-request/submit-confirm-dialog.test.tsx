import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SubmitConfirmDialog } from './submit-confirm-dialog';

const t = messages.productDisposalRequest.confirm;

const open = (over: Partial<Parameters<typeof SubmitConfirmDialog>[0]> = {}) => {
  const onConfirm = vi.fn();
  const onClose = vi.fn();

  render(
    <SubmitConfirmDialog
      count={2}
      qtyText="160"
      onConfirm={onConfirm}
      onClose={onClose}
      {...over}
    />,
  );

  return { onConfirm, onClose, user: userEvent.setup() };
};

describe('SubmitConfirmDialog — 되돌릴 수 없는 쓰기 앞의 한 겹', () => {
  it('확인을 누르면 보낸다', async () => {
    const { onConfirm, onClose, user } = open();

    await user.click(screen.getByRole('button', { name: t.submit }));

    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('취소를 누르면 보내지 않는다', async () => {
    const { onConfirm, onClose, user } = open();

    await user.click(screen.getByRole('button', { name: t.cancel }));

    expect(onClose).toHaveBeenCalledOnce();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
