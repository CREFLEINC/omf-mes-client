import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApproveDialog } from './approve-dialog';

const t = messages.approvalInbox;

const REQUEST_NO = 'SYNTH-REQ-001';

const renderDialog = (
  overrides: Partial<Parameters<typeof ApproveDialog>[0]> = {},
): { onClose: () => void; onConfirm: () => void; user: ReturnType<typeof userEvent.setup> } => {
  const onClose = vi.fn();
  const onConfirm = vi.fn();

  render(
    <ApproveDialog
      approvalRequestNo={REQUEST_NO}
      comment={undefined}
      isSaving={false}
      onClose={onClose}
      onConfirm={onConfirm}
      {...overrides}
    />,
  );

  return { onClose, onConfirm, user: userEvent.setup() };
};

const dialog = (): HTMLElement => screen.getByRole('dialog');

describe('ApproveDialog', () => {
  it('무엇을 승인하는지 업무 번호로 밝힌다', () => {
    renderDialog();

    expect(within(dialog()).getByText(t.dialog.approveCaption)).toBeInTheDocument();
    expect(within(dialog()).getByText(REQUEST_NO)).toBeInTheDocument();
    expect(within(dialog()).getByText(t.dialog.approveQuestion)).toBeInTheDocument();
  });

  it('되돌릴 수 없고 번복은 새 요청이라고 적는다', () => {
    renderDialog();

    expect(within(dialog()).getByText(t.dialog.irreversible)).toBeInTheDocument();
  });

  it('자물쇠 문구를 창에서도 되풀이한다', () => {
    renderDialog();

    expect(within(dialog()).getByText(t.decision.lockNote)).toBeInTheDocument();
  });

  it('의견이 없으면 그 사실을 적는다', () => {
    renderDialog({ comment: undefined });

    expect(within(dialog()).getByText(t.dialog.noComment)).toBeInTheDocument();
    expect(within(dialog()).queryByText(t.dialog.commentHeading)).toBeNull();
  });

  it('의견이 있으면 보낼 값 그대로 보여 준다', () => {
    renderDialog({ comment: '합성 승인 의견' });

    expect(within(dialog()).getByText(t.dialog.commentHeading)).toBeInTheDocument();
    expect(within(dialog()).getByText('합성 승인 의견')).toBeInTheDocument();
    expect(
      within(dialog()).getByRole('button', { name: t.dialog.commentRecorded }),
    ).toBeInTheDocument();
    expect(within(dialog()).queryByText(t.dialog.noComment)).toBeNull();
  });

  it('창 안에 입력칸이 없다', () => {
    renderDialog({ comment: '합성 승인 의견' });

    expect(within(dialog()).queryByRole('textbox')).toBeNull();
  });

  it('창 안에 선택칸이 없다', () => {
    renderDialog();

    expect(within(dialog()).queryAllByRole('combobox')).toHaveLength(0);
  });

  it('머리에 닫기 손잡이가 없다', () => {
    renderDialog();

    expect(within(dialog()).queryByRole('button', { name: messages.common.close })).toBeNull();
    expect(
      within(dialog())
        .getAllByRole('button')
        .filter((button) => !button.classList.contains('info-tip')),
    ).toHaveLength(2);
  });

  it('스크림을 눌러도 닫히지 않는다', () => {
    const { onClose } = renderDialog();

    fireEvent.click(dialog());

    expect(onClose).not.toHaveBeenCalled();
  });

  it('확인을 누르면 승인을 보낸다', async () => {
    const { onConfirm, user } = renderDialog();

    await user.click(within(dialog()).getByRole('button', { name: t.decision.approve }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('취소를 누르면 닫기를 요청한다', async () => {
    const { onClose, onConfirm, user } = renderDialog();

    await user.click(within(dialog()).getByRole('button', { name: messages.common.cancel }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('전송 중에는 확인과 취소가 모두 잠긴다', () => {
    renderDialog({ isSaving: true });

    expect(within(dialog()).getByRole('button', { name: t.decision.approve })).toBeDisabled();
    expect(within(dialog()).getByRole('button', { name: messages.common.cancel })).toBeDisabled();
  });
});
