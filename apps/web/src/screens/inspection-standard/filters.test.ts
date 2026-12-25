import { describe, expect, it } from 'vitest';

import {
  hasAnyFilter,
  clearFilter,
  readFilters,
  readPage,
  toFilterChips,
  toListQuery,
  toSearchParams,
} from './filters';

const params = (search: string): URLSearchParams => new URLSearchParams(search);

describe('readFilters', () => {
  it('없는 조건은 빈 값으로 읽는다', () => {
    expect(readFilters(params(''))).toEqual({
      hasXrf: false,
      q: '',
      inspectionTypeCode: '',
      itemId: '',
      includeInactive: false,
      inactiveOnly: false,
      versionStatus: '',
    });
  });

  it('주소의 조건을 그대로 읽는다', () => {
    expect(readFilters(params('q=SYN&type=IQC&inactive=1'))).toEqual({
      hasXrf: false,
      q: 'SYN',
      inspectionTypeCode: 'IQC',
      itemId: '',
      includeInactive: true,
      inactiveOnly: false,
      versionStatus: '',
    });
  });

  it('inactive가 1이 아니면 꺼진 것으로 읽는다', () => {
    expect(readFilters(params('inactive=0')).includeInactive).toBe(false);
    expect(readFilters(params('inactive=true')).includeInactive).toBe(false);
  });

  it('item은 숫자일 때만 품목 조건으로 읽는다', () => {
    expect(readFilters(params('item=42')).itemId).toBe('42');
    expect(readFilters(params('item=abc')).itemId).toBe('');
  });
});

describe('readPage', () => {
  it('없으면 첫 쪽이다', () => {
    expect(readPage(params(''))).toBe(1);
  });

  it('정수면 그 쪽이다', () => {
    expect(readPage(params('page=3'))).toBe(3);
  });

  it('0·음수·정수가 아닌 값은 첫 쪽으로 본다', () => {
    expect(readPage(params('page=0'))).toBe(1);
    expect(readPage(params('page=-2'))).toBe(1);
    expect(readPage(params('page=2.5'))).toBe(1);
    expect(readPage(params('page=abc'))).toBe(1);
  });
});

describe('toSearchParams', () => {
  it('빈 조건은 키 자체를 두지 않는다', () => {
    expect(
      toSearchParams(
        {
          q: '',
          inspectionTypeCode: '',
          itemId: '',
          includeInactive: false,
          inactiveOnly: false,
          versionStatus: '',
        },
        1,
      ).toString(),
    ).toBe('');
  });

  it('채운 조건만 싣는다', () => {
    const search = toSearchParams(
      {
        q: 'SYN',
        inspectionTypeCode: 'PQC',
        itemId: '',
        includeInactive: true,
        inactiveOnly: false,
        versionStatus: '',
      },
      2,
    );

    expect(search.get('q')).toBe('SYN');
    expect(search.get('type')).toBe('PQC');
    expect(search.get('inactive')).toBe('1');
    expect(search.get('page')).toBe('2');
  });

  it('첫 쪽이면 page를 적지 않고 미사용 포함이 꺼지면 inactive를 적지 않는다', () => {
    const search = toSearchParams(
      {
        q: 'SYN',
        inspectionTypeCode: '',
        itemId: '',
        includeInactive: false,
        inactiveOnly: false,
        versionStatus: '',
      },
      1,
    );

    expect(search.has('page')).toBe(false);
    expect(search.has('inactive')).toBe(false);
  });

  it('선택(plan·ver)을 담지 않는다 — 조건이 바뀌면 선택이 사라져야 한다', () => {
    const search = toSearchParams(
      {
        q: 'SYN',
        inspectionTypeCode: '',
        itemId: '',
        includeInactive: false,
        inactiveOnly: false,
        versionStatus: '',
      },
      3,
    );

    expect(search.has('plan')).toBe(false);
    expect(search.has('ver')).toBe(false);
  });
});

