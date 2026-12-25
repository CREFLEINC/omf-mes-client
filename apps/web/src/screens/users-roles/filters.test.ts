import { describe, expect, it } from 'vitest';

import {
  applySelection,
  hasAnyRoleFilter,
  hasAnyUserFilter,
  isCreating,
  nextRoleCode,
  readPage,
  readRoleFilters,
  readSelectedId,
  readUserFilters,
  toRoleListQuery,
  toRoleSearchParams,
  toUserListQuery,
  toUserSearchParams,
} from './filters';
import type { RoleFilters, UserFilters } from './types';

const params = (search: string): URLSearchParams => new URLSearchParams(search);

const EMPTY: UserFilters = { q: '', departmentId: '', statusCode: '', includeInactive: false };

const EMPTY_ROLE: RoleFilters = { q: '', includeInactive: false, status: '' };

describe('readUserFilters', () => {
  it('키가 하나도 없으면 빈 조건이다', () => {
    expect(readUserFilters(params(''))).toEqual(EMPTY);
  });

  it('검색어·부서·상태·미사용 포함을 읽는다', () => {
    expect(readUserFilters(params('q=SYN-LOGIN&dept=3001&status=EMPLOYED&inactive=1'))).toEqual({
      q: 'SYN-LOGIN',
      departmentId: '3001',
      statusCode: 'EMPLOYED',
      includeInactive: true,
    });
  });

  it('미사용 포함은 「1」일 때만 켜진다 — 주소를 손으로 고쳐도 뜻이 흔들리지 않는다', () => {
    expect(readUserFilters(params('inactive=true')).includeInactive).toBe(false);
    expect(readUserFilters(params('inactive=0')).includeInactive).toBe(false);
    expect(readUserFilters(params('inactive=')).includeInactive).toBe(false);
    expect(readUserFilters(params('inactive=1')).includeInactive).toBe(true);
  });

  it('부서 번호가 식별자로 쓸 수 없는 값이면 「전체」로 본다', () => {
    for (const raw of ['abc', '-1', '1.5', '0', ' 1', '1e3', 'NaN', '']) {
      expect(readUserFilters(params(`dept=${raw}`)).departmentId).toBe('');
    }
  });

  it('부서 번호가 1 이상의 정수면 그대로 읽는다', () => {
    expect(readUserFilters(params('dept=1')).departmentId).toBe('1');
    expect(readUserFilters(params('dept=3001')).departmentId).toBe('3001');
  });
});

describe('readPage', () => {
  it('키가 없으면 첫 쪽이다', () => {
    expect(readPage(params(''))).toBe(1);
  });

  it('이상한 값은 첫 쪽으로 본다 — 주소는 손으로 고쳐지는 자리다', () => {
    for (const raw of ['abc', '-2', '0', '1.5', '']) {
      expect(readPage(params(`page=${raw}`))).toBe(1);
    }
  });

  it('1 이상의 정수면 그대로 읽는다', () => {
    expect(readPage(params('page=3'))).toBe(3);
  });
});

describe('readSelectedId', () => {
  it('식별자로 쓸 수 없는 값은 「고르지 않은 것」으로 본다', () => {
    for (const raw of ['abc', '-1', '1.5', '0', '']) {
      expect(readSelectedId(params(`usr=${raw}`), 'usr')).toBeNull();
    }
  });

  it('키가 없으면 고르지 않은 것이다', () => {
    expect(readSelectedId(params(''), 'usr')).toBeNull();
  });

  it('1 이상의 정수면 그 번호다', () => {
    expect(readSelectedId(params('usr=1001'), 'usr')).toBe(1001);
  });
});

