import { afterEach, describe, expect, it, vi } from 'vitest';

import { filledUserFixture, inactiveUserFixture, nullFieldUserFixture } from './fixtures';
import { FALLBACK_INITIAL_PASSWORD } from './initial-password';
import {
  appUserToFormValues,
  emptyUserFormValues,
  isSameUserValues,
  toAppUserCreate,
  toAppUserUpdate,
} from './user-mappers';
import type { UserFormValues } from './types';

const filled: UserFormValues = {
  loginId: 'SYN-LOGIN-01',
  password: 'SYN-PW-0001a',
  userName: '합성 사용자 A',
  departmentId: '3001',
  plantId: '',
  email: 'syn.user.a@example.invalid',
  phoneNumber: '',
  statusCode: 'SYN-STATUS-A',
};

describe('appUserToFormValues', () => {
  it('계약 표현을 폼 표현으로 옮긴다 — 비밀번호는 항상 비운다', () => {
    expect(appUserToFormValues(filledUserFixture)).toEqual({ ...filled, password: '' });
  });

  it('널·없음을 빈 문자열로 모은다 — 입력칸의 「지정하지 않음」이 하나의 값이어야 한다', () => {
    const values = appUserToFormValues(nullFieldUserFixture);

    expect(values.departmentId).toBe('');
    expect(values.email).toBe('');
  });

  it('계약이 키를 빼고 주는 경우도 빈 문자열로 모은다', () => {
    const values = appUserToFormValues({
      appUserId: 1004,
      loginId: 'SYN-LOGIN-04',
      userName: '합성 사용자 D',
      statusCode: 'SYN-STATUS-A',
      isActive: true,
    });

    expect(values.departmentId).toBe('');
    expect(values.email).toBe('');
  });

  it('서버의 표준형 휴대폰 번호를 국내 표기로 옮기고, 칸이 없으면 빈 값이다', () => {
    expect(
      appUserToFormValues({ ...filledUserFixture, phoneNumber: '84912345678' } as never)
        .phoneNumber,
    ).toBe('0912 345 678');
    expect(appUserToFormValues(filledUserFixture).phoneNumber).toBe('');
  });

  it('상태 코드를 서버가 준 그대로 들고 있는다', () => {
    expect(appUserToFormValues(nullFieldUserFixture).statusCode).toBe('SYN-STATUS-B');
    expect(appUserToFormValues(inactiveUserFixture).statusCode).toBe('');
  });
});

describe('emptyUserFormValues', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('비밀번호 · 재직 상태 외 나머지 칸은 빈 값으로 시작한다', () => {
    vi.stubEnv('VITE_DEFAULT_INITIAL_PASSWORD', '');

    const values = emptyUserFormValues();

    expect(values.loginId).toBe('');
    expect(values.userName).toBe('');
    expect(values.departmentId).toBe('');
    expect(values.email).toBe('');
    expect(values.statusCode).toBe('EMPLOYED');
  });

  it('환경변수가 있으면 초기 비밀번호를 그 값으로 시딩한다', () => {
    vi.stubEnv('VITE_DEFAULT_INITIAL_PASSWORD', 'SYN-PW-0002b');

    expect(emptyUserFormValues().password).toBe('SYN-PW-0002b');
  });

  it('환경변수가 없으면 코드 기본값으로 시딩한다', () => {
    vi.stubEnv('VITE_DEFAULT_INITIAL_PASSWORD', '');

    expect(emptyUserFormValues().password).toBe(FALLBACK_INITIAL_PASSWORD);
  });
});

