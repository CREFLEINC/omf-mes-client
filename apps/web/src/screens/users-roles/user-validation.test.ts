import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { INITIAL_PASSWORD_MIN_LENGTH } from './initial-password';
import {
  formatPhone,
  normalizePhone,
  USER_CREATE_FORM_FIELDS,
  USER_FORM_FIELDS,
  validateUserForm,
} from './user-validation';
import type { UserFormValues } from './types';

const t = messages.usersRoles.user.validation;

const valid: UserFormValues = {
  loginId: 'SYN-LOGIN-01',
  password: 'SynPw1234',
  userName: '합성 사용자 A',
  departmentId: '3001',
  plantId: '3',
  email: 'syn.user.a@example.invalid',
  phoneNumber: '',
  statusCode: 'SYN-STATUS-A',
};

describe('USER_FORM_FIELDS', () => {
  it('폼이 소유한 입력칸 이름을 계약이 쓰는 이름 그대로 둔다', () => {
    expect([...USER_FORM_FIELDS]).toEqual([
      'loginId',
      'userName',
      'departmentId',
      'email',
      'phoneNumber',
      'statusCode',
    ]);
  });
});

describe('USER_CREATE_FORM_FIELDS', () => {
  it('등록 목록은 USER_FORM_FIELDS 에 password 를 더한 것이고, 그 목록 자체에는 없다', () => {
    expect([...USER_CREATE_FORM_FIELDS]).toEqual([...USER_FORM_FIELDS, 'password', 'plantId']);
    expect(USER_FORM_FIELDS).not.toContain('password');
  });
});

describe('validateUserForm — 등록', () => {
  it('제대로 채운 값에는 오류가 없다', () => {
    expect(validateUserForm(valid, 'create')).toEqual({});
  });

  it('로그인 ID와 이름이 비면 필수 오류다', () => {
    const errors = validateUserForm({ ...valid, loginId: '', userName: '' }, 'create');

    expect(errors.loginId).toBeDefined();
    expect(errors.userName).toBeDefined();
  });

  it('공백만 넣으면 필수와 다른 오류가 나온다', () => {
    const errors = validateUserForm({ ...valid, loginId: '   ', userName: '  ' }, 'create');

    expect(errors.loginId).toContain('공백만');
    expect(errors.userName).toContain('공백만');
  });

  it('부서와 전자우편은 비어도 오류가 아니다', () => {
    expect(validateUserForm({ ...valid, departmentId: '', email: '' }, 'create')).toEqual({});
  });

  it('전자우편 형식이 아니면 오류다', () => {
    for (const email of ['syn.user.a', 'syn.user.a@', '@example.invalid', 'a b@example.invalid']) {
      expect(validateUserForm({ ...valid, email }, 'create').email).toBeDefined();
    }
  });

  it('전자우편 형식이 맞으면 오류가 아니다', () => {
    for (const email of ['a@b.invalid', 'syn.user.a@example.invalid', 'a+b@sub.example.invalid']) {
      expect(validateUserForm({ ...valid, email }, 'create').email).toBeUndefined();
    }
  });

  it('전자우편의 앞뒤 공백은 형식 판정에서 털어 낸다 — 저장되는 값이 그 값이다', () => {
    expect(
      validateUserForm({ ...valid, email: '  a@b.invalid  ' }, 'create').email,
    ).toBeUndefined();
  });

  it('상한 길이 그대로는 통과한다', () => {
    expect(
      validateUserForm(
        {
          ...valid,
          loginId: 'A'.repeat(100),
          userName: '가'.repeat(200),
          email: `${'a'.repeat(190)}@b.invalid`,
        },
        'create',
      ),
    ).toEqual({});
  });

  it('상한을 한 자라도 넘으면 막는다', () => {
    expect(
      validateUserForm({ ...valid, loginId: 'A'.repeat(101) }, 'create').loginId,
    ).toBeDefined();
    expect(
      validateUserForm({ ...valid, userName: '가'.repeat(201) }, 'create').userName,
    ).toBeDefined();
    expect(
      validateUserForm({ ...valid, email: `${'a'.repeat(191)}@b.invalid` }, 'create').email,
    ).toBeDefined();
  });

  it('길이는 앞뒤 공백을 턴 값으로 센다', () => {
    expect(
      validateUserForm({ ...valid, userName: `  ${'가'.repeat(200)}  ` }, 'create').userName,
    ).toBeUndefined();
    expect(
      validateUserForm({ ...valid, userName: `  ${'가'.repeat(201)}  ` }, 'create').userName,
    ).toBeDefined();
  });

  it('가운데 공백도 길이로 센다', () => {
    expect(
      validateUserForm({ ...valid, userName: `${'가'.repeat(200)} 나` }, 'create').userName,
    ).toBeDefined();
  });

  it('로그인 ID 중복을 검사하지 않는다', () => {
    expect(validateUserForm(valid, 'create').loginId).toBeUndefined();
  });

  it('초기 비밀번호가 비면 password 오류가 선다', () => {
    expect(validateUserForm({ ...valid, password: '' }, 'create').password).toBe(t.required);
  });

  it('초기 비밀번호가 규칙을 어기면 password 오류가 선다', () => {
    expect(validateUserForm({ ...valid, password: 'abcdefgh' }, 'create').password).toBe(
      t.initialPasswordWeak(INITIAL_PASSWORD_MIN_LENGTH),
    );
  });

  it('초기 비밀번호가 규칙을 채우면 password 키 자체가 없다', () => {
    expect(validateUserForm(valid, 'create')).not.toHaveProperty('password');
  });
});

