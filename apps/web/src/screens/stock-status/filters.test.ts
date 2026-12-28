import { describe, expect, it } from 'vitest';

import {
  EMPTY_FILTERS,
  readFilters,
  readHistoryPage,
  readHistoryPeriod,
  readPage,
  readSelectedLotId,
  readSelectedTransaction,
  resolveFilters,
  SELECTION_KEYS,
  toBalanceFilterQuery,
  toFilterChips,
  toSearchedFilters,
  toSearchParams,
  toTransactionParam,
  type BalanceFilters,
  type FilterChipNames,
} from './filters';
import { DEFAULT_VIEW } from './view-axis';

const params = (search: string): URLSearchParams => new URLSearchParams(search);

const NAMES: FilterChipNames = {
  warehouse: '합성 창고 가',
  item: '합성 품목 가',
  lot: '합성 LOT 가',
  location: '합성 위치 가',
};

const filters = (overrides: Partial<BalanceFilters> = {}): BalanceFilters => ({
  ...EMPTY_FILTERS,
  ...overrides,
});

describe('readFilters — 주소가 조건의 정본이다', () => {
  it('여덟 조건을 주소에서 읽는다', () => {
    const read = readFilters(
      params(
        'wh=9101&item=9301&lot=9401&loc=9201&qs=SAMPLE_Q_A&is=SAMPLE_I_A&own=SAMPLE_O_A&zero=true&pending=true',
      ),
    );

    expect(read).toEqual({
      warehouse: '9101',
      item: '9301',
      lot: '9401',
      location: '9201',
      qualityStatus: 'SAMPLE_Q_A',
      inventoryStatus: 'SAMPLE_I_A',
      ownership: 'SAMPLE_O_A',
      includeZero: true,
      pendingOnly: true,
      lotNo: '',
      inboundLotNo: '',
      plantWide: false,
      finishedItem: '',
      productionQty: '',
      keyword: '',
      stockStatus: '',
      itemType: '',
    });
  });

  it('완제품 조건을 주소에 적고 그대로 되읽는다', () => {
    const picked = filters({
      plantWide: true,
      finishedItem: '9301',
      productionQty: '500',
      keyword: 'CASE',
      stockStatus: 'SHORT',
    });

    expect(readFilters(toSearchParams(DEFAULT_VIEW, picked, null, 1))).toEqual(picked);
  });

  it('완제품을 고르면 생산 수량이 비어도 한 대로 조회한다', () => {
    expect(toSearchedFilters(filters({ finishedItem: '9301' })).productionQty).toBe('1');
    expect(toSearchedFilters(filters({ productionQty: '500' })).productionQty).toBe('');
  });

  it('완제품을 풀면 생산 수량과 부족 상태도 풀린다', () => {
    const resolved = resolveFilters(filters({ productionQty: '500', stockStatus: 'SHORT' }));

    expect(resolved.productionQty).toBe('');
    expect(resolved.stockStatus).toBe('');
    expect(resolveFilters(filters({ stockStatus: 'NOT_REQUIRED' })).stockStatus).toBe('');
  });

  it('창고 자리의 all 은 공장 전체 조회다', () => {
    expect(readFilters(params('wh=all'))).toEqual({ ...EMPTY_FILTERS, plantWide: true });
  });

  it('창고를 고르지 않으면 공장 전체 조회다', () => {
    expect(readFilters(params('')).plantWide).toBe(true);
    expect(readFilters(params('wh=9101')).plantWide).toBe(false);
  });

  it('다시 조회해도 고른 재고 상태를 유지한다', () => {
    expect(toSearchedFilters(filters({ stockStatus: 'ENOUGH' })).stockStatus).toBe('ENOUGH');
  });

  it('창고를 고르고 조회하면 공장 전체 조회가 아니다', () => {
    expect(toSearchedFilters({ ...EMPTY_FILTERS, warehouse: '9101', plantWide: true })).toEqual({
      ...EMPTY_FILTERS,
      warehouse: '9101',
      plantWide: false,
    });
    expect(toSearchedFilters(EMPTY_FILTERS)).toEqual({ ...EMPTY_FILTERS, plantWide: true });
  });

  it('키가 하나도 없으면 빈 조건이다', () => {
    expect(readFilters(params(''))).toEqual(EMPTY_FILTERS);
  });

  it('정수가 아닌 번호 조건은 버린다', () => {
    const read = readFilters(params('wh=abc&item=1.5&lot=-3&loc=%20'));

    expect(read.warehouse).toBe('');
    expect(read.item).toBe('');
    expect(read.lot).toBe('');
    expect(read.location).toBe('');
  });

  it('0은 번호 조건으로 받지 않는다', () => {
    const read = readFilters(params('wh=0&item=0&lot=0&loc=0'));

    expect(read.warehouse).toBe('');
    expect(read.item).toBe('');
    expect(read.lot).toBe('');
    expect(read.location).toBe('');
  });

  it('1 이상의 번호는 그대로 받는다', () => {
    expect(readFilters(params('wh=1&item=10&lot=100&loc=1000'))).toMatchObject({
      warehouse: '1',
      item: '10',
      lot: '100',
      location: '1000',
    });
  });

  it('잔액 0 포함은 true일 때만 켜진다', () => {
    expect(readFilters(params('zero=true')).includeZero).toBe(true);
    expect(readFilters(params('zero=false')).includeZero).toBe(false);
    expect(readFilters(params('zero=1')).includeZero).toBe(false);
    expect(readFilters(params('zero=')).includeZero).toBe(false);
  });

  it('코드 조건은 형태를 판정하지 않고 그대로 읽는다', () => {
    expect(readFilters(params('qs=%EA%B0%80')).qualityStatus).toBe('가');
  });
});

