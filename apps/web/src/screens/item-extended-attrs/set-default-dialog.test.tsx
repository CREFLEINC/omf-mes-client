import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SetDefaultDialog } from './set-default-dialog';

const renderDialog = (overrides: Partial<Parameters<typeof SetDefaultDialog>[0]> = {}) => {
  const onClose = vi.fn<() => void>();
  const onConfirm = vi.fn<() => void>();

  render(
    <SetDefaultDialog
      bomName="SYN-BOM-01 · Rev 1"
      isSaving={false}
      banner={null}
      onClose={onClose}
      onConfirm={onConfirm}
      {...overrides}
    />,
  );

  return { onClose, onConfirm, user: userEvent.setup() };
};

describe('SetDefaultDialog', () => {
  it('기존 기본이 자동 해제된다는 사실을 본문이 밝힌다', () => {
    renderDialog();

    expect(
      screen.getByText('같은 품목의 기존 기본 자재 명세서는 자동으로 해제됩니다.'),
    ).toBeInTheDocument();
  });

  it('제목이 대상 자재 명세서를 담는다', () => {
    renderDialog();

    expect(screen.getByRole('dialog', { name: /SYN-BOM-01 · Rev 1/ })).toBeInTheDocument();
  });

  it('확인이 바깥에 알린다', async () => {
    const { onConfirm, user } = renderDialog();

    await user.click(screen.getByRole('button', { name: '기본으로 지정' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('취소가 바깥에 알린다', async () => {
    const { onClose, onConfirm, user } = renderDialog();

    await user.click(screen.getByRole('button', { name: '취소' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('보내는 중에는 확인을 다시 누를 수 없다', () => {
    renderDialog({ isSaving: true });

    expect(screen.getByRole('button', { name: '기본으로 지정' })).toBeDisabled();
  });

  it('실패 배너를 창 안에 담는다', () => {
    renderDialog({ banner: <p>권한이 없습니다</p> });

    expect(screen.getByText('권한이 없습니다')).toBeInTheDocument();
  });
});
