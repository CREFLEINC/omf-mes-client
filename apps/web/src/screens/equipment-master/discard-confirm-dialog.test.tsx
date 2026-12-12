import { ToastProvider } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DiscardConfirmDialog } from './discard-confirm-dialog';

const t = messages.equipmentMaster;

const renderDialog = () => {
  const onConfirm = vi.fn();
  const onClose = vi.fn();

  render(
    <ToastProvider>
      <DiscardConfirmDialog onConfirm={onConfirm} onClose={onClose} />
    </ToastProvider>,
  );

  return { onConfirm, onClose };
};

describe('DiscardConfirmDialog', () => {
  it('무엇이 일어나는지 먼저 밝힌다', () => {
    renderDialog();

    expect(
      screen.getByRole('dialog', { name: messages.common.unsavedLeave.title }),
    ).toBeInTheDocument();
    expect(screen.getByText(messages.common.unsavedLeave.body)).toBeInTheDocument();
  });

  it('버튼 문구가 곧 그 버튼이 하는 일이다', () => {
    renderDialog();

    expect(
      screen.getByRole('button', { name: messages.common.unsavedLeave.keep }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: messages.common.unsavedLeave.confirm }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.confirm })).toBeNull();
  });

  it('버리기는 파기를, 계속 편집은 닫기를 부른다', async () => {
    const user = userEvent.setup();
    const { onConfirm, onClose } = renderDialog();

    await user.click(screen.getByRole('button', { name: messages.common.unsavedLeave.confirm }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: messages.common.unsavedLeave.keep }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('스크림을 누르면 닫히고 버리지는 않는다', () => {
    const { onConfirm, onClose } = renderDialog();

    fireEvent.click(screen.getByRole('dialog'));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('창 안에 선택칸을 두지 않는다', () => {
    renderDialog();

    expect(screen.queryByRole('combobox')).toBeNull();
  });
});
