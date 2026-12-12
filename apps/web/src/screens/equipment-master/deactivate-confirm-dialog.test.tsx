import { ToastProvider } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  DeactivateConfirmDialog,
  type DeactivateConfirmDialogProps,
} from './deactivate-confirm-dialog';

const t = messages.equipmentMaster.deactivate;

const renderDialog = (overrides: Partial<DeactivateConfirmDialogProps> = {}) => {
  const onConfirm = vi.fn();
  const onClose = vi.fn();

  render(
    <ToastProvider>
      <DeactivateConfirmDialog
        title={t.title}
        target={{ caption: t.caption, name: '프레스 구역', meta: 'GRP-A' }}
        question={t.question}
        confirmLabel={t.confirm}
        impactNote={t.membersNone}
        reversibilityNote={t.notReversibleHere}
        isSaving={false}
        banner={null}
        onConfirm={onConfirm}
        onClose={onClose}
        {...overrides}
      />
    </ToastProvider>,
  );

  return { onConfirm, onClose };
};

describe('DeactivateConfirmDialog', () => {
  it('무엇을 끄는지 이름으로 밝힌다', () => {
    renderDialog();

    expect(screen.getByRole('dialog', { name: t.title })).toBeInTheDocument();
    expect(screen.getByText(t.caption)).toBeInTheDocument();
    expect(screen.getByText('프레스 구역')).toBeInTheDocument();
    expect(screen.getByText('GRP-A')).toBeInTheDocument();
    expect(screen.getByText(t.question)).toBeInTheDocument();
  });

  it('받은 파급 문장을 그대로 낸다', () => {
    renderDialog({ impactNote: t.members(12) });

    expect(screen.getByText(t.members(12))).toBeInTheDocument();
    expect(screen.queryByText(t.membersNone)).toBeNull();
  });

  it('받은 제목을 그대로 쓴다', () => {
    renderDialog({ title: t.equipmentTitle });

    expect(screen.getByRole('dialog', { name: t.equipmentTitle })).toBeInTheDocument();
  });

  it('받은 되돌릴 수 없음 문장을 그대로 낸다', () => {
    renderDialog();

    expect(screen.getByText(t.notReversibleHere)).toBeInTheDocument();
  });

  it('폐기의 문장은 사용 중지의 것과 다르다', () => {
    renderDialog({ reversibilityNote: messages.equipmentMaster.dispose.notReversible });

    expect(screen.getByText(messages.equipmentMaster.dispose.notReversible)).toBeInTheDocument();
    expect(screen.queryByText(t.notReversibleHere)).toBeNull();
  });

  it('스크림을 눌러도 닫히지 않는다', () => {
    const { onClose } = renderDialog();

    fireEvent.click(screen.getByRole('dialog'));

    expect(onClose).not.toHaveBeenCalled();
  });

  it('창 머리에 닫기 손잡이를 두지 않는다', () => {
    renderDialog();

    expect(screen.queryByRole('button', { name: messages.common.close })).toBeNull();
  });

  it('창 안에 선택칸을 두지 않는다', () => {
    renderDialog();

    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('버튼 문구가 곧 그 버튼이 하는 일이다', () => {
    renderDialog();

    expect(screen.getByRole('button', { name: t.confirm })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.confirm })).toBeNull();
  });

  it('사용 중지를 누르면 파기가 아니라 실행을 부른다', async () => {
    const user = userEvent.setup();
    const { onConfirm, onClose } = renderDialog();

    await user.click(screen.getByRole('button', { name: t.confirm }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('전송 중에는 두 버튼을 모두 누를 수 없다', () => {
    renderDialog({ isSaving: true });

    expect(screen.getByRole('button', { name: t.confirm })).toBeDisabled();
    expect(screen.getByRole('button', { name: messages.common.cancel })).toBeDisabled();
  });

  it('실패 배너를 창 안에 낸다 — 창을 닫지 않고 이유를 보여야 다시 시도할 수 있다', () => {
    renderDialog({ banner: <p>저장하지 못했습니다</p> });

    expect(screen.getByText('저장하지 못했습니다')).toBeInTheDocument();
  });
});
