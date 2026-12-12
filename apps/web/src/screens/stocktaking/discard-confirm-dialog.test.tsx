import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DiscardConfirmDialog } from './discard-confirm-dialog';

const t = messages.stocktaking;

const renderDialog = () => {
  const onConfirm = vi.fn<() => void>();
  const onClose = vi.fn<() => void>();

  render(<DiscardConfirmDialog onConfirm={onConfirm} onClose={onClose} />);

  return { onConfirm, onClose, user: userEvent.setup() };
};

const dialog = (): HTMLElement => screen.getByRole('dialog');

describe('DiscardConfirmDialog — 초안 파기 확인', () => {
  it('무엇을 잃는지 밝힌다', () => {
    renderDialog();

    expect(within(dialog()).getByText(messages.common.unsavedLeave.body)).toBeInTheDocument();
  });

  it('창 안에 선택칸이 없다', () => {
    renderDialog();

    expect(within(dialog()).getByText(messages.common.unsavedLeave.body)).toBeInTheDocument();
    expect(within(dialog()).queryAllByRole('combobox')).toHaveLength(0);
    expect(within(dialog()).queryAllByRole('textbox')).toHaveLength(0);
    expect(within(dialog()).queryAllByRole('checkbox')).toHaveLength(0);
  });

  it('스크림을 누르면 닫힌다', () => {
    const { onClose } = renderDialog();

    fireEvent.click(dialog());

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('두 버튼이 무엇을 하는지 이름으로 밝힌다', async () => {
    const { onConfirm, onClose, user } = renderDialog();

    await user.click(screen.getByRole('button', { name: messages.common.unsavedLeave.confirm }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: messages.common.unsavedLeave.keep }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
