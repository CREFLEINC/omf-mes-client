import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ResetPasswordDialog, TemporaryPasswordDialog } from './reset-password-dialog';

const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

afterEach(() => {
  if (clipboardDescriptor === undefined) {
    Reflect.deleteProperty(navigator, 'clipboard');
  } else {
    Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
  }
});

const issued = { loginId: 'SYN-LOGIN-01', temporaryPassword: 'SynTmp9x2k' };

describe('ResetPasswordDialog', () => {
  it('초기화를 누르면 상위에 알리고, 취소는 닫기만 한다', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(
      <ResetPasswordDialog
        open
        onClose={onClose}
        onConfirm={onConfirm}
        isSaving={false}
        banner={null}
      />,
    );

    expect(screen.getByRole('dialog', { name: '비밀번호 초기화' })).toBeInTheDocument();
    expect(screen.getByText('새로운 임시 비밀번호를 발급하시겠습니까?')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '임시 비밀번호는 발급 후 한 번만 확인할 수 있습니다.' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '닫기' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '비밀번호 초기화' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe('TemporaryPasswordDialog', () => {
  it('복사를 누르면 임시 비밀번호만 클립보드에 넣는다', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(<TemporaryPasswordDialog issued={issued} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: '임시 비밀번호 복사' }));

    expect(await screen.findByText('임시 비밀번호를 복사했습니다.')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledExactlyOnceWith('SynTmp9x2k');
  });

  it('닫기를 누르면 상위에 알린다', () => {
    const onClose = vi.fn();
    render(<TemporaryPasswordDialog issued={issued} onClose={onClose} />);

    expect(screen.getAllByRole('button', { name: '닫기' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: '닫기' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