describe('readPage — 주소가 가리키는 쪽', () => {
  it('1 이상의 정수만 읽는다', () => {
    expect(readPage(params('page=3'))).toBe(3);
    expect(readPage(params(''))).toBe(1);
    expect(readPage(params('page=0'))).toBe(1);
    expect(readPage(params('page=-1'))).toBe(1);
    expect(readPage(params('page=abc'))).toBe(1);
  });
});

describe('resolveFilters — 부모가 빠진 종속 조건은 뜻을 잃는다', () => {
  it('창고가 없으면 위치 조건을 버린다', () => {
    expect(resolveFilters(filters({ location: '9201' })).location).toBe('');
  });

  it('품목이 없으면 LOT 조건을 버린다', () => {
    expect(resolveFilters(filters({ lot: '9401' })).lot).toBe('');
  });

  it('부모가 있으면 종속 조건을 그대로 둔다', () => {
    const resolved = resolveFilters(
      filters({ warehouse: '9101', location: '9201', item: '9301', lot: '9401' }),
    );

    expect(resolved.location).toBe('9201');
    expect(resolved.lot).toBe('9401');
  });

  it('매달리지 않은 조건은 건드리지 않는다', () => {
    const applied = filters({
      warehouse: '9101',
      item: '9301',
      qualityStatus: 'SAMPLE_Q_A',
      inventoryStatus: 'SAMPLE_I_A',
      ownership: 'SAMPLE_OWN_A',
      includeZero: true,
    });

    expect(resolveFilters(applied)).toEqual(applied);
  });

  it('창고를 빼도 품목·코드 조건은 남는다', () => {
    const resolved = resolveFilters(
      filters({ item: '9301', location: '9201', qualityStatus: 'SAMPLE_Q_A' }),
    );

    expect(resolved.item).toBe('9301');
    expect(resolved.qualityStatus).toBe('SAMPLE_Q_A');
    expect(resolved.location).toBe('');
  });
});

