import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { RejectDialog } from './reject-dialog';

const t = messages.approvalInbox;

const REQUEST_NO = 'SYNTH-REQ-001';
const COMMENT = '합성 반려 사유 — 근거를 붙여 다시 올려 주세요';

const renderDialog = (
  overrides: Partial<Parameters<typeof RejectDialog>[0]> = {},
): { onClose: () => void; onConfirm: () => void; user: ReturnType<typeof userEvent.setup> } => {
  const onClose = vi.fn();
  const onConfirm = vi.fn();

  render(
    <RejectDialog
      approvalRequestNo={REQUEST_NO}
      comment={COMMENT}
      isSaving={false}
      onClose={onClose}
      onConfirm={onConfirm}
      {...overrides}
    />,
  );

  return { onClose, onConfirm, user: userEvent.setup() };
};

const dialog = (): HTMLElement => screen.getByRole('dialog');

describe('RejectDialog', () => {
  it('스크림을 눌러도 닫히지 않는다', () => {
    const { onClose } = renderDialog();

    fireEvent.click(dialog());

    expect(onClose).not.toHaveBeenCalled();
  });

  it('확인을 누르면 반려를 보낸다', async () => {
    const { onConfirm, user } = renderDialog();

    await user.click(within(dialog()).getByRole('button', { name: t.decision.reject }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('취소를 누르면 닫기를 요청한다', async () => {
    const { onClose, onConfirm, user } = renderDialog();

    await user.click(within(dialog()).getByRole('button', { name: messages.common.cancel }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
