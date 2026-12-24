import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { WorkOrderCloseConfirmDialog } from './close-confirm-dialog';

const t = messages.workOrderClose.confirm;

const renderDialog = (
  overrides: Partial<React.ComponentProps<typeof WorkOrderCloseConfirmDialog>> = {},
) => {
  const props = {
    workOrderNo: 'SYN-WO-ALPHA',
    details: [],
    openLotNos: [],
    warnings: [],
    banner: null,
    isSubmitting: false,
    onClose: vi.fn(),
    onConfirm: vi.fn(),
    ...overrides,
  };
  render(<WorkOrderCloseConfirmDialog {...props} />, { wrapper: MemoryRouter });
  return props;
};

describe('WorkOrderCloseConfirmDialog', () => {
  it('orders cancel then confirm and delegates each callback once', async () => {
    const user = userEvent.setup();
    const props = renderDialog();
    const buttons = within(screen.getByRole('dialog')).getAllByRole('button');

    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveAccessibleName(t.cancel);
    expect(buttons[1]).toHaveAccessibleName(t.confirm);
    expect(buttons[0]?.className).toContain('outlined');
    await user.click(buttons[0]!);
    await user.click(buttons[1]!);
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('guards close attempts while submitting and loads confirm', () => {
    const props = renderDialog({ isSubmitting: true });
    const dialog = screen.getByRole('dialog');
    const cancel = screen.getByRole('button', { name: t.cancel });
    const confirm = screen.getByRole('button', { name: t.confirm });

    expect(cancel).toBeDisabled();
    expect(confirm).toBeDisabled();
    expect(confirm).toHaveAttribute('aria-busy', 'true');
    fireEvent(dialog, new Event('cancel', { bubbles: false, cancelable: true }));
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('delegates a non-submitting Dialog close attempt once and has no ERP-complete claim', () => {
    const props = renderDialog();
    const dialog = screen.getByRole('dialog');

    fireEvent.click(dialog);
    expect(props.onClose).not.toHaveBeenCalled();

    fireEvent(dialog, new Event('cancel', { bubbles: false, cancelable: true }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/ERP 송신(이|은) (성공|완료)되었습니다/)).not.toBeInTheDocument();
  });
});
