import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { RequestCancelDialog, type RequestCancelDialogProps } from './request-cancel-dialog';

const t = messages.documentProgress;

const DOCUMENT_NO = 'SYN-GR-2026-0001';

const renderDialog = (overrides: Partial<RequestCancelDialogProps> = {}) => {
  const props: RequestCancelDialogProps = {
    documentNo: DOCUMENT_NO,
    documentTypeName: '입고',
    isSaving: false,
    banner: null,
    onClose: vi.fn(),
    onConfirm: vi.fn(),
    ...overrides,
  };

  return { ...render(<RequestCancelDialog {...props} />), props };
};

describe('RequestCancelDialog — 창이 말하는 것', () => {
  it('「대상 문서」 아래 문서번호를 크게 낸다', () => {
    renderDialog();

    expect(screen.getByText(t.cancelDialog.targetLabel)).toBeInTheDocument();
    expect(screen.getByText(DOCUMENT_NO)).toHaveClass('is-key');
  });

  it('넘겨받은 문서번호를 그대로 낸다', () => {
    renderDialog({ documentNo: 'SYN-GR-2026-0009' });

    expect(screen.getByText('SYN-GR-2026-0009')).toBeInTheDocument();
    expect(screen.queryByText(DOCUMENT_NO)).not.toBeInTheDocument();
  });

  it('철회할 수 없다고 말한다', () => {
    renderDialog();

    expect(screen.getByText(t.cancelDialog.noWithdraw)).toBeInTheDocument();
  });

  it('대상 문서 · 처리 안내 · 철회 제한 차례로 선다', () => {
    renderDialog();

    const text = screen.getByRole('dialog').textContent ?? '';
    const at = [DOCUMENT_NO, t.cancelDialog.lead, t.cancelDialog.noWithdraw].map((line) =>
      text.indexOf(line),
    );

    expect(at.every((index) => index >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('제목이 문서 종류 취소 요청의 물음이다', () => {
    renderDialog();

    expect(screen.getByRole('dialog', { name: t.cancelDialog.title('입고') })).toBeInTheDocument();
  });

  it('문서 종류를 모르면 「문서 취소를 요청할까요?」다', () => {
    renderDialog({ documentTypeName: null });

    expect(screen.getByRole('dialog', { name: t.cancelDialog.title(null) })).toBeInTheDocument();
  });

  it('확인 버튼이 무엇을 하는지 말한다', () => {
    renderDialog();

    expect(screen.getByRole('button', { name: t.cancelDialog.confirm })).toBeInTheDocument();
  });
});

describe('RequestCancelDialog — 창의 규율 3종', () => {
  it('스크림을 눌러도 닫히지 않는다', () => {
    const { props } = renderDialog();

    fireEvent.click(screen.getByRole('dialog'));

    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('나가는 길이 바닥 버튼 둘뿐이다', () => {
    renderDialog();

    const names = screen.getAllByRole('button').map((button) => button.textContent);

    expect(names).toEqual([t.cancelDialog.keepEditing, t.cancelDialog.confirm]);
  });

  it('돌아가기를 누르면 닫힌다', async () => {
    const user = userEvent.setup();
    const { props } = renderDialog();

    await user.click(screen.getByRole('button', { name: t.cancelDialog.keepEditing }));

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

describe('RequestCancelDialog — 전송 중과 실패', () => {
  it('전송 중에는 창 안의 모든 버튼이 잠긴다', () => {
    renderDialog({ isSaving: true });

    const buttons = screen.getAllByRole('button');

    expect(buttons.length).toBeGreaterThan(1);
    for (const button of buttons) expect(button).toBeDisabled();
  });

  it('전송 중이 아니면 확인이 눌린다', async () => {
    const user = userEvent.setup();
    const { props } = renderDialog();

    await user.click(screen.getByRole('button', { name: t.cancelDialog.confirm }));

    expect(props.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('배너 슬롯을 창 안에 낸다', () => {
    renderDialog({ banner: <p>합성 취소 요청 실패</p> });

    expect(screen.getByText('합성 취소 요청 실패')).toBeInTheDocument();
  });
});
