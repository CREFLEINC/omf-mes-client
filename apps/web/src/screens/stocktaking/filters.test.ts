import { describe, expect, it } from 'vitest';

import {
  DEFAULT_FILTERS,
  readFilters,
  readPage,
  SELECTION_KEYS,
  toFilterQuery,
  toSearchParams,
  type CountFilters,
} from './filters';

const params = (search: string): URLSearchParams => new URLSearchParams(search);

const filters = (overrides: Partial<CountFilters> = {}): CountFilters => ({
  ...DEFAULT_FILTERS,
  ...overrides,
});

describe('readFilters', () => {
  it('주소의 조건 넷을 읽는다', () => {
    const read = readFilters(params('wh=9101&from=2026-08-01&to=2026-08-31&prog=1'));

    expect(read).toEqual({
      warehouse: '9101',
      from: '2026-08-01',
      to: '2026-08-31',
      inProgressOnly: true,
    });
  });

  it('걷은 실사 유형·상태 키는 조건으로 읽지 않는다', () => {
    expect(readFilters(params('ty=SAMPLE_COUNT_TYPE_A&st=SAMPLE_COUNT_STATUS_A'))).toEqual(
      DEFAULT_FILTERS,
    );
  });

  it('키가 없으면 조건을 걸지 않는다', () => {
    expect(readFilters(params(''))).toEqual(DEFAULT_FILTERS);
  });

  it('정수가 아닌 창고 번호는 조건으로 받지 않는다', () => {
    expect(readFilters(params('wh=abc')).warehouse).toBe('');
    expect(readFilters(params('wh=0')).warehouse).toBe('');
    expect(readFilters(params('wh=-1')).warehouse).toBe('');
    expect(readFilters(params('wh=1.5')).warehouse).toBe('');
  });

  it('형식이 아니거나 없는 날짜는 조건으로 받지 않는다', () => {
    expect(readFilters(params('from=2026-13-01')).from).toBe('');
    expect(readFilters(params('from=2026-02-31')).from).toBe('');
    expect(readFilters(params('to=20260801')).to).toBe('');
    expect(readFilters(params('from=2026-02-28')).from).toBe('2026-02-28');
  });

  it('진행 중만은 1일 때만 켜진다', () => {
    expect(readFilters(params('prog=1')).inProgressOnly).toBe(true);
    expect(readFilters(params('prog=maybe')).inProgressOnly).toBe(false);
    expect(readFilters(params('prog=0')).inProgressOnly).toBe(false);
    expect(readFilters(params('prog=true')).inProgressOnly).toBe(false);
  });
});

describe('readPage', () => {
  it('쪽 번호를 읽고 이상한 값은 첫 쪽으로 본다', () => {
    expect(readPage(params('page=3'))).toBe(3);
    expect(readPage(params(''))).toBe(1);
    expect(readPage(params('page=0'))).toBe(1);
    expect(readPage(params('page=-1'))).toBe(1);
    expect(readPage(params('page=xyz'))).toBe(1);
  });
});

describe('toSearchParams', () => {
  it('채운 조건만 주소에 싣는다', () => {
    const search = toSearchParams(filters({ warehouse: '9101', from: '2026-08-01' }), 1);

    expect(search.get('wh')).toBe('9101');
    expect(search.get('from')).toBe('2026-08-01');
    expect(search.has('to')).toBe(false);
    expect(search.has('ty')).toBe(false);
    expect(search.has('st')).toBe(false);
  });

  it('진행 중만은 참일 때만 주소에 실린다', () => {
    expect(toSearchParams(filters({ inProgressOnly: true }), 1).get('prog')).toBe('1');
    expect(toSearchParams(filters({ inProgressOnly: false }), 1).has('prog')).toBe(false);
  });

  it('첫 쪽이면 쪽 번호를 적지 않는다', () => {
    expect(toSearchParams(DEFAULT_FILTERS, 1).has('page')).toBe(false);
    expect(toSearchParams(DEFAULT_FILTERS, 2).get('page')).toBe('2');
  });

  it('고른 실사·위치를 만들지 않는다', () => {
    const search = toSearchParams(filters({ warehouse: '9101' }), 2);

    expect(search.has(SELECTION_KEYS.count)).toBe(false);
    expect(search.has(SELECTION_KEYS.location)).toBe(false);
  });

  it('이상한 값은 주소에 남기지 않는다', () => {
    const search = toSearchParams(filters({ warehouse: 'abc', from: '2026-13-01' }), 1);

    expect(search.has('wh')).toBe(false);
    expect(search.has('from')).toBe(false);
  });
});

describe('toFilterQuery', () => {
  it('채운 조건만 요청 쿼리에 싣는다', () => {
    const query = toFilterQuery(
      filters({
        warehouse: '9101',
        from: '2026-08-01',
        to: '2026-08-31',
        inProgressOnly: true,
      }),
    );

    expect(query).toEqual({
      warehouseId: 9101,
      plannedDateFrom: '2026-08-01',
      plannedDateTo: '2026-08-31',
      inProgressOnly: true,
    });
  });

  it('조건이 없으면 쿼리가 비어 있다', () => {
    expect(toFilterQuery(DEFAULT_FILTERS)).toEqual({});
  });

  it('진행 중만이 꺼져 있으면 요청에 싣지 않는다', () => {
    expect(toFilterQuery(filters({ inProgressOnly: false }))).toEqual({});
  });

  it('정수가 아닌 창고 번호를 요청에 싣지 않는다', () => {
    expect(toFilterQuery(filters({ warehouse: 'abc' }))).toEqual({});
  });

  it('창고 번호를 수로 싣는다', () => {
    expect(toFilterQuery(filters({ warehouse: '9101' })).warehouseId).toBe(9101);
  });
});