describe('toUserSearchParams', () => {
  it('빈 조건·첫 쪽은 키 자체를 두지 않는다 — 같은 화면의 주소가 두 가지가 되지 않는다', () => {
    const next = toUserSearchParams('users', EMPTY, 1);

    expect([...next.keys()]).toEqual(['tab']);
  });

  it('꺼진 미사용 포함도 키를 두지 않는다', () => {
    const next = toUserSearchParams('users', { ...EMPTY, includeInactive: false }, 1);

    expect(next.has('inactive')).toBe(false);
  });

  it('걸린 조건과 둘째 쪽부터는 주소에 남는다', () => {
    const next = toUserSearchParams(
      'users',
      { q: 'SYN-LOGIN', departmentId: '3001', statusCode: 'EMPLOYED', includeInactive: true },
      2,
    );

    expect(next.get('tab')).toBe('users');
    expect(next.get('q')).toBe('SYN-LOGIN');
    expect(next.get('dept')).toBe('3001');
    expect(next.get('status')).toBe('EMPLOYED');
    expect(next.get('inactive')).toBe('1');
    expect(next.get('page')).toBe('2');
  });

  it('선택(usr·new)을 담지 않는다', () => {
    const next = toUserSearchParams('users', { ...EMPTY, q: 'SYN-LOGIN' }, 3);

    expect(next.has('usr')).toBe(false);
    expect(next.has('new')).toBe(false);
  });

  it('읽기와 쓰기가 서로의 역이다 — 주소를 왕복해도 조건이 달라지지 않는다', () => {
    const filters: UserFilters = {
      q: 'SYN-LOGIN',
      departmentId: '3001',
      statusCode: 'EMPLOYED',
      includeInactive: true,
    };

    expect(readUserFilters(toUserSearchParams('users', filters, 2))).toEqual(filters);
    expect(readPage(toUserSearchParams('users', filters, 2))).toBe(2);
  });
});

describe('toUserListQuery', () => {
  it('빈 조건·꺼진 확인칸·첫 쪽은 키 자체를 싣지 않는다', () => {
    expect(toUserListQuery(EMPTY, 1)).toEqual({ size: 100 });
  });

  it('걸린 조건만 싣는다', () => {
    expect(
      toUserListQuery(
        { q: 'SYN-LOGIN', departmentId: '3001', statusCode: 'EMPLOYED', includeInactive: true },
        2,
      ),
    ).toEqual({
      q: 'SYN-LOGIN',
      departmentId: 3001,
      statusCode: 'EMPLOYED',
      includeInactive: true,
      page: 2,
      size: 100,
    });
  });

  it('부서 번호를 숫자로 옮긴다 — 계약이 정수를 받는다', () => {
    expect(toUserListQuery({ ...EMPTY, departmentId: '3001' }, 1).departmentId).toBe(3001);
  });

  it('고른 상태 코드만 쿼리에 싣는다', () => {
    const query = toUserListQuery(
      { q: 'SYN-LOGIN', departmentId: '3001', statusCode: 'EMPLOYED', includeInactive: true },
      2,
    );

    expect(query.statusCode).toBe('EMPLOYED');
    expect(Object.keys(toUserListQuery(EMPTY, 1))).not.toContain('statusCode');
  });
});

describe('hasAnyUserFilter', () => {
  it('조건이 하나라도 걸리면 참이다', () => {
    expect(hasAnyUserFilter(EMPTY)).toBe(false);
    expect(hasAnyUserFilter({ ...EMPTY, q: 'SYN-LOGIN' })).toBe(true);
    expect(hasAnyUserFilter({ ...EMPTY, departmentId: '3001' })).toBe(true);
    expect(hasAnyUserFilter({ ...EMPTY, statusCode: 'EMPLOYED' })).toBe(true);
    expect(hasAnyUserFilter({ ...EMPTY, includeInactive: true })).toBe(true);
  });
});

describe('readRoleFilters', () => {
  it('키가 하나도 없으면 빈 조건이다', () => {
    expect(readRoleFilters(params(''))).toEqual(EMPTY_ROLE);
  });

  it('검색어와 미사용 포함을 읽는다', () => {
    expect(readRoleFilters(params('q=SYN-ROLE&inactive=1'))).toEqual({
      q: 'SYN-ROLE',
      includeInactive: true,
      status: '',
    });
  });

  it('미사용 포함은 「1」일 때만 켜진다 — 사용자 탭과 같은 규칙이다', () => {
    expect(readRoleFilters(params('inactive=true')).includeInactive).toBe(false);
    expect(readRoleFilters(params('inactive=1')).includeInactive).toBe(true);
  });

  it('주소에 부서가 남아 있어도 역할 조건으로 읽지 않는다', () => {
    expect(readRoleFilters(params('q=SYN-ROLE&dept=3001'))).toEqual({
      q: 'SYN-ROLE',
      includeInactive: false,
      status: '',
    });
  });
});

