import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { DeactivateDialog, type DeactivateDialogProps } from './deactivate-dialog';

const t = messages.usersRoles.dialog;

const renderDialog = (overrides: Partial<DeactivateDialogProps> = {}) => {
  const onClose = vi.fn<() => void>();
  const onConfirm = vi.fn<() => void>();

  render(
    <DeactivateDialog
      open
      title={t.deactivateUserTitle}
      description={t.deactivateUserDescription}
      onClose={onClose}
      onConfirm={onConfirm}
      isSaving={false}
      banner={null}
      {...overrides}
    />,
  );

  return { onClose, onConfirm, user: userEvent.setup() };
};

describe('DeactivateDialog', () => {
  it('제목이 어느 자원을 중지하는지 밝힌다', () => {
    renderDialog();

    expect(screen.getByRole('dialog', { name: '계정 사용 중지' })).toBeInTheDocument();
  });

  it('닫기 아이콘은 기본으로 서고, 끄면 없어진다 — 사용자 쪽만 끈다(사용자 지시 2026-09-18)', () => {
    const { unmount } = render(
      <DeactivateDialog
        open
        title={t.deactivateRoleTitle}
        description={t.deactivateRoleDescription}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        isSaving={false}
        banner={null}
      />,
    );

    expect(screen.getByRole('button', { name: '닫기' })).toBeInTheDocument();
    unmount();

    renderDialog({ showCloseButton: false });

    expect(screen.queryByRole('button', { name: '닫기' })).not.toBeInTheDocument();
  });

  it('대상과 경고 라벨을 받으면 함께 보인다', () => {
    renderDialog({
      target: { caption: '사용 중지 대상', name: '합성 사용자', meta: '로그인 아이디: SYN-01' },
      warning: t.deactivateUserWarning,
    });

    expect(screen.getByText('합성 사용자')).toBeInTheDocument();
    expect(screen.getByText('로그인 아이디: SYN-01')).toBeInTheDocument();
    expect(screen.getByText(/로그인할 수 없습니다/)).toBeInTheDocument();
  });

  it('라벨 모양은 기본이 경고이고, 안내를 고르면 안내 모양이다', () => {
    const { unmount } = render(
      <DeactivateDialog
        open
        title={t.deactivateUserTitle}
        description={t.deactivateUserDescription}
        warning={t.deactivateUserWarning}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        isSaving={false}
        banner={null}
      />,
    );

    expect(screen.getByText(/로그인할 수 없습니다/)).toHaveAttribute('data-tone', 'warning');
    unmount();

    renderDialog({
      title: t.activateUserTitle,
      description: t.activateUserDescription,
      warning: t.activateUserNote,
      noteTone: 'info',
    });

    const note = screen.getByText(/다시 로그인할 수 있습니다/);
    expect(note).toHaveAttribute('data-tone', 'info');
    expect(note).toHaveTextContent('비밀번호는 사용 중지 전 그대로입니다.');
  });

  it('본문이 어느 자원을 중지하는지에 따라 달라진다', () => {
    renderDialog();

    expect(screen.getByText(/이 계정의 시스템 사용을 중지하시겠습니까/)).toBeInTheDocument();
    expect(screen.queryByText(/이 역할로 열려 있던 권한이 사라집니다/)).not.toBeInTheDocument();
  });

  it('역할 창에는 역할의 결과가 나온다', () => {
    renderDialog({
      title: t.deactivateRoleTitle,
      description: t.deactivateRoleDescription,
      warning: t.deactivateRoleWarning,
      target: { caption: t.deactivateRoleCaption, name: '합성 역할 A', meta: 'SYN-ROLE-01' },
    });

    expect(screen.getByRole('dialog', { name: '역할 사용 중지' })).toBeInTheDocument();
    expect(screen.getByText('합성 역할 A')).toBeInTheDocument();
    expect(screen.getByText('SYN-ROLE-01')).toBeInTheDocument();
    expect(screen.getByText('이 역할의 사용을 중지하시겠습니까?')).toBeInTheDocument();
    expect(screen.getByText(/신규 부여가 제한되며/)).toBeInTheDocument();
    expect(screen.queryByText(/이 계정의 시스템 사용을 중지하시겠습니까/)).not.toBeInTheDocument();
  });

  it('두 자원 모두 참조 건수·배정 건수를 내지 않는다', () => {
    renderDialog();

    expect(screen.getByRole('dialog').textContent).not.toMatch(/\d+\s*건/);
  });

  it('역할 창도 건수를 내지 않는다', () => {
    renderDialog({
      title: t.deactivateRoleTitle,
      description: t.deactivateRoleDescription,
    });

    expect(screen.getByRole('dialog').textContent).not.toMatch(/\d+\s*건/);
  });

  it('바깥 어둠을 눌러도 닫히지 않는다', async () => {
    const { onClose, user } = renderDialog();

    await user.click(screen.getByRole('dialog'));

    expect(onClose).not.toHaveBeenCalled();
  });

  it('확인과 취소를 누르면 상위에 알린다', async () => {
    const { onClose, onConfirm, user } = renderDialog();

    await user.click(screen.getByRole('button', { name: '사용 중지' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: '취소' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('보내는 중에는 확인을 다시 누를 수 없다', () => {
    renderDialog({ isSaving: true });

    expect(screen.getByRole('button', { name: '사용 중지' })).toBeDisabled();
  });

  it('실패 배너를 창 안에 낸다', () => {
    renderDialog({ banner: <p>중지 실패 표시</p> });

    expect(screen.getByText('중지 실패 표시')).toBeInTheDocument();
  });
});
