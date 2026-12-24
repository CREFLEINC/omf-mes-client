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

describe('RequestCancelDialog — 창의 규율 3종', () => {
  it('스크림을 눌러도 닫히지 않는다', () => {
    const { props } = renderDialog();

    fireEvent.click(screen.getByRole('dialog'));

    expect(props.onClose).not.toHaveBeenCalled();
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
  it('전송 중이 아니면 확인이 눌린다', async () => {
    const user = userEvent.setup();
    const { props } = renderDialog();

    await user.click(screen.getByRole('button', { name: t.cancelDialog.confirm }));

    expect(props.onConfirm).toHaveBeenCalledTimes(1);
  });
});