describe('toRoleSearchParams', () => {
  it('빈 조건·첫 쪽은 키 자체를 두지 않는다', () => {
    expect([...toRoleSearchParams('roles', EMPTY_ROLE, 1).keys()]).toEqual(['tab']);
  });

  it('걸린 조건과 둘째 쪽부터는 주소에 남는다', () => {
    const next = toRoleSearchParams(
      'roles',
      { q: 'SYN-ROLE', includeInactive: true, status: '' },
      2,
    );

    expect(next.get('tab')).toBe('roles');
    expect(next.get('q')).toBe('SYN-ROLE');
    expect(next.get('inactive')).toBe('1');
    expect(next.get('page')).toBe('2');
  });

  it('부서 키를 만들지 않는다', () => {
    expect(
      toRoleSearchParams('roles', { q: 'SYN-ROLE', includeInactive: true, status: '' }, 2).has(
        'dept',
      ),
    ).toBe(false);
  });

  it('선택(rol·new)을 담지 않는다', () => {
    const next = toRoleSearchParams('roles', { ...EMPTY_ROLE, q: 'SYN-ROLE' }, 3);

    expect(next.has('rol')).toBe(false);
    expect(next.has('new')).toBe(false);
    expect(next.has('usr')).toBe(false);
  });

  it('읽기와 쓰기가 서로의 역이다', () => {
    const filters: RoleFilters = { q: 'SYN-ROLE', includeInactive: true, status: '' };

    expect(readRoleFilters(toRoleSearchParams('roles', filters, 2))).toEqual(filters);
    expect(readPage(toRoleSearchParams('roles', filters, 2))).toBe(2);
  });
});

describe('toRoleListQuery', () => {
  it('빈 조건·꺼진 확인칸·첫 쪽은 키 자체를 싣지 않는다', () => {
    expect(toRoleListQuery(EMPTY_ROLE, 1)).toEqual({ size: 100 });
  });

  it('걸린 조건만 싣는다', () => {
    expect(toRoleListQuery({ q: 'SYN-ROLE', includeInactive: true, status: '' }, 2)).toEqual({
      q: 'SYN-ROLE',
      includeInactive: true,
      page: 2,
      size: 100,
    });
  });

  it('부서를 어떤 경우에도 싣지 않는다', () => {
    expect(
      Object.keys(toRoleListQuery({ q: 'SYN-ROLE', includeInactive: true, status: '' }, 2)),
    ).not.toContain('departmentId');
  });

  it('상태 코드를 어떤 경우에도 싣지 않는다', () => {
    expect(
      Object.keys(toRoleListQuery({ q: 'SYN-ROLE', includeInactive: true, status: '' }, 2)),
    ).not.toContain('statusCode');
  });
});

describe('hasAnyRoleFilter', () => {
  it('조건이 하나라도 걸리면 참이다', () => {
    expect(hasAnyRoleFilter(EMPTY_ROLE)).toBe(false);
    expect(hasAnyRoleFilter({ ...EMPTY_ROLE, q: 'SYN-ROLE' })).toBe(true);
    expect(hasAnyRoleFilter({ ...EMPTY_ROLE, includeInactive: true })).toBe(true);
  });
});

