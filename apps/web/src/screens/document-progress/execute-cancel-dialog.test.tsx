import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ExecuteCancelDialog, type ExecuteCancelDialogProps } from './execute-cancel-dialog';

const t = messages.documentProgress;

const DOCUMENT_NO = 'SYN-GR-2026-0001';

const renderDialog = (overrides: Partial<ExecuteCancelDialogProps> = {}) => {
  const props: ExecuteCancelDialogProps = {
    documentNo: DOCUMENT_NO,
    isSaving: false,
    banner: null,
    onClose: vi.fn(),
    onConfirm: vi.fn(),
    ...overrides,
  };

  return { ...render(<ExecuteCancelDialog {...props} />), props };
};

describe('ExecuteCancelDialog — 창이 말하는 것 · C4-9', () => {
  it('대상 문서번호를 말한다', () => {
    renderDialog();

    expect(screen.getByText(DOCUMENT_NO)).toBeInTheDocument();
    expect(screen.getByText(t.executeDialog.question)).toBeInTheDocument();
  });

  it('넘겨받은 문서번호를 그대로 낸다', () => {
    renderDialog({ documentNo: 'SYN-GR-2026-0009' });

    expect(screen.getByText('SYN-GR-2026-0009')).toBeInTheDocument();
    expect(screen.queryByText(DOCUMENT_NO)).not.toBeInTheDocument();
  });

  it('되돌릴 수 없다고 말한다', () => {
    renderDialog();

    expect(screen.getByText(t.executeDialog.irreversible)).toBeInTheDocument();
  });

  it('되돌릴 수 있다고 읽힐 문장이 창에 없다', () => {
    renderDialog();

    const text = screen.getByRole('dialog').textContent ?? '';

    for (const forbidden of ['되돌릴 수 있', '다시 켤 수 있', '취소를 취소', '철회할 수 있']) {
      expect(text).not.toContain(forbidden);
    }
  });

  it('두 문장이 함께 선다', () => {
    renderDialog();

    for (const line of [DOCUMENT_NO, t.executeDialog.question, t.executeDialog.irreversible]) {
      expect(screen.getByText(line)).toBeInTheDocument();
    }
  });

  it('제목이 취소 실행의 물음이다', () => {
    renderDialog();

    expect(screen.getByRole('dialog', { name: t.executeDialog.title })).toBeInTheDocument();
  });

  it('확인 버튼이 무엇을 하는지 말한다', () => {
    renderDialog();

    expect(screen.getByRole('button', { name: t.executeDialog.confirm })).toBeInTheDocument();
  });
});

describe('ExecuteCancelDialog — 창의 규율 3종 · C4-10', () => {
  it('스크림을 눌러도 닫히지 않는다', () => {
    const { props } = renderDialog();

    fireEvent.click(screen.getByRole('dialog'));

    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('나가는 길이 바닥 버튼 둘뿐이다', () => {
    renderDialog();

    const names = screen.getAllByRole('button').map((button) => button.textContent);

    expect(names).toEqual([t.executeDialog.keepEditing, t.executeDialog.confirm]);
  });

  it('돌아가기를 누르면 닫힌다', async () => {
    const user = userEvent.setup();
    const { props } = renderDialog();

    await user.click(screen.getByRole('button', { name: t.executeDialog.keepEditing }));

    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('Escape는 전송 중에도 닫기 요청으로 이어진다', () => {
    const { props } = renderDialog({ isSaving: true });

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { bubbles: false, cancelable: true }),
    );

    expect(props.onClose).toHaveBeenCalledTimes(1);
  });
});

describe('ExecuteCancelDialog — 전송 중과 실패', () => {
  it('전송 중에는 창 안의 모든 버튼이 잠긴다', () => {
    renderDialog({ isSaving: true });

    const buttons = screen.getAllByRole('button');

    expect(buttons.length).toBeGreaterThan(1);
    for (const button of buttons) expect(button).toBeDisabled();
  });

  it('전송 중이 아니면 확인이 눌린다', async () => {
    const user = userEvent.setup();
    const { props } = renderDialog();

    await user.click(screen.getByRole('button', { name: t.executeDialog.confirm }));

    expect(props.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('배너 슬롯을 창 안에 낸다', () => {
    renderDialog({ banner: <p>합성 실행 실패</p> });

    expect(screen.getByText('합성 실행 실패')).toBeInTheDocument();
  });
});