describe('toAppUserUpdate', () => {
  it('로그인 ID를 싣지 않는다', () => {
    expect(Object.keys(toAppUserUpdate(filled))).not.toContain('loginId');
  });

  it('번호·사용 여부를 싣지 않는다 — 번호는 경로에 있고 사용 여부는 전용 액션으로만 바뀐다', () => {
    const keys = Object.keys(toAppUserUpdate(filled));

    expect(keys).not.toContain('appUserId');
    expect(keys).not.toContain('isActive');
  });

  it('비밀번호를 싣지 않는다 — 계약의 수정 본문에 자리가 없다', () => {
    expect(Object.keys(toAppUserUpdate(filled))).not.toContain('password');
  });

  it('계약이 필수로 둔 이름과 선택한 상태가 실린다', () => {
    const body = toAppUserUpdate(filled);

    expect(body.userName).toBe('합성 사용자 A');
    expect(Object.keys(body)).toContain('statusCode');
  });

  it('선택한 상태 코드를 그대로 싣는다 — 이제 필수라 비워도 키를 뺄 수 없다', () => {
    expect(toAppUserUpdate(filled).statusCode).toBe('SYN-STATUS-A');
    expect(toAppUserUpdate({ ...filled, statusCode: '' }).statusCode).toBe('');
  });

  it('비운 부서·전자우편은 키를 빼지 않고 널을 명시한다', () => {
    const body = toAppUserUpdate({ ...filled, departmentId: '', email: '' });

    expect(body.departmentId).toBeNull();
    expect(body.email).toBeNull();
    expect(Object.keys(body)).toContain('departmentId');
    expect(Object.keys(body)).toContain('email');
  });

  it('휴대폰 번호는 표준형으로 싣고, 비우면 널을 명시한다', () => {
    expect(toAppUserUpdate({ ...filled, phoneNumber: '0912 345 678' }).phoneNumber).toBe(
      '84912345678',
    );
    const body = toAppUserUpdate({ ...filled, phoneNumber: '' });
    expect(Object.keys(body)).toContain('phoneNumber');
    expect(body.phoneNumber).toBeNull();
  });

  it('부서 번호를 숫자로 옮긴다 — 계약이 정수를 받는다', () => {
    expect(toAppUserUpdate(filled).departmentId).toBe(3001);
  });

  it('이름과 전자우편의 앞뒤 공백을 턴다', () => {
    const body = toAppUserUpdate({
      ...filled,
      userName: '  합성 사용자 A  ',
      email: '  a@b.invalid  ',
    });

    expect(body.userName).toBe('합성 사용자 A');
    expect(body.email).toBe('a@b.invalid');
  });

  it('공백만 넣은 전자우편은 널이 된다', () => {
    expect(toAppUserUpdate({ ...filled, email: '   ' }).email).toBeNull();
  });
});

describe('toAppUserCreate', () => {
  it('등록에서만 로그인 ID를 싣는다', () => {
    expect(toAppUserCreate(filled).loginId).toBe('SYN-LOGIN-01');
  });

  it('초기 비밀번호를 싣는다', () => {
    expect(toAppUserCreate(filled).password).toBe(filled.password);
  });

  it('비밀번호는 앞뒤 공백을 다듬지 않는다 — 로그인 ID는 다듬는다', () => {
    const body = toAppUserCreate({
      ...filled,
      loginId: '  SYN-LOGIN-01  ',
      password: '  SYN-PW-0001a  ',
    });

    expect(body.password).toBe('  SYN-PW-0001a  ');
    expect(body.loginId).toBe('SYN-LOGIN-01');
  });

  it('비밀번호가 빈 값이어도 키를 빼지 않는다', () => {
    const body = toAppUserCreate({ ...filled, password: '' });

    expect(Object.keys(body)).toContain('password');
    expect(body.password).toBe('');
  });

  it('고른 상태는 싣고 미지정이면 서버의 재직 기본값을 쓴다', () => {
    expect(toAppUserCreate(filled).statusCode).toBe('SYN-STATUS-A');
    expect(Object.keys(toAppUserCreate({ ...filled, statusCode: '' }))).not.toContain('statusCode');
  });

  it('사용 여부를 싣지 않는다 — 신규는 항상 사용 중이다', () => {
    expect(Object.keys(toAppUserCreate(filled))).not.toContain('isActive');
  });

  it('비운 부서·전자우편은 널을 명시한다', () => {
    const body = toAppUserCreate({ ...filled, departmentId: '', email: '' });

    expect(body.departmentId).toBeNull();
    expect(body.email).toBeNull();
  });

  it('휴대폰 번호를 표준형으로 싣는다', () => {
    expect(toAppUserCreate({ ...filled, phoneNumber: '+84 912-345-678' }).phoneNumber).toBe(
      '84912345678',
    );
    expect(toAppUserCreate(filled).phoneNumber).toBeNull();
  });

  it('로그인 ID의 앞뒤 공백을 턴다', () => {
    expect(toAppUserCreate({ ...filled, loginId: '  SYN-LOGIN-01  ' }).loginId).toBe(
      'SYN-LOGIN-01',
    );
  });
});

describe('isSameUserValues', () => {
  it('모든 칸이 같아야 같다', () => {
    expect(isSameUserValues(filled, { ...filled })).toBe(true);
  });

  it('칸 하나만 달라도 다르다 — password 칸도 포함한다', () => {
    for (const key of Object.keys(filled) as (keyof UserFormValues)[]) {
      expect(isSameUserValues(filled, { ...filled, [key]: 'SYN-CHANGED' })).toBe(false);
    }
  });

  it('비밀번호만 달라도 다르다고 본다', () => {
    expect(isSameUserValues(filled, { ...filled, password: 'SYN-PW-CHANGED' })).toBe(false);
  });
});
