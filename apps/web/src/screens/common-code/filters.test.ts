import { describe, expect, it } from 'vitest';

import {
  PARTNER_SELECT_KEY,
  hasAnyFilter,
  hasAnyPartnerFilter,
  hasAnyScopedFilter,
  readCodeGroupFilters,
  readPage,
  readPartnerFilters,
  readScopedFilters,
  readSelectedId,
  toCodeGroupListQuery,
  toDepartmentListQuery,
  toPartnerListQuery,
  toPartnerSearchParams,
  toScopedSearchParams,
  toSearchParams,
  toWorkerListQuery,
} from './filters';

const params = (search: string): URLSearchParams => new URLSearchParams(search);

describe('readCodeGroupFilters', () => {
  it('주소에서 조건을 읽는다', () => {
    expect(readCodeGroupFilters(params('?q=SYN&inactive=1'))).toEqual({
      q: 'SYN',
      includeInactive: true,
    });
  });

  it('조건이 없으면 빈 조건이다', () => {
    expect(readCodeGroupFilters(params(''))).toEqual({ q: '', includeInactive: false });
  });

  it('미사용 포함은 1일 때만 켜진 것으로 본다', () => {
    expect(readCodeGroupFilters(params('?inactive=true')).includeInactive).toBe(false);
    expect(readCodeGroupFilters(params('?inactive=0')).includeInactive).toBe(false);
    expect(readCodeGroupFilters(params('?inactive=')).includeInactive).toBe(false);
  });
});

describe('readPage', () => {
  it('주소의 쪽 번호를 읽는다', () => {
    expect(readPage(params('?page=3'))).toBe(3);
  });

  it('없으면 첫 쪽이다', () => {
    expect(readPage(params(''))).toBe(1);
  });

  it('이상한 값이면 첫 쪽으로 본다 — 주소는 손으로 고쳐지는 자리다', () => {
    expect(readPage(params('?page=0'))).toBe(1);
    expect(readPage(params('?page=-2'))).toBe(1);
    expect(readPage(params('?page=1.5'))).toBe(1);
    expect(readPage(params('?page=abc'))).toBe(1);
  });
});

describe('readSelectedId', () => {
  it('주소의 선택 번호를 읽는다', () => {
    expect(readSelectedId(params('?grp=1001'), 'grp')).toBe(1001);
    expect(readSelectedId(params('?dep=1001&wkr=2002'), 'wkr')).toBe(2002);
  });

  it('없으면 고르지 않은 것이다', () => {
    expect(readSelectedId(params(''), 'grp')).toBeNull();
    expect(readSelectedId(params('?grp='), 'grp')).toBeNull();
  });

  it('양의 정수가 아니면 고르지 않은 것으로 본다', () => {
    expect(readSelectedId(params('?grp=0'), 'grp')).toBeNull();
    expect(readSelectedId(params('?grp=-3'), 'grp')).toBeNull();
    expect(readSelectedId(params('?grp=1.5'), 'grp')).toBeNull();
    expect(readSelectedId(params('?grp=abc'), 'grp')).toBeNull();
    expect(readSelectedId(params('?grp=12abc'), 'grp')).toBeNull();
  });
});

describe('readScopedFilters', () => {
  it('조직 탭은 사업부를, 작업자 탭은 부서를 선택 축으로 읽는다', () => {
    expect(readScopedFilters(params('?q=SYN&bu=1001&inactive=1'), 'bu')).toEqual({
      q: 'SYN',
      scopeId: '1001',
      includeInactive: true,
    });
    expect(readScopedFilters(params('?q=SYN&dept=2002'), 'dept')).toEqual({
      q: 'SYN',
      scopeId: '2002',
      includeInactive: false,
    });
  });

  it('조건이 없으면 빈 조건이다', () => {
    expect(readScopedFilters(params(''), 'bu')).toEqual({
      q: '',
      scopeId: '',
      includeInactive: false,
    });
  });

  it('자기 탭의 선택 축만 읽는다', () => {
    expect(readScopedFilters(params('?dept=2002'), 'bu').scopeId).toBe('');
  });

  it('양의 정수가 아닌 선택 축은 「전체」로 본다', () => {
    expect(readScopedFilters(params('?bu=0'), 'bu').scopeId).toBe('');
    expect(readScopedFilters(params('?bu=-3'), 'bu').scopeId).toBe('');
    expect(readScopedFilters(params('?bu=1.5'), 'bu').scopeId).toBe('');
    expect(readScopedFilters(params('?bu=abc'), 'bu').scopeId).toBe('');
    expect(readScopedFilters(params('?bu=12abc'), 'bu').scopeId).toBe('');
  });

  it('걸러 낸 선택 축은 계약 쿼리에도 실리지 않는다', () => {
    const filters = readScopedFilters(params('?bu=abc'), 'bu');

    expect('businessUnitId' in toDepartmentListQuery(filters, 1)).toBe(false);
  });

  it('작업자 탭의 선택 축도 같은 규칙을 쓴다', () => {
    expect(readScopedFilters(params('?dept=abc'), 'dept').scopeId).toBe('');
    expect(readScopedFilters(params('?dept=3001'), 'dept').scopeId).toBe('3001');
  });
});

