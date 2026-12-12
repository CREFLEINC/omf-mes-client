import { describe, expect, it } from 'vitest';

import {
  emptyRoleFormValues,
  isSameRoleValues,
  roleToFormValues,
  toRoleCreate,
  toRoleUpdate,
} from './role-mappers';
import type { Role, RoleFormValues } from './types';

const role: Role = {
  roleId: 5001,
  roleCode: 'SYN-ROLE-01',
  roleName: '합성 역할 A',
  description: '합성 역할 A 설명',
  isActive: true,
};

const values: RoleFormValues = {
  roleCode: 'SYN-ROLE-01',
  roleName: '합성 역할 A',
  description: '합성 역할 A 설명',
};

describe('roleToFormValues', () => {
  it('계약 표현을 폼 값으로 옮긴다', () => {
    expect(roleToFormValues(role)).toEqual(values);
  });

  it('설명이 널이거나 없으면 빈 문자열이다', () => {
    expect(roleToFormValues({ ...role, description: null }).description).toBe('');
    expect(roleToFormValues({ ...role, description: undefined }).description).toBe('');
  });
});

describe('emptyRoleFormValues', () => {
  it('모든 칸이 빈 문자열이다 — 등록 폼은 아무것도 미리 고르지 않는다', () => {
    expect(emptyRoleFormValues()).toEqual({ roleCode: '', roleName: '', description: '' });
  });

  it('부를 때마다 새 객체다 — 등록 폼의 값이 다음 폼으로 새지 않는다', () => {
    expect(emptyRoleFormValues()).not.toBe(emptyRoleFormValues());
  });
});

describe('toRoleUpdate', () => {
  it('계약이 정한 세 키만 싣는다', () => {
    expect(Object.keys(toRoleUpdate(values)).sort()).toEqual([
      'description',
      'roleCode',
      'roleName',
    ]);
  });

  it('번호와 사용 여부를 싣지 않는다', () => {
    const body: Record<string, unknown> = { ...toRoleUpdate(values) };

    expect(body).not.toHaveProperty('roleId');
    expect(body).not.toHaveProperty('isActive');
  });

  it('역할 코드를 싣는다', () => {
    expect(toRoleUpdate(values).roleCode).toBe('SYN-ROLE-01');
  });

  it('앞뒤 공백을 턴 값을 싣는다 — 눈으로 구분되지 않는 다른 값이 저장되면 안 된다', () => {
    const body = toRoleUpdate({
      roleCode: '  SYN-ROLE-01  ',
      roleName: '  합성 역할 A  ',
      description: '  합성 역할 A 설명  ',
    });

    expect(body.roleCode).toBe('SYN-ROLE-01');
    expect(body.roleName).toBe('합성 역할 A');
    expect(body.description).toBe('합성 역할 A 설명');
  });

  it('설명이 비어도 키를 빼지 않고 널을 명시한다', () => {
    const body = toRoleUpdate({ ...values, description: '' });

    expect(Object.keys(body)).toContain('description');
    expect(body.description).toBeNull();
  });

  it('공백만 넣은 설명도 널로 싣는다', () => {
    expect(toRoleUpdate({ ...values, description: '   ' }).description).toBeNull();
  });
});

describe('toRoleCreate', () => {
  it('계약이 정한 세 키만 싣는다', () => {
    expect(Object.keys(toRoleCreate(values)).sort()).toEqual([
      'description',
      'roleCode',
      'roleName',
    ]);
  });

  it('사용 여부와 번호를 싣지 않는다', () => {
    const body: Record<string, unknown> = { ...toRoleCreate(values) };

    expect(body).not.toHaveProperty('isActive');
    expect(body).not.toHaveProperty('roleId');
  });

  it('앞뒤 공백을 턴 값을 싣고 빈 설명은 널이다', () => {
    const body = toRoleCreate({
      roleCode: ' SYN-ROLE-09 ',
      roleName: ' 합성 역할 D ',
      description: '',
    });

    expect(body.roleCode).toBe('SYN-ROLE-09');
    expect(body.roleName).toBe('합성 역할 D');
    expect(body.description).toBeNull();
  });
});

describe('isSameRoleValues', () => {
  it('세 칸이 모두 같아야 같다', () => {
    expect(isSameRoleValues(values, { ...values })).toBe(true);
    expect(isSameRoleValues(values, { ...values, roleCode: 'SYN-ROLE-02' })).toBe(false);
    expect(isSameRoleValues(values, { ...values, roleName: '합성 역할 B' })).toBe(false);
    expect(isSameRoleValues(values, { ...values, description: '' })).toBe(false);
  });
});
