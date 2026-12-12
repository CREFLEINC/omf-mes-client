import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ActivationDialog, type ActivationDialogProps } from './activation-dialog';

const t = messages.approvalRoute;

const renderDialog = (overrides: Partial<ActivationDialogProps> = {}) => {
  const props: ActivationDialogProps = {
    intent: 'deactivate',
    approvalTypeCode: 'GOODS_ISSUE_DISPOSAL',
    inProgressCount: 3,
    stepCount: 2,
    isSaving: false,
    banner: null,
    onClose: vi.fn(),
    onConfirm: vi.fn(),
    ...overrides,
  };

  return { ...render(<ActivationDialog {...props} />), props };
};

describe('ActivationDialog — 사용 중지', () => {
  it('무엇이 막히는지를 승인 유형과 함께 말한다', () => {
    renderDialog();

    expect(screen.getByText(t.dialog.deactivateBlocks('폐기 출고'))).toBeInTheDocument();
  });

  it('진행 중인 요청이 그대로 진행된다는 사실을 건수와 함께 말한다', () => {
    renderDialog();

    expect(screen.getByText(t.dialog.deactivateInProgress(3))).toBeInTheDocument();
  });

  it('건수를 넘겨받은 값 그대로 낸다', () => {
    renderDialog({ inProgressCount: 7 });

    expect(screen.getByText(t.dialog.deactivateInProgress(7))).toBeInTheDocument();
    expect(screen.queryByText(t.dialog.deactivateInProgress(3))).not.toBeInTheDocument();
  });

  it('진행 중인 요청이 없으면 없다고 말한다', () => {
    renderDialog({ inProgressCount: 0 });

    expect(screen.getByText(t.dialog.deactivateInProgressNone)).toBeInTheDocument();
    expect(screen.queryByText(t.dialog.deactivateInProgress(0))).not.toBeInTheDocument();
  });

  it('되돌릴 수 있다는 사실을 말한다', () => {
    renderDialog();

    expect(screen.getByText(t.dialog.deactivateReversible)).toBeInTheDocument();
  });

  it('확인 버튼이 「사용 중지」다', async () => {
    const user = userEvent.setup();
    const { props } = renderDialog();

    await user.click(screen.getByRole('button', { name: messages.common.deactivate }));

    expect(props.onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe('ActivationDialog — 다시 사용', () => {
  it('무엇이 열리는지와 단계 수를 말한다', () => {
    renderDialog({ intent: 'activate' });

    expect(screen.getByText(t.dialog.activateOpens('폐기 출고'))).toBeInTheDocument();
    expect(screen.getByText(t.dialog.targetMeta(2))).toBeInTheDocument();
  });

  it('끄기의 문장을 내지 않는다', () => {
    renderDialog({ intent: 'activate' });

    expect(screen.queryByText(t.dialog.deactivateBlocks('폐기 출고'))).not.toBeInTheDocument();
    expect(screen.queryByText(t.dialog.deactivateInProgress(3))).not.toBeInTheDocument();
  });

  it('확인 버튼이 「다시 사용」이다', async () => {
    const user = userEvent.setup();
    const { props } = renderDialog({ intent: 'activate' });

    await user.click(screen.getByRole('button', { name: t.actions.activate }));

    expect(props.onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe('ActivationDialog — 창의 경계', () => {
  it('닫기(X) 단추가 없다', () => {
    renderDialog();

    expect(screen.getByText(t.dialog.deactivateReversible)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '닫기' })).toBeNull();
  });

  it('선택칸이 없다', () => {
    renderDialog();

    expect(screen.getByText(t.dialog.deactivateReversible)).toBeInTheDocument();
    expect(screen.queryAllByRole('combobox')).toHaveLength(0);
    expect(screen.queryAllByRole('listbox')).toHaveLength(0);
  });

  it('내부 번호를 내지 않는다', () => {
    const { container } = renderDialog();

    expect(screen.getByText(t.dialog.deactivateBlocks('폐기 출고'))).toBeInTheDocument();
    expect(container.textContent).not.toContain('9001');
  });

  it('창 머리에 닫기 손잡이를 두지 않는다', () => {
    renderDialog();

    expect(screen.getByRole('button', { name: messages.common.cancel })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.close })).toBeNull();
  });

  it('전송 중에는 창 안의 모든 버튼이 잠긴다', () => {
    renderDialog({ isSaving: true });

    const buttons = screen.getAllByRole('button');

    expect(buttons.length).toBeGreaterThan(1);
    for (const button of buttons) expect(button).toBeDisabled();
  });

  it('Escape는 닫기 요청으로 이어진다', () => {
    const { props } = renderDialog({ isSaving: true });

    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { bubbles: false, cancelable: true }),
    );

    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('스크림을 눌러도 닫히지 않는다', () => {
    const { props } = renderDialog();

    fireEvent.click(screen.getByRole('dialog'));

    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('취소를 누르면 닫힌다', async () => {
    const user = userEvent.setup();
    const { props } = renderDialog();

    await user.click(screen.getByRole('button', { name: messages.common.cancel }));

    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('배너 슬롯을 창 안에 낸다', () => {
    renderDialog({ banner: <p>합성 저장 실패</p> });

    expect(screen.getByText('합성 저장 실패')).toBeInTheDocument();
  });
});