describe('toSearchParams — 조건을 주소로', () => {
  it('채운 조건만 키가 생긴다', () => {
    const next = toSearchParams('item', filters({ warehouse: '9101' }), null, 1);

    expect(next.get('wh')).toBe('9101');
    expect(next.has('item')).toBe(false);
    expect(next.has('lot')).toBe(false);
    expect(next.has('zero')).toBe(false);
  });

  it('기본 보기·첫 쪽·정렬 없음은 주소에 적지 않는다', () => {
    const next = toSearchParams('item', filters({ warehouse: '9101' }), null, 1);

    expect(next.has('view')).toBe(false);
    expect(next.has('page')).toBe(false);
    expect(next.has('sort')).toBe(false);
  });

  it('기본이 아닌 보기·쪽·정렬은 적는다', () => {
    const next = toSearchParams('location', filters({ warehouse: '9101' }), 'onHandQty,desc', 3);

    expect(next.get('view')).toBe('location');
    expect(next.get('page')).toBe('3');
    expect(next.get('sort')).toBe('onHandQty,desc');
  });

  it('잔액 0 포함은 켜졌을 때만 적는다', () => {
    expect(toSearchParams('item', filters({ includeZero: true }), null, 1).get('zero')).toBe(
      'true',
    );
    expect(toSearchParams('item', filters({ includeZero: false }), null, 1).has('zero')).toBe(
      false,
    );
  });

  it('선택과 이력에 딸린 키를 만들지 않는다', () => {
    const next = toSearchParams(
      'lot',
      filters({ warehouse: '9101', item: '9301' }),
      'lotNo,asc',
      2,
    );

    for (const key of ['sel', 'hfrom', 'hto', 'tx']) {
      expect(next.has(key)).toBe(false);
    }
  });

  it('정수가 아닌 번호는 주소에도 다시 적지 않는다', () => {
    const next = toSearchParams('item', filters({ warehouse: 'abc', item: '1.5' }), null, 1);

    expect(next.has('wh')).toBe(false);
    expect(next.has('item')).toBe(false);
  });
});

describe('toBalanceFilterQuery — 계약이 쓰는 쿼리', () => {
  it('번호는 숫자로, 코드는 문자열로 싣는다', () => {
    const query = toBalanceFilterQuery(
      filters({
        warehouse: '9101',
        item: '9301',
        lot: '9401',
        location: '9201',
        qualityStatus: 'SAMPLE_Q_A',
        inventoryStatus: 'SAMPLE_I_A',
        ownership: 'SAMPLE_O_A',
      }),
    );

    expect(query).toEqual({
      warehouseId: 9101,
      itemId: 9301,
      lotId: 9401,
      locationId: 9201,
      qualityStatusCode: 'SAMPLE_Q_A',
      inventoryStatusCode: 'SAMPLE_I_A',
      ownershipTypeCode: 'SAMPLE_O_A',
    });
  });

  it('잔액 0 포함은 켜졌을 때만 싣는다', () => {
    expect(toBalanceFilterQuery(filters({ includeZero: true })).includeZero).toBe(true);
    expect(
      Object.hasOwn(toBalanceFilterQuery(filters({ includeZero: false })), 'includeZero'),
    ).toBe(false);
  });

  it('처리 대기만은 켜졌을 때만 싣는다', () => {
    expect(toBalanceFilterQuery(filters({ pendingOnly: true })).actionPendingOnly).toBe(true);
    expect(
      Object.hasOwn(toBalanceFilterQuery(filters({ pendingOnly: false })), 'actionPendingOnly'),
    ).toBe(false);
    expect(toSearchParams('item', filters({ pendingOnly: true }), null, 1).get('pending')).toBe(
      'true',
    );
    expect(toSearchParams('item', filters({ pendingOnly: false }), null, 1).has('pending')).toBe(
      false,
    );
  });

  it('빈 조건은 키 자체를 만들지 않는다', () => {
    expect(toBalanceFilterQuery(EMPTY_FILTERS)).toEqual({});
  });

  it('정수가 아닌 번호는 요청에 싣지 않는다', () => {
    const query = toBalanceFilterQuery(filters({ warehouse: 'abc', item: '1.5' }));

    expect(Object.hasOwn(query, 'warehouseId')).toBe(false);
    expect(Object.hasOwn(query, 'itemId')).toBe(false);
  });
});

describe('toFilterChips — 적용된 조건마다 칩 하나', () => {
  it('걸린 조건만 칩이 된다', () => {
    const chips = toFilterChips(filters({ warehouse: '9101', includeZero: true }), NAMES);

    expect(chips.map((chip) => chip.key)).toEqual(['warehouse', 'includeZero']);
  });

  it('참조 조건의 칩에 이름이 실리고 번호가 실리지 않는다', () => {
    const chips = toFilterChips(filters({ warehouse: '9101', item: '9301' }), NAMES);
    const labels = chips.map((chip) => chip.label).join(' ');

    expect(labels).toContain('합성 창고 가');
    expect(labels).toContain('합성 품목 가');
    expect(labels).not.toContain('9101');
    expect(labels).not.toContain('9301');
  });

  it('제거 버튼의 이름이 조건마다 다르다', () => {
    const chips = toFilterChips(
      filters({
        warehouse: '9101',
        item: '9301',
        lot: '9401',
        location: '9201',
        qualityStatus: 'SAMPLE_Q_A',
        inventoryStatus: 'SAMPLE_I_A',
        ownership: 'SAMPLE_O_A',
        includeZero: true,
      }),
      NAMES,
    );

    expect(new Set(chips.map((chip) => chip.removeLabel)).size).toBe(chips.length);
  });

  it('조건이 없으면 칩도 없다', () => {
    expect(toFilterChips(EMPTY_FILTERS, NAMES)).toEqual([]);
  });
});