describe('toScopedSearchParams', () => {
  it('빈 조건과 첫 쪽은 키 자체를 두지 않는다', () => {
    const next = toScopedSearchParams(
      'org',
      'bu',
      { q: '', scopeId: '', includeInactive: false },
      1,
    );

    expect([...next.keys()]).toEqual(['tab']);
    expect(next.get('tab')).toBe('org');
  });

  it('걸린 조건과 두 번째 이후 쪽만 싣는다', () => {
    const next = toScopedSearchParams(
      'worker',
      'dept',
      { q: 'SYN', scopeId: '2002', includeInactive: true },
      4,
    );

    expect(next.get('q')).toBe('SYN');
    expect(next.get('dept')).toBe('2002');
    expect(next.get('inactive')).toBe('1');
    expect(next.get('page')).toBe('4');
  });

  it('선택 파라미터를 담지 않는다', () => {
    const next = toScopedSearchParams(
      'org',
      'bu',
      { q: 'SYN', scopeId: '1001', includeInactive: true },
      2,
    );

    for (const key of ['dep', 'wkr', 'grp', 'val', 'new']) {
      expect(next.has(key)).toBe(false);
    }
  });
});

describe('toDepartmentListQuery', () => {
  it('빈 값·꺼진 확인칸·첫 쪽을 싣지 않는다', () => {
    expect(toDepartmentListQuery({ q: '', scopeId: '', includeInactive: false }, 1)).toEqual({
      size: 100,
    });
  });

  it('걸린 조건만 계약 이름으로 싣는다', () => {
    expect(toDepartmentListQuery({ q: 'SYN', scopeId: '1001', includeInactive: true }, 2)).toEqual({
      q: 'SYN',
      businessUnitId: 1001,
      includeInactive: true,
      page: 2,
      size: 100,
    });
  });
});

describe('toWorkerListQuery', () => {
  it('걸린 조건만 계약 이름으로 싣는다', () => {
    expect(toWorkerListQuery({ q: 'SYN', scopeId: '2002', includeInactive: true }, 3)).toEqual({
      q: 'SYN',
      departmentId: 2002,
      includeInactive: true,
      page: 3,
      size: 100,
    });
  });

  it('공장·사업부를 싣지 않는다', () => {
    const query = toWorkerListQuery({ q: 'SYN', scopeId: '2002', includeInactive: false }, 1);

    expect('plantId' in query).toBe(false);
    expect('businessUnitId' in query).toBe(false);
  });
});

describe('hasAnyScopedFilter', () => {
  it('조건이 하나라도 있으면 참이다', () => {
    expect(hasAnyScopedFilter({ q: '', scopeId: '1001', includeInactive: false })).toBe(true);
    expect(hasAnyScopedFilter({ q: '', scopeId: '', includeInactive: false })).toBe(false);
  });
});

describe('toSearchParams', () => {
  it('빈 조건과 첫 쪽은 키 자체를 두지 않는다', () => {
    const next = toSearchParams('code', { q: '', includeInactive: false }, 1);

    expect(next.get('tab')).toBe('code');
    expect([...next.keys()]).toEqual(['tab']);
  });

  it('걸린 조건과 두 번째 이후 쪽만 싣는다', () => {
    const next = toSearchParams('code', { q: 'SYN', includeInactive: true }, 3);

    expect(next.get('q')).toBe('SYN');
    expect(next.get('inactive')).toBe('1');
    expect(next.get('page')).toBe('3');
  });

  it('선택 파라미터를 담지 않는다', () => {
    const next = toSearchParams('code', { q: 'SYN', includeInactive: true }, 2);

    for (const key of ['grp', 'val', 'vpage', 'vinactive', 'new']) {
      expect(next.has(key)).toBe(false);
    }
  });
});

describe('toCodeGroupListQuery', () => {
  it('빈 값·꺼진 확인칸·첫 쪽을 싣지 않는다', () => {
    expect(toCodeGroupListQuery({ q: '', includeInactive: false }, 1)).toEqual({ size: 100 });
  });

  it('걸린 조건만 싣는다', () => {
    expect(toCodeGroupListQuery({ q: 'SYN', includeInactive: true }, 2)).toEqual({
      q: 'SYN',
      includeInactive: true,
      page: 2,
      size: 100,
    });
  });

  it('미사용 포함이 꺼져 있으면 키 자체가 없다', () => {
    expect('includeInactive' in toCodeGroupListQuery({ q: 'SYN', includeInactive: false }, 1)).toBe(
      false,
    );
  });
});

