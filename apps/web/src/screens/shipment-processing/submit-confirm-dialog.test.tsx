import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SubmitConfirmDialog } from './submit-confirm-dialog';

describe('SubmitConfirmDialog', () => {
  it('확인·취소 버튼이 각자의 콜백을 부른다', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onClose = vi.fn();

    render(
      <SubmitConfirmDialog
        shipmentRequestNo="SYN-SR-501"
        banner={null}
        isSubmitting={false}
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    );

    await user.click(screen.getByRole('button', { name: '출하 처리' }));
    expect(onConfirm).toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: '취소' }));
    expect(onClose).toHaveBeenCalled();
  });
});