describe('toListQuery', () => {
  it('품목 조건은 itemId 숫자로 싣는다', () => {
    expect(
      toListQuery(
        {
          q: '',
          inspectionTypeCode: '',
          itemId: '42',
          includeInactive: false,
          inactiveOnly: false,
          versionStatus: '',
        },
        1,
      ),
    ).toEqual({ itemId: 42, size: 100 });
  });

  it('빈 조건은 쿼리에 싣지 않는다', () => {
    expect(
      toListQuery(
        {
          q: '',
          inspectionTypeCode: '',
          itemId: '',
          includeInactive: false,
          inactiveOnly: false,
          versionStatus: '',
        },
        1,
      ),
    ).toEqual({ size: 100 });
  });

  it('미사용 포함이 꺼져 있으면 includeInactive를 싣지 않는다', () => {
    const query = toListQuery(
      {
        q: 'SYN',
        inspectionTypeCode: '',
        itemId: '',
        includeInactive: false,
        inactiveOnly: false,
        versionStatus: '',
      },
      1,
    );

    expect(query).toEqual({ q: 'SYN', size: 100 });
    expect('includeInactive' in query).toBe(false);
  });

  it('미사용 포함이 켜지면 true를 싣는다', () => {
    expect(
      toListQuery(
        {
          q: '',
          inspectionTypeCode: '',
          itemId: '',
          includeInactive: true,
          inactiveOnly: false,
          versionStatus: '',
        },
        1,
      ).includeInactive,
    ).toBe(true);
  });

  it('첫 쪽이면 page를 싣지 않고 둘째 쪽부터 싣는다', () => {
    expect(
      'page' in
        toListQuery(
          {
            q: '',
            inspectionTypeCode: '',
            itemId: '',
            includeInactive: false,
            inactiveOnly: false,
            versionStatus: '',
          },
          1,
        ),
    ).toBe(false);
    expect(
      toListQuery(
        {
          q: '',
          inspectionTypeCode: '',
          itemId: '',
          includeInactive: false,
          inactiveOnly: false,
          versionStatus: '',
        },
        4,
      ).page,
    ).toBe(4);
  });

  it('검사 유형은 계약 이름으로 옮긴다', () => {
    expect(
      toListQuery(
        {
          q: '',
          inspectionTypeCode: 'OQC',
          itemId: '',
          includeInactive: false,
          inactiveOnly: false,
          versionStatus: '',
        },
        1,
      ).inspectionTypeCode,
    ).toBe('OQC');
  });
});

describe('toFilterChips', () => {
  it('적용된 조건만 칩으로 낸다', () => {
    expect(
      toFilterChips({
        q: '',
        inspectionTypeCode: '',
        itemId: '',
        includeInactive: false,
        inactiveOnly: false,
        versionStatus: '',
      }),
    ).toEqual([]);
  });

  it('검색어·유형이 각각 칩이 되고 사용 여부는 칩이 되지 않는다', () => {
    const chips = toFilterChips({
      q: 'SYN',
      inspectionTypeCode: 'IQC',
      itemId: '',
      includeInactive: true,
      inactiveOnly: false,
      versionStatus: '',
    });

    expect(chips.map((chip) => chip.key)).toEqual(['q', 'inspectionTypeCode']);
    expect(chips[0]?.label).toBe('검색어: SYN');
    expect(chips[1]?.label).toBe('검사 유형: IQC');
  });

  it('제거 라벨이 조건마다 다르다', () => {
    const chips = toFilterChips({
      q: 'SYN',
      inspectionTypeCode: 'IQC',
      itemId: '',
      includeInactive: false,
      inactiveOnly: false,
      versionStatus: 'draft',
    });
    const labels = chips.map((chip) => chip.removeLabel);

    expect(new Set(labels).size).toBe(3);
  });
});

describe('hasAnyFilter', () => {
  it('아무 조건도 없으면 거짓이다', () => {
    expect(
      hasAnyFilter({
        q: '',
        inspectionTypeCode: '',
        itemId: '',
        includeInactive: false,
        inactiveOnly: false,
        versionStatus: '',
      }),
    ).toBe(false);
  });

  it('미사용 포함만 켜져 있어도 참이다', () => {
    expect(
      hasAnyFilter({
        q: '',
        inspectionTypeCode: '',
        itemId: '',
        includeInactive: true,
        inactiveOnly: false,
        versionStatus: '',
      }),
    ).toBe(true);
  });
});

it('XRF 조건은 주소·조회에 유지되고 조건 해제 시 boolean false 로 돌아간다', () => {
  const selected = readFilters(params('xrf=1'));
  expect(selected.hasXrf).toBe(true);
  expect(toSearchParams(selected, 1).get('xrf')).toBe('1');
  expect(toListQuery(selected, 1)).toMatchObject({ hasXrf: true });
  expect(hasAnyFilter(selected)).toBe(true);
  expect(toFilterChips(selected).some((chip) => chip.key === 'hasXrf')).toBe(true);
  const cleared = clearFilter(selected, 'hasXrf');
  expect(cleared.hasXrf).toBe(false);
  expect(toListQuery(cleared, 1)).not.toHaveProperty('hasXrf');
});
