import { describe, expect, it } from 'vitest';

import {
  ORPHAN_GROUP_KEY,
  groupKeyOf,
  hasDeepHierarchy,
  indexById,
  orderForGrouping,
  parentOptionsFor,
} from './department-hierarchy';
import type { DepartmentRow, LookupEntry } from './types';

const row = (
  departmentId: number,
  departmentCode: string,
  parentDepartmentId: number | null = null,
): DepartmentRow => ({
  departmentId,
  departmentCode,
  departmentName: `합성 부서 ${departmentCode.slice(-1)}`,
  parentDepartmentId,
  businessUnitId: null,
  isActive: true,
});

const ROOT_A = row(1001, 'SYN-DEPT-01');
const CHILD_A1 = row(1002, 'SYN-DEPT-02', 1001);
const CHILD_A2 = row(1003, 'SYN-DEPT-03', 1001);
const ROOT_B = row(1004, 'SYN-DEPT-04');
const ORPHAN = row(1005, 'SYN-DEPT-05', 9999);
const GRANDCHILD = row(1006, 'SYN-DEPT-06', 1002);

describe('groupKeyOf', () => {
  it('뿌리 부서는 자기 번호가 그룹 키다', () => {
    const byId = indexById([ROOT_A, CHILD_A1]);

    expect(groupKeyOf(ROOT_A, byId)).toBe('1001');
  });

  it('하위 부서는 상위 번호가 그룹 키다', () => {
    const byId = indexById([ROOT_A, CHILD_A1]);

    expect(groupKeyOf(CHILD_A1, byId)).toBe('1001');
  });

  it('상위를 목록에서 찾을 수 없으면 고아 그룹이다', () => {
    expect(groupKeyOf(ORPHAN, indexById([ORPHAN]))).toBe(ORPHAN_GROUP_KEY);
  });

  it('고아 그룹 키가 빈 문자열이 아니다', () => {
    expect(ORPHAN_GROUP_KEY).not.toBe('');
  });

  it('3단 이상 행도 자기 상위의 그룹에 그대로 남는다', () => {
    const byId = indexById([ROOT_A, CHILD_A1, GRANDCHILD]);

    expect(groupKeyOf(GRANDCHILD, byId)).toBe('1002');
  });
});

describe('orderForGrouping', () => {
  it('그룹은 대표 부서코드 오름차순이고 그룹 안은 대표가 첫 행이다', () => {
    const rows = [CHILD_A2, ROOT_B, CHILD_A1, ROOT_A];
    const byId = indexById(rows);

    expect(orderForGrouping(rows, byId).map((item) => item.departmentCode)).toEqual([
      'SYN-DEPT-01',
      'SYN-DEPT-02',
      'SYN-DEPT-03',
      'SYN-DEPT-04',
    ]);
  });

  it('고아 그룹이 맨 뒤에 온다', () => {
    const rows = [ORPHAN, ROOT_A, CHILD_A1];
    const byId = indexById(rows);

    expect(orderForGrouping(rows, byId).map((item) => item.departmentId)).toEqual([
      1001, 1002, 1005,
    ]);
  });

  it('행이 없으면 빈 배열이다', () => {
    expect(orderForGrouping([], indexById([]))).toEqual([]);
  });
});

describe('hasDeepHierarchy', () => {
  it('상위가 뿌리가 아닌 행이 있으면 참이다', () => {
    const rows = [ROOT_A, CHILD_A1, GRANDCHILD];

    expect(hasDeepHierarchy(rows, indexById(rows))).toBe(true);
  });

  it('2단까지면 거짓이다', () => {
    const rows = [ROOT_A, CHILD_A1, CHILD_A2, ROOT_B];

    expect(hasDeepHierarchy(rows, indexById(rows))).toBe(false);
  });

  it('고아 행만으로는 참이 되지 않는다', () => {
    const rows = [ORPHAN];

    expect(hasDeepHierarchy(rows, indexById(rows))).toBe(false);
  });
});

describe('parentOptionsFor', () => {
  const entry = (departmentId: number, code: string, isActive = true): LookupEntry => ({
    value: String(departmentId),
    label: `${code} · 합성 부서 ${code.slice(-1)}`,
    isActive,
  });

  const ENTRIES = [
    entry(1001, 'SYN-DEPT-01'),
    entry(1002, 'SYN-DEPT-02'),
    entry(1004, 'SYN-DEPT-04'),
  ];

  it('자기 자신은 상위 선택지에서 빠진다', () => {
    expect(parentOptionsFor(ENTRIES, 1001).map((item) => item.value)).toEqual(['1002', '1004']);
  });

  it('자기 자신 말고는 하나도 빼지 않는다 — 후손도 남는다', () => {
    const withDescendant = [...ENTRIES, entry(1006, 'SYN-DEPT-06')];

    expect(parentOptionsFor(withDescendant, 1001).map((item) => item.value)).toEqual([
      '1002',
      '1004',
      '1006',
    ]);
  });

  it('등록 중이면 뺄 자기 자신이 없다', () => {
    expect(parentOptionsFor(ENTRIES, null)).toHaveLength(3);
  });

  it('선택지 문구 오름차순이다 — 결과적으로 부서코드 순이다', () => {
    const shuffled = [
      entry(1004, 'SYN-DEPT-04'),
      entry(1001, 'SYN-DEPT-01'),
      entry(1002, 'SYN-DEPT-02'),
    ];

    expect(parentOptionsFor(shuffled, null).map((item) => item.value)).toEqual([
      '1001',
      '1002',
      '1004',
    ]);
  });

  it('미사용 부서도 남는다', () => {
    const withInactive = [entry(1001, 'SYN-DEPT-01'), entry(1009, 'SYN-DEPT-09', false)];

    expect(parentOptionsFor(withInactive, 1001).map((item) => item.value)).toEqual(['1009']);
  });

  it('목록에 자기 하나뿐이면 고를 수 있는 상위가 없다', () => {
    expect(parentOptionsFor([entry(1001, 'SYN-DEPT-01')], 1001)).toEqual([]);
  });
});
