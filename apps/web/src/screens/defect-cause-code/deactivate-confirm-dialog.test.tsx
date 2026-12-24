import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  DeactivateConfirmDialog,
  type DeactivateConfirmDialogProps,
} from './deactivate-confirm-dialog';

const renderDialog = (overrides: Partial<DeactivateConfirmDialogProps> = {}) => {
  const props: DeactivateConfirmDialogProps = {
    open: true,
    onClose: vi.fn(),
    onConfirm: vi.fn(),
    isSaving: false,
    childCount: null,
    banner: null,
    ...overrides,
  };

  render(<DeactivateConfirmDialog {...props} />);

  return { props, user: userEvent.setup() };
};

describe('DeactivateConfirmDialog', () => {
  it('바깥 어둠을 눌러도 닫히지 않는다', () => {
    const { props } = renderDialog();

    fireEvent.click(screen.getByRole('dialog'));

    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('확인하면 사용 중지를 요청한다', async () => {
    const { props, user } = renderDialog();

    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '사용 중지' }));

    expect(props.onConfirm).toHaveBeenCalled();
  });
});