describe('applySelection', () => {
  const applied = (
    search: string,
    selection: Parameters<typeof applySelection>[1],
  ): URLSearchParams => {
    const next = params(search);
    applySelection(next, selection);
    return next;
  };

  it('사용자를 고르면 등록 자리와 역할 선택이 함께 빠진다', () => {
    const next = applied('new=user&rol=5001', { kind: 'user', appUserId: 1001 });

    expect(next.get('usr')).toBe('1001');
    expect(next.has('new')).toBe(false);
    expect(next.has('rol')).toBe(false);
  });

  it('사용자 등록을 열 때 남길 사용자가 없으면 고른 사용자와 역할 선택이 함께 빠진다', () => {
    const next = applied('usr=1001&rol=5001', { kind: 'createUser', appUserId: null });

    expect(next.get('new')).toBe('user');
    expect(next.has('usr')).toBe(false);
    expect(next.has('rol')).toBe(false);
  });

  it('사용자 등록 팝업을 열어도 뒤의 고른 사용자는 남는다(omf-all-around#358)', () => {
    const next = applied('usr=1001&rol=5001', { kind: 'createUser', appUserId: 1001 });

    expect(next.get('new')).toBe('user');
    expect(next.get('usr')).toBe('1001');
    expect(next.has('rol')).toBe(false);
  });

  it('역할을 고르면 등록 자리와 사용자 선택이 함께 빠진다', () => {
    const next = applied('new=role&usr=1001', { kind: 'role', roleId: 5001 });

    expect(next.get('rol')).toBe('5001');
    expect(next.has('new')).toBe(false);
    expect(next.has('usr')).toBe(false);
  });

  it('선택을 놓으면 네 자리가 모두 빠진다', () => {
    const next = applied('usr=1001&rol=5001&new=user', { kind: 'none' });

    for (const key of ['usr', 'rol', 'new']) {
      expect(next.has(key)).toBe(false);
    }
  });

  it('조회 조건과 쪽은 그대로 둔다', () => {
    const next = applied('tab=users&q=syn&dept=3001&inactive=1&page=3', {
      kind: 'user',
      appUserId: 1001,
    });

    expect(next.get('tab')).toBe('users');
    expect(next.get('q')).toBe('syn');
    expect(next.get('dept')).toBe('3001');
    expect(next.get('inactive')).toBe('1');
    expect(next.get('page')).toBe('3');
  });
});

describe('isCreating', () => {
  it('등록 자리의 값이 그 자원일 때만 참이다', () => {
    expect(isCreating(params('new=user'), 'user')).toBe(true);
    expect(isCreating(params('new=user'), 'role')).toBe(false);
    expect(isCreating(params('new=role'), 'role')).toBe(true);
    expect(isCreating(params('new=role'), 'user')).toBe(false);
  });

  it('키가 없거나 모르는 값이면 거짓이다 — 주소는 손으로 고쳐지는 자리다', () => {
    expect(isCreating(params(''), 'user')).toBe(false);
    expect(isCreating(params('new=xyz'), 'user')).toBe(false);
    expect(isCreating(params('new=USER'), 'user')).toBe(false);
  });
});

describe('역할 사용 상태 조건', () => {
  it('주소의 status 를 읽고 모르는 값은 버린다', () => {
    expect(readRoleFilters(new URLSearchParams('status=inactive')).status).toBe('inactive');
    expect(readRoleFilters(new URLSearchParams('status=ACTIVE')).status).toBe('');
  });

  it('사용은 isActive=true, 미사용은 isActive=false, 없으면 싣지 않는다', () => {
    const base: RoleFilters = { q: '', includeInactive: false, status: '' };
    expect(toRoleListQuery({ ...base, status: 'active' }, 1)).toEqual({
      isActive: true,
      size: 100,
    });
    expect(toRoleListQuery({ ...base, status: 'inactive' }, 1)).toEqual({
      isActive: false,
      size: 100,
    });
    expect(toRoleListQuery(base, 1)).toEqual({ size: 100 });
  });

  it('주소에 status 를 남기고 걸린 조건으로 센다', () => {
    const filters: RoleFilters = { q: '', includeInactive: false, status: 'inactive' };
    expect(toRoleSearchParams('roles', filters, 1).get('status')).toBe('inactive');
    expect(hasAnyRoleFilter(filters)).toBe(true);
  });
});

describe('nextRoleCode', () => {
  it('ROLE_ 일련번호 중 가장 큰 번호 다음을 세 자리로 낸다', () => {
    expect(nextRoleCode(['ROLE_EXEC_MGR', 'ROLE_001', 'ROLE_009'])).toBe('ROLE_010');
  });

  it('일련번호가 하나도 없으면 ROLE_001', () => {
    expect(nextRoleCode(['ROLE_EXEC_MGR', 'ROLE_WORKER'])).toBe('ROLE_001');
    expect(nextRoleCode([])).toBe('ROLE_001');
  });
});