describe('readSelectedLotId — 고른 LOT', () => {
  it('주소의 sel을 번호로 읽는다', () => {
    expect(readSelectedLotId(params('sel=9401'))).toBe(9401);
  });

  it('없으면 고르지 않은 것이다', () => {
    expect(readSelectedLotId(params(''))).toBeNull();
  });

  it('번호가 아닌 값은 고르지 않은 것으로 읽는다', () => {
    for (const raw of ['sel=0', 'sel=-1', 'sel=1.5', 'sel=abc', 'sel=']) {
      expect(readSelectedLotId(params(raw))).toBeNull();
    }
  });
});

describe('readHistoryPeriod — 이력의 영업일 범위', () => {
  it('주소의 hfrom·hto를 그대로 읽는다', () => {
    expect(readHistoryPeriod(params('hfrom=2026-07-10&hto=2026-08-10'))).toEqual({
      from: '2026-07-10',
      to: '2026-08-10',
    });
  });

  it('없으면 빈 기간이다', () => {
    expect(readHistoryPeriod(params(''))).toEqual({ from: '', to: '' });
  });

  it('깨진 날짜도 지우지 않고 그대로 읽는다', () => {
    expect(readHistoryPeriod(params('hfrom=2026-02-31&hto=nope'))).toEqual({
      from: '2026-02-31',
      to: 'nope',
    });
  });
});

describe('readHistoryPage — 이력의 쪽', () => {
  it('주소의 hpage를 번호로 읽는다', () => {
    expect(readHistoryPage(params('hpage=3'))).toBe(3);
  });

  it('잔액 쪽을 이력 쪽으로 읽지 않는다', () => {
    expect(readHistoryPage(params('page=5'))).toBe(1);
  });

  it('이상한 값은 첫 쪽으로 본다', () => {
    for (const raw of ['hpage=0', 'hpage=-2', 'hpage=1.5', 'hpage=abc', 'hpage=']) {
      expect(readHistoryPage(params(raw))).toBe(1);
    }
  });
});

describe('readSelectedTransaction — 고른 거래', () => {
  it('영업일과 번호를 함께 읽는다', () => {
    expect(readSelectedTransaction(params('tx=2026-08-06:9901'))).toEqual({
      businessDate: '2026-08-06',
      transactionId: 9901,
    });
  });

  it('없으면 고르지 않은 것이다', () => {
    expect(readSelectedTransaction(params(''))).toBeNull();
  });

  it('반쪽이거나 깨진 값은 고르지 않은 것으로 읽는다', () => {
    for (const raw of [
      'tx=9901',
      'tx=2026-08-06',
      'tx=2026-08-06:',
      'tx=:9901',
      'tx=2026-08-06:0',
      'tx=2026-08-06:abc',
      'tx=2026-02-31:9901',
      'tx=2026-8-6:9901',
    ]) {
      expect(readSelectedTransaction(params(raw))).toBeNull();
    }
  });

  it('만든 값을 그대로 되읽는다', () => {
    const ref = { businessDate: '2026-08-06', transactionId: 9901 };

    expect(readSelectedTransaction(params(`tx=${toTransactionParam(ref)}`))).toEqual(ref);
  });
});

describe('toSearchParams — 고르는 쪽의 키를 만들지 않는다', () => {
  it('sel·hfrom·hto·hpage·tx가 결과에 없다', () => {
    const next = toSearchParams(
      'lot',
      filters({ warehouse: '9101', item: '9301' }),
      'itemCode,asc',
      3,
    );

    for (const key of Object.values(SELECTION_KEYS)) {
      expect(next.has(key)).toBe(false);
    }

    expect(next.get('wh')).toBe('9101');
    expect(next.get('page')).toBe('3');
  });
});
