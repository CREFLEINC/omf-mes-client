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

const describedTextOf = (box: HTMLElement): string =>
  (box.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter((id) => id !== '')
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ');

describe('UserFormPane 초기 비밀번호', () => {
  const passwordBox = (): HTMLElement => within(pane()).getByLabelText('초기 비밀번호');

  it('등록에서만 칸이 선다', () => {
    renderPane({ mode: 'create', values: { ...values, loginId: '' } });

    expect(passwordBox()).toBeInTheDocument();
  });

  it('수정에는 칸이 없다 — 수정 요청 본문에 그 키가 없다', () => {
    renderPane({ mode: 'edit' });

    expect(within(pane()).queryByLabelText('초기 비밀번호')).not.toBeInTheDocument();
  });

  it('type이 password이고 새 비밀번호로 자동완성한다', () => {
    renderPane({ mode: 'create', values: { ...values, loginId: '' } });

    const input = passwordBox();

    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveAttribute('autoComplete', 'new-password');
  });

  it('필수 표시가 붙는다 — 저장을 눌러야 필수임을 알게 되면 안 된다', () => {
    renderPane({ mode: 'create', values: { ...values, loginId: '' } });

    expect(passwordBox()).toHaveAttribute('aria-required', 'true');
  });

  it('규칙 도움말이 없다', () => {
    renderPane({ mode: 'create', values: { ...values, loginId: '' } });

    expect(describedTextOf(passwordBox())).toBe('');
    expect(within(pane()).queryByText(/숫자와 알파벳을 함께 넣어/)).not.toBeInTheDocument();
  });

  it('규칙을 어기면 오류 문구가 칸에 이어진다 — 규칙을 알 수 있는 자리다', () => {
    const errorText = '초기 비밀번호는 숫자와 영문을 섞어 8자 이상으로 입력해 주세요.';

    renderPane({
      mode: 'create',
      values: { ...values, loginId: '' },
      fieldErrors: { password: errorText },
    });

    expect(describedTextOf(passwordBox())).toBe(errorText);
  });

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
  it('수정에서는 입력칸이 아니라 값 표기다', () => {
    renderPane({ mode: 'edit' });

    expect(
      within(pane()).queryByRole('textbox', { name: '로그인 아이디' }),
    ).not.toBeInTheDocument();
    expect(within(pane()).getByText('SYN-LOGIN-01')).toBeInTheDocument();
  });

  it('수정에서도 잠금 안내 문구가 없다', () => {
    renderPane({ mode: 'edit' });

    expect(within(pane()).queryByText(/변경할 수 없습니다/)).not.toBeInTheDocument();
  });

  it('등록에서만 입력칸이다', async () => {
    const { onChange, user } = renderPane({ mode: 'create', values: { ...values, loginId: '' } });

    const input = within(pane()).getByRole('textbox', { name: '로그인 아이디' });

    await user.type(input, 'S');

    expect(onChange).toHaveBeenCalledWith({ loginId: 'S' });
  });

  it('등록에는 잠금 사유가 없다 — 아직 정할 수 있는 값이다', () => {
    renderPane({ mode: 'create', values: { ...values, loginId: '' } });

    expect(within(pane()).queryByText(/변경할 수 없습니다/)).not.toBeInTheDocument();
  });
});

describe('UserFormPane 상태', () => {
  it('상태 목록에서 값을 고르면 상위에 알린다', async () => {
    const { onChange, user } = renderPane();

    await user.click(within(pane()).getByLabelText('재직 상태'));
    await user.click(screen.getByRole('option', { name: '휴직' }));

    expect(onChange).toHaveBeenCalledWith({ statusCode: 'SYN-STATUS-B' });
  });

  it('등록에서 상태를 비우면 재직 기본값 안내를 보인다', () => {
    renderPane({ mode: 'create', values: { ...values, loginId: '', statusCode: '' } });

    expect(within(pane()).getByLabelText('재직 상태')).toHaveTextContent('기본값(재직)');
  });

  it('상태 목록 조회 실패 때만 선택을 막고 사유를 보인다', () => {
    renderPane({ statusOptions: [], statusDisabledReason: '상태 목록을 불러오지 못했습니다.' });

    expect(within(pane()).getByLabelText('재직 상태')).toBeDisabled();
    expect(within(pane()).getByText('상태 목록을 불러오지 못했습니다.')).toBeInTheDocument();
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

  it('US5-2 휴대폰 번호 형식 오류가 그 칸에 나온다', () => {
    const message = '베트남 휴대폰 번호 형식이 아닙니다 (예: 0912 345 678)';
    renderPane({
      values: { ...values, phoneNumber: '0212' },
      fieldErrors: { phoneNumber: message },
    });

    expect(within(pane()).getByText(message)).toBeInTheDocument();
  });

  it('부서를 고르면 상위에 알린다', async () => {
    const { onChange, user } = renderPane({ values: { ...values, departmentId: '' } });

    await user.click(within(pane()).getByLabelText('소속 부서'));
    await user.click(await screen.findByRole('option', { name: /SYN-DEPT-01/ }));

    expect(onChange).toHaveBeenCalledWith({ departmentId: '3001' });
  });

  it('필수 칸에 표시가 붙는다 — 저장을 눌러야 필수임을 알게 되면 안 된다', () => {
    renderPane({ mode: 'create', values: { ...values, loginId: '' } });

    expect(within(pane()).getByRole('textbox', { name: '로그인 아이디' })).toHaveAttribute(
      'aria-required',
      'true',
    );
    expect(within(pane()).getByRole('textbox', { name: '이름' })).toHaveAttribute(
      'aria-required',
      'true',
    );
  });

  it('필드 오류가 그 칸 옆에 나온다', () => {
    renderPane({ fieldErrors: { userName: '필수 입력 항목입니다.' } });

    expect(within(pane()).getByText('필수 입력 항목입니다.')).toBeInTheDocument();
  });

  it('저장 실패 배너 슬롯을 그대로 낸다', () => {
    renderPane({ banner: <p>저장 실패 표시</p> });

    expect(within(pane()).getByText('저장 실패 표시')).toBeInTheDocument();
  });
});

describe('UserFormPane 액션', () => {
  it('고친 것이 없으면 저장이 비활성이고 사유 문구는 내지 않는다', () => {
    renderPane({ isDirty: false });

    const save = within(pane()).getByRole('button', { name: '저장' });

    expect(save).toBeDisabled();
    expect(within(pane()).queryByText(/저장은 변경된 내용이 있을 때/)).not.toBeInTheDocument();
  });

  it('등록에서 입력이 없으면 사용자 추가가 비활성이고 사유 문구는 내지 않는다', () => {
    renderPane({ mode: 'create', isDirty: false, values: { ...values, loginId: '' } });

    expect(within(pane()).getByRole('button', { name: '사용자 추가' })).toBeDisabled();
    expect(within(pane()).queryByText(/입력한 내용이 있을 때/)).not.toBeInTheDocument();
  });

  it('등록의 취소는 고친 것이 없어도 누를 수 있다', () => {
    renderPane({ mode: 'create', isDirty: false, values: { ...values, loginId: '' } });

    expect(within(pane()).getByRole('button', { name: '취소' })).toBeEnabled();
  });

  it('수정의 취소는 고친 것이 있을 때만 의미가 있다', () => {
    renderPane({ mode: 'edit', isDirty: false });

    expect(within(pane()).getByRole('button', { name: '취소' })).toBeDisabled();
  });

  it('저장 중에는 저장을 다시 누를 수 없다', () => {
    renderPane({ isSaving: true });

    expect(within(pane()).getByRole('button', { name: '저장' })).toBeDisabled();
  });

  it('등록의 주 액션은 「사용자 추가」다', () => {
    renderPane({ mode: 'create', values: { ...values, loginId: '' } });

    expect(within(pane()).getByRole('button', { name: '사용자 추가' })).toBeInTheDocument();
    expect(within(pane()).queryByRole('button', { name: '저장' })).not.toBeInTheDocument();
  });

  it('등록에는 사용 중지가 아예 없다', () => {
    renderPane({ mode: 'create', values: { ...values, loginId: '' } });

    expect(within(pane()).queryByRole('button', { name: '사용 중지' })).not.toBeInTheDocument();
  });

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

  it('사용 중인 사용자에게는 사용 재개가 없다', () => {
    renderPane({ isActive: true });

    expect(within(pane()).queryByRole('button', { name: '사용 재개' })).not.toBeInTheDocument();
  });

  it('미사용이면 표제 옆에 「미사용」 라벨이 붙는다', () => {
    renderPane({ isActive: false });

    const heading = within(pane()).getByRole('heading', { name: '사용자 상세 정보' });
    expect(heading.parentElement).toHaveTextContent('미사용');
  });

  it('사용 중이면 표제 옆에 「미사용」 라벨이 없다', () => {
    renderPane({ isActive: true });

    expect(within(pane()).queryByText('미사용')).not.toBeInTheDocument();
  });

  it('등록에는 비밀번호 초기화가 없다', () => {
    renderPane({ mode: 'create', values: { ...values, loginId: '' } });

    expect(
      within(pane()).queryByRole('button', { name: '비밀번호 초기화' }),
    ).not.toBeInTheDocument();
  });

  it('수정에는 비밀번호 초기화가 있고 누르면 상위에 알린다', async () => {
    const { onResetPassword, user } = renderPane({ mode: 'edit' });

    await user.click(within(pane()).getByRole('button', { name: '비밀번호 초기화' }));

    expect(onResetPassword).toHaveBeenCalledTimes(1);
  });

  it('비밀번호 초기화·사용 중지는 취소·저장과 다른 묶음이다', () => {
    renderPane({ mode: 'edit' });

    const reset = within(pane()).getByRole('button', { name: '비밀번호 초기화' });
    const group = reset.closest('.users-roles-account-actions') as HTMLElement;

    expect(group).not.toBeNull();
    expect(within(group).getByRole('button', { name: '사용 중지' })).toBeInTheDocument();
    expect(within(group).queryByRole('button', { name: '저장' })).not.toBeInTheDocument();
    expect(within(group).queryByRole('button', { name: '취소' })).not.toBeInTheDocument();
  });

  it('미사용 사용자에게도 비밀번호 초기화는 누를 수 있다', () => {
    renderPane({ isActive: false });

    expect(within(pane()).getByRole('button', { name: '비밀번호 초기화' })).toBeEnabled();
  });

  it('저장과 취소를 누르면 상위에 알린다', async () => {
    const { onSave, onCancel, user } = renderPane();

    await user.click(within(pane()).getByRole('button', { name: '저장' }));
    expect(onSave).toHaveBeenCalledTimes(1);

    await user.click(within(pane()).getByRole('button', { name: '취소' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