describe('hasAnyFilter', () => {
  it('조건이 하나라도 있으면 참이다', () => {
    expect(hasAnyFilter({ q: 'SYN', includeInactive: false })).toBe(true);
    expect(hasAnyFilter({ q: '', includeInactive: true })).toBe(true);
    expect(hasAnyFilter({ q: '', includeInactive: false })).toBe(false);
  });
});

describe('readPartnerFilters', () => {
  it('주소에서 조건을 읽는다', () => {
    expect(readPartnerFilters(params('?tab=partner&q=SAMPLE&inactive=1'))).toEqual({
      q: 'SAMPLE',
      includeInactive: true,
    });
  });

  it('조건이 없으면 빈 조건이다', () => {
    expect(readPartnerFilters(params('?tab=partner'))).toEqual({ q: '', includeInactive: false });
  });

  it('미사용 포함은 1일 때만 켜진 것으로 본다', () => {
    expect(readPartnerFilters(params('?inactive=true')).includeInactive).toBe(false);
    expect(readPartnerFilters(params('?inactive=0')).includeInactive).toBe(false);
  });

  it('고른 거래처를 조건에 담지 않는다', () => {
    expect('ptn' in readPartnerFilters(params('?ptn=9001'))).toBe(false);
  });
});

describe('PARTNER_SELECT_KEY', () => {
  it('고른 거래처의 주소 키는 ptn이다', () => {
    expect(PARTNER_SELECT_KEY).toBe('ptn');
  });

  it('선택 번호를 다른 자리와 같은 규칙으로 읽는다', () => {
    expect(readSelectedId(params('?ptn=9001'), PARTNER_SELECT_KEY)).toBe(9001);
    expect(readSelectedId(params('?ptn=0'), PARTNER_SELECT_KEY)).toBeNull();
    expect(readSelectedId(params('?ptn=abc'), PARTNER_SELECT_KEY)).toBeNull();
  });
});

describe('toPartnerSearchParams', () => {
  it('빈 조건과 첫 쪽은 키 자체를 두지 않는다', () => {
    const next = toPartnerSearchParams('partner', { q: '', includeInactive: false }, 1);

    expect(next.get('tab')).toBe('partner');
    expect([...next.keys()]).toEqual(['tab']);
  });

  it('걸린 조건과 두 번째 이후 쪽만 싣는다', () => {
    const next = toPartnerSearchParams('partner', { q: 'SAMPLE', includeInactive: true }, 3);

    expect(next.get('q')).toBe('SAMPLE');
    expect(next.get('inactive')).toBe('1');
    expect(next.get('page')).toBe('3');
  });

  it('선택 파라미터를 담지 않는다', () => {
    const next = toPartnerSearchParams('partner', { q: 'SAMPLE', includeInactive: true }, 2);

    for (const key of ['ptn', 'grp', 'val', 'dep', 'wkr', 'new']) {
      expect(next.has(key)).toBe(false);
    }
  });
});

describe('toPartnerListQuery', () => {
  it('빈 값·꺼진 확인칸·첫 쪽을 싣지 않는다', () => {
    expect(toPartnerListQuery({ q: '', includeInactive: false }, 1)).toEqual({ size: 100 });
  });

  it('걸린 조건만 싣는다', () => {
    expect(toPartnerListQuery({ q: 'SAMPLE', includeInactive: true }, 2)).toEqual({
      q: 'SAMPLE',
      includeInactive: true,
      page: 2,
      size: 100,
    });
  });

  it('미사용 포함이 꺼져 있으면 키 자체가 없다', () => {
    expect(
      'includeInactive' in toPartnerListQuery({ q: 'SAMPLE', includeInactive: false }, 1),
    ).toBe(false);
  });

  it('역할 코드를 싣지 않는다', () => {
    const query = toPartnerListQuery({ q: 'SAMPLE', includeInactive: true }, 2);

    expect('roleTypeCode' in query).toBe(false);
    expect(Object.keys(query)).toEqual(['q', 'includeInactive', 'page', 'size']);
  });
});

describe('hasAnyPartnerFilter', () => {
  it('조건이 하나라도 있으면 참이다', () => {
    expect(hasAnyPartnerFilter({ q: 'SAMPLE', includeInactive: false })).toBe(true);
    expect(hasAnyPartnerFilter({ q: '', includeInactive: true })).toBe(true);
    expect(hasAnyPartnerFilter({ q: '', includeInactive: false })).toBe(false);
  });
});
