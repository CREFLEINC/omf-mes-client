import { describe, expect, it } from 'vitest';

import { ROLE_FORM_FIELDS, validateRoleForm } from './role-validation';
import type { RoleFormValues } from './types';

const valid: RoleFormValues = {
  roleCode: 'SYN-ROLE-01',
  roleName: '합성 역할 A',
  description: '합성 역할 A 설명',
};

describe('ROLE_FORM_FIELDS', () => {
  it('폼이 소유한 입력칸 이름만 담는다', () => {
    expect([...ROLE_FORM_FIELDS].sort()).toEqual(['description', 'roleCode', 'roleName']);
  });

  it('사용 여부는 담지 않는다 — 그 값을 고치는 입력칸이 없다', () => {
    expect(ROLE_FORM_FIELDS).not.toContain('isActive');
  });
});

describe('validateRoleForm', () => {
  it('올바른 값이면 오류가 없다', () => {
    expect(validateRoleForm(valid)).toEqual({});
  });

  it('설명은 비어도 된다 — 계약이 널을 허용한다', () => {
    expect(validateRoleForm({ ...valid, description: '' })).toEqual({});
  });

  it('역할 코드와 역할명은 필수다', () => {
    const errors = validateRoleForm({ roleCode: '', roleName: '', description: '' });

    expect(errors.roleCode).toBeDefined();
    expect(errors.roleName).toBeDefined();
  });

  it('공백만 넣은 필수 칸은 다른 사유로 막힌다', () => {
    const errors = validateRoleForm({ roleCode: '   ', roleName: '   ', description: '' });

    expect(errors.roleCode).toContain('공백');
    expect(errors.roleName).toContain('공백');
  });

  it('역할 코드는 50자까지 되고 51자부터 막힌다', () => {
    expect(validateRoleForm({ ...valid, roleCode: 'A'.repeat(50) }).roleCode).toBeUndefined();
    expect(validateRoleForm({ ...valid, roleCode: 'A'.repeat(51) }).roleCode).toBeDefined();
    expect(
      validateRoleForm({ ...valid, roleCode: `  ${'A'.repeat(50)}  ` }).roleCode,
    ).toBeUndefined();
  });

  it('역할명은 200자까지 되고 201자부터 막힌다', () => {
    expect(validateRoleForm({ ...valid, roleName: '가'.repeat(200) }).roleName).toBeUndefined();
    expect(validateRoleForm({ ...valid, roleName: '가'.repeat(201) }).roleName).toBeDefined();
  });

  it('역할 코드 검사에 등록·수정의 구분이 없다', () => {
    expect(validateRoleForm({ ...valid, roleCode: '' }).roleCode).toBeDefined();
    expect(validateRoleForm({ ...valid, roleCode: 'A'.repeat(51) }).roleCode).toBeDefined();
  });

  it('중복 판정에 쓸 목록을 받지 않는다', () => {
    expect(validateRoleForm).toHaveLength(1);
  });

  it('설명의 길이를 막지 않는다', () => {
    expect(validateRoleForm({ ...valid, description: '가'.repeat(1000) })).toEqual({});
  });
});
