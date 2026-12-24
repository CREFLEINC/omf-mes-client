import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { UserFormPane, type UserFormPaneProps } from './user-form-pane';
import type { UserFormValues } from './types';

const values: UserFormValues = {
  loginId: 'SYN-LOGIN-01',
  password: 'SynPw1234',
  userName: '합성 사용자 A',
  departmentId: '3001',
  plantId: '3',
  email: 'syn.user.a@example.invalid',
  phoneNumber: '',
  statusCode: 'SYN-STATUS-A',
};

const departmentOptions = [
  { value: '', label: '미지정' },
  { value: '3001', label: 'SYN-DEPT-01 · 합성 부서 A' },
];
const statusOptions = [
  { value: 'SYN-STATUS-A', label: '재직' },
  { value: 'SYN-STATUS-B', label: '휴직' },
];

const renderPane = (overrides: Partial<UserFormPaneProps> = {}) => {
  const onChange = vi.fn<(patch: Partial<UserFormValues>) => void>();
  const onSave = vi.fn<() => void>();
  const onCancel = vi.fn<() => void>();
  const onDeactivate = vi.fn<() => void>();
  const onActivate = vi.fn<() => void>();
  const onResetPassword = vi.fn<() => void>();
  const props: UserFormPaneProps = {
    mode: 'edit',
    values,
    onChange,
    fieldErrors: {},
    banner: null,
    departmentOptions,
    statusOptions,
    statusDisabledReason: null,
    isActive: true,
    isDirty: true,
    isSaving: false,
    onSave,
    onCancel,
    onDeactivate,
    onActivate,
    onResetPassword,
    ...overrides,
  };

  render(<UserFormPane {...props} />);

  return {
    onChange,
    onSave,
    onCancel,
    onDeactivate,
    onActivate,
    onResetPassword,
    user: userEvent.setup(),
  };
};

const pane = (): HTMLElement => screen.getByRole('region', { name: '사용자 상세 정보' });

describe('UserFormPane 초기 비밀번호', () => {
  const passwordBox = (): HTMLElement => within(pane()).getByLabelText('초기 비밀번호');

  it('타이핑하면 상위에 알린다', async () => {
    const { onChange, user } = renderPane({
      mode: 'create',
      values: { ...values, loginId: '', password: '' },
    });

    await user.type(passwordBox(), 'S');

    expect(onChange).toHaveBeenCalledWith({ password: 'S' });
  });
});

describe('UserFormPane 로그인 ID', () => {
  it('등록에서만 입력칸이다', async () => {
    const { onChange, user } = renderPane({ mode: 'create', values: { ...values, loginId: '' } });

    const input = within(pane()).getByRole('textbox', { name: '로그인 아이디' });

    await user.type(input, 'S');

    expect(onChange).toHaveBeenCalledWith({ loginId: 'S' });
  });
});

describe('UserFormPane 상태', () => {
  it('상태 목록에서 값을 고르면 상위에 알린다', async () => {
    const { onChange, user } = renderPane();

    await user.click(within(pane()).getByLabelText('재직 상태'));
    await user.click(screen.getByRole('option', { name: '휴직' }));

    expect(onChange).toHaveBeenCalledWith({ statusCode: 'SYN-STATUS-B' });
  });
});

describe('UserFormPane 입력', () => {
  it('이름·전자우편을 고치면 상위에 알린다', async () => {
    const { onChange, user } = renderPane({ values: { ...values, userName: '', email: '' } });

    await user.type(within(pane()).getByRole('textbox', { name: '이름' }), '가');
    expect(onChange).toHaveBeenCalledWith({ userName: '가' });

    await user.type(within(pane()).getByRole('textbox', { name: '이메일' }), 'a');
    expect(onChange).toHaveBeenCalledWith({ email: 'a' });
  });

  it('휴대폰 번호는 이메일 다음 칸이고 필수가 아니며, 고치면 상위에 알린다', async () => {
    const { onChange, user } = renderPane();

    const textboxes = within(pane()).getAllByRole('textbox');
    const email = within(pane()).getByRole('textbox', { name: '이메일' });
    const phone = within(pane()).getByRole('textbox', { name: '휴대전화번호' });
    expect(textboxes.indexOf(phone)).toBe(textboxes.indexOf(email) + 1);
    expect(phone).not.toHaveAttribute('aria-required');

    await user.type(phone, '0');
    expect(onChange).toHaveBeenCalledWith({ phoneNumber: '0' });
  });

  it('부서를 고르면 상위에 알린다', async () => {
    const { onChange, user } = renderPane({ values: { ...values, departmentId: '' } });

    await user.click(within(pane()).getByLabelText('소속 부서'));
    await user.click(await screen.findByRole('option', { name: /SYN-DEPT-01/ }));

    expect(onChange).toHaveBeenCalledWith({ departmentId: '3001' });
  });
});

describe('UserFormPane 액션', () => {
  it('수정에는 사용 중지가 있고 누르면 상위에 알린다', async () => {
    const { onDeactivate, user } = renderPane({ mode: 'edit' });

    await user.click(within(pane()).getByRole('button', { name: '사용 중지' }));

    expect(onDeactivate).toHaveBeenCalledTimes(1);
  });

  it('이미 미사용이면 사용 중지 대신 사용 재개가 서고 누르면 상위에 알린다', async () => {
    const { onActivate, onDeactivate, user } = renderPane({ isActive: false });

    expect(within(pane()).queryByRole('button', { name: '사용 중지' })).not.toBeInTheDocument();
    await user.click(within(pane()).getByRole('button', { name: '사용 재개' }));

    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onDeactivate).not.toHaveBeenCalled();
  });

  it('수정에는 비밀번호 초기화가 있고 누르면 상위에 알린다', async () => {
    const { onResetPassword, user } = renderPane({ mode: 'edit' });

    await user.click(within(pane()).getByRole('button', { name: '비밀번호 초기화' }));

    expect(onResetPassword).toHaveBeenCalledTimes(1);
  });

  it('저장과 취소를 누르면 상위에 알린다', async () => {
    const { onSave, onCancel, user } = renderPane();

    await user.click(within(pane()).getByRole('button', { name: '저장' }));
    expect(onSave).toHaveBeenCalledTimes(1);

    await user.click(within(pane()).getByRole('button', { name: '취소' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