describe('validateUserForm — 수정', () => {
  it('로그인 ID가 비어 있어도 오류로 잡지 않는다', () => {
    expect(validateUserForm({ ...valid, loginId: '' }, 'edit')).toEqual({});
  });

  it('이름은 그대로 필수다', () => {
    expect(validateUserForm({ ...valid, userName: '' }, 'edit').userName).toBeDefined();
    expect(validateUserForm({ ...valid, userName: '  ' }, 'edit').userName).toBeDefined();
  });

  it('전자우편 형식은 그대로 본다', () => {
    expect(validateUserForm({ ...valid, email: 'not-an-email' }, 'edit').email).toBeDefined();
  });

  it('상태 코드가 비어 있어도 오류가 아니다', () => {
    expect(validateUserForm({ ...valid, statusCode: '' }, 'edit')).toEqual({});
  });

  it('로그인 ID가 아무리 길어도 수정에서는 오류로 잡지 않는다', () => {
    expect(
      validateUserForm({ ...valid, loginId: 'A'.repeat(5000) }, 'edit').loginId,
    ).toBeUndefined();
  });

  it('이름·전자우편의 상한은 수정에서도 같다', () => {
    expect(
      validateUserForm({ ...valid, userName: '가'.repeat(201) }, 'edit').userName,
    ).toBeDefined();
    expect(
      validateUserForm({ ...valid, email: `${'a'.repeat(191)}@b.invalid` }, 'edit').email,
    ).toBeDefined();
  });

  it('비밀번호가 비어 있거나 규칙을 어겨도 password 오류를 만들지 않는다', () => {
    expect(validateUserForm({ ...valid, password: '' }, 'edit').password).toBeUndefined();
    expect(validateUserForm({ ...valid, password: 'abcdefgh' }, 'edit').password).toBeUndefined();
  });
});

describe('베트남 휴대폰 번호', () => {
  it.each(['0912345678', '+84912345678', '84912345678', '0912 345-678', ' 0912-345-678 '])(
    'US5-3 같은 번호의 여러 표기 %s 는 표준형 84912345678 이 된다',
    (input) => {
      expect(normalizePhone(input)).toBe('84912345678');
    },
  );

  it.each([
    ['유선', '0212345678'],
    ['9자리', '091234567'],
    ['11자리', '09123456789'],
    ['문자 포함', '0912abc678'],
    ['국가번호 아님', '+82912345678'],
    ['빈 문자열', ''],
  ])('US5-2 형식이 틀린 번호(%s)는 거부한다', (_label, input) => {
    expect(normalizePhone(input)).toBeNull();
  });

  it('US5-2 형식이 틀린 번호는 폼 검증이 그 칸의 오류로 막는다', () => {
    expect(validateUserForm({ ...valid, phoneNumber: '0212345678' }, 'edit')).toEqual({
      phoneNumber: t.phoneFormat,
    });
  });

  it('US5-3 표기가 달라도 맞는 번호는 통과한다', () => {
    expect(validateUserForm({ ...valid, phoneNumber: '+84 912 345 678' }, 'edit')).toEqual({});
  });

  it('비우면 오류가 아니다', () => {
    expect(validateUserForm({ ...valid, phoneNumber: '   ' }, 'edit')).toEqual({});
  });

  it('표준형을 국내 표기 0912 345 678 로 보이고, 표준형이 아니면 그대로 둔다', () => {
    expect(formatPhone('84912345678')).toBe('0912 345 678');
    expect(formatPhone(null)).toBe('');
    expect(formatPhone(undefined)).toBe('');
    expect(formatPhone('12345')).toBe('12345');
  });
});
