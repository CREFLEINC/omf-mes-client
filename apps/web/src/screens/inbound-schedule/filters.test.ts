import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  changeOverdueOnly,
  changeProgress,
  clearFilter,
  DEFAULT_FILTERS,
  readFilters,
  readPage,
  toFilterChips,
  toFilterQuery,
  toSearchParams,
  type ScheduleFilters,
} from './filters';

const t = messages.inboundSchedule;

const NO_PERIOD = { from: '', to: '' };

const filters = (overrides: Partial<ScheduleFilters> = {}): ScheduleFilters => ({
  ...DEFAULT_FILTERS,
  ...overrides,
});

const NAMES = { plant: '합성 공장 가', item: '합성 품목 가' };

describe('readFilters', () => {
  it('빈 주소는 기본 조건이다', () => {
    expect(readFilters(new URLSearchParams())).toEqual(DEFAULT_FILTERS);
  });

  it('주소의 조건을 그대로 읽는다', () => {
    expect(
      readFilters(
        new URLSearchParams(
          'supplier=8101&plant=8201&item=8301&q=SAMPLE-PO&open=0&overdue=1&stage=RECEIPT',
        ),
      ),
    ).toEqual({
      supplier: '8101',
      plant: '8201',
      item: '8301',
      q: 'SAMPLE-PO',
      progress: 'all',
      overdueOnly: true,
      stage: 'RECEIPT',
      sort: null,
    });
  });

  it.each(['RECEIPT_READY', 'receipt', 'x'])(
    '묶음 이름이 아닌 단계 %j 는 조건으로 받지 않는다',
    (raw) => {
      expect(readFilters(new URLSearchParams({ stage: raw })).stage).toBe('');
    },
  );

  it.each(['abc', '1.5', '-3', '0', ''])('정수가 아닌 번호 %j 는 조건으로 받지 않는다', (raw) => {
    const read = readFilters(new URLSearchParams({ supplier: raw, plant: raw, item: raw }));

    expect([read.supplier, read.plant, read.item]).toEqual(['', '', '']);
  });

  it('알 수 없는 켜짐 표시는 기본으로 본다', () => {
    const read = readFilters(new URLSearchParams('open=no&overdue=yes'));

    expect(read.progress).toBe('open');
    expect(read.overdueOnly).toBe(false);
  });
});

describe('readPage', () => {
  it('이상한 쪽은 첫 쪽으로 본다', () => {
    expect(readPage(new URLSearchParams('page=0'))).toBe(1);
    expect(readPage(new URLSearchParams('page=abc'))).toBe(1);
    expect(readPage(new URLSearchParams('page=3'))).toBe(3);
  });
});

describe('toSearchParams', () => {
  it('기본 조건·첫 쪽이면 주소가 비어 있다', () => {
    expect(toSearchParams(NO_PERIOD, DEFAULT_FILTERS, 1, NO_PERIOD).toString()).toBe('');
  });

  it('전체와 납기 지난 것만 켬을 적는다', () => {
    const params = toSearchParams(
      NO_PERIOD,
      filters({ progress: 'all', overdueOnly: true }),
      1,
      NO_PERIOD,
    );

    expect(params.get('open')).toBe('0');
    expect(params.get('overdue')).toBe('1');
  });

  it('채운 조건과 기간·쪽을 적고 검색어는 다듬는다', () => {
    const params = toSearchParams(
      { from: '2026-10-01', to: '' },
      filters({ supplier: '8101', plant: '8201', item: '8301', q: '  SAMPLE-PO  ' }),
      3,
      NO_PERIOD,
    );

    expect(params.toString()).toBe(
      'from=2026-10-01&supplier=8101&plant=8201&item=8301&q=SAMPLE-PO&page=3',
    );
  });

  it('기간은 기본과 다를 때만 적고, 지운 기간은 빈 값으로 적는다', () => {
    const fallback = { from: '2026-10-07', to: '2026-11-04' };

    expect(toSearchParams(fallback, DEFAULT_FILTERS, 1, fallback).toString()).toBe('');
    expect(
      toSearchParams({ from: '', to: '2026-11-04' }, DEFAULT_FILTERS, 1, fallback).toString(),
    ).toBe('from=');
  });

  it('정수가 아닌 번호는 주소에 적지 않는다', () => {
    expect(
      toSearchParams(NO_PERIOD, filters({ supplier: 'x' }), 1, NO_PERIOD).has('supplier'),
    ).toBe(false);
  });

  it('주소로 옮겼다가 다시 읽으면 같은 조건이다', () => {
    const given = filters({ supplier: '8101', q: 'SAMPLE', progress: 'all', overdueOnly: true });

    expect(readFilters(toSearchParams(NO_PERIOD, given, 1, NO_PERIOD))).toEqual(given);
  });
});

describe('toFilterQuery', () => {
  it('기본 조건이면 openOnly=true 만 실린다', () => {
    expect(toFilterQuery(DEFAULT_FILTERS)).toEqual({ openOnly: true });
    expect(toFilterQuery(filters({ stage: 'HELD' }))).toEqual({
      openOnly: true,
      inboundStage: 'HELD',
    });
  });

  it('번호 셋은 숫자로, 검색어는 다듬어 싣는다', () => {
    expect(
      toFilterQuery(filters({ supplier: '8101', plant: '8201', item: '8301', q: ' SAMPLE ' })),
    ).toEqual({ supplierId: 8101, plantId: 8201, itemId: 8301, q: 'SAMPLE', openOnly: true });
  });

  it('전체면 openOnly=false 를, 납기 지난 것만을 켜면 overdueOnly=true 를 싣는다', () => {
    expect(toFilterQuery(filters({ progress: 'all', overdueOnly: true }))).toEqual({
      openOnly: false,
      overdueOnly: true,
    });
  });

  it('공백만 친 검색어는 싣지 않는다', () => {
    expect(toFilterQuery(filters({ q: '   ' }))).toEqual({ openOnly: true });
  });
});

describe('toFilterChips', () => {
  it('처음 조건이면 칩이 없다', () => {
    expect(toFilterChips(DEFAULT_FILTERS, NAMES)).toEqual([]);
  });

  it('공급업체는 칩이 되지 않는다', () => {
    expect(toFilterChips(filters({ supplier: '8101' }), NAMES)).toEqual([]);
  });

  it('품목과 접힌 칸의 조건마다 이름으로 칩을 만든다 — 번호를 문구로 만들지 않는다', () => {
    const chips = toFilterChips(
      filters({
        supplier: '8101',
        plant: '8201',
        item: '8301',
        q: 'SAMPLE-PO',
        overdueOnly: true,
        progress: 'all',
      }),
      NAMES,
    );

    expect(chips.map((chip) => chip.label)).toEqual([
      t.filters.chipItem(NAMES.item),
      t.filters.chipOverdue,
      t.filters.chipPlant(NAMES.plant),
      t.filters.chipQ('SAMPLE-PO'),
    ]);
    expect(JSON.stringify(chips)).not.toMatch(/8101|8201|8301/);
  });

  it('제거 버튼의 접근 이름이 조건마다 다르다', () => {
    const chips = toFilterChips(
      filters({ plant: '8201', item: '8301', q: 'Q', overdueOnly: true, progress: 'all' }),
      NAMES,
    );

    expect(new Set(chips.map((chip) => chip.removeLabel)).size).toBe(4);
  });
});

describe('clearFilter', () => {
  it('그 조건만 처음 값으로 돌린다', () => {
    const applied = filters({ plant: '8201', q: 'Q', overdueOnly: true, progress: 'all' });

    expect(clearFilter(applied, 'overdueOnly')).toEqual({ ...applied, overdueOnly: false });
    expect(clearFilter(applied, 'plant')).toEqual({ ...applied, plant: '' });
  });
});

describe('왼쪽 표 열 정렬 — 주소와 질의', () => {
  it('정렬은 sort · dir 로 주소에 실리고 다시 읽으면 같다', () => {
    const sorted = filters({ sort: { key: 'expectedReceiptDate', direction: 'descending' } });
    const params = toSearchParams(NO_PERIOD, sorted, 1, NO_PERIOD);

    expect(params.get('sort')).toBe('expectedReceiptDate');
    expect(params.get('dir')).toBe('desc');
    expect(readFilters(params)).toEqual(sorted);
  });

  it('모르는 열이면 정렬하지 않고, 방향은 desc 가 아니면 오름차순이다', () => {
    expect(readFilters(new URLSearchParams('sort=unknown&dir=desc')).sort).toBeNull();
    expect(readFilters(new URLSearchParams('sort=orderDate&dir=sideways')).sort).toEqual({
      key: 'orderDate',
      direction: 'ascending',
    });
  });

  it('질의에는 한 칸 sort=열,방향 으로 싣고, 정렬이 없으면 싣지 않는다', () => {
    expect(
      toFilterQuery(filters({ sort: { key: 'supplierName', direction: 'ascending' } })),
    ).toEqual({ openOnly: true, sort: 'supplierName,asc' });
    expect(
      toFilterQuery(filters({ sort: { key: 'inboundStage', direction: 'descending' } })),
    ).toEqual({ openOnly: true, sort: 'inboundStage,desc' });
    expect(toFilterQuery(filters())).not.toHaveProperty('sort');
  });
});

describe('완료 조회', () => {
  const FALLBACK = { from: '2026-10-07', to: '2026-11-04' };
  const PICKED = { from: '2026-09-01', to: '2026-09-30' };

  it('완료는 progress=COMPLETED 만 싣고 openOnly 는 싣지 않는다', () => {
    expect(toFilterQuery(filters({ progress: 'completed' }))).toEqual({ progress: 'COMPLETED' });
  });

  it('완료도 주소로 옮겼다가 다시 읽으면 같다', () => {
    const given = filters({ progress: 'completed' });

    expect(readFilters(toSearchParams(NO_PERIOD, given, 1, FALLBACK))).toEqual(given);
  });

  it('기본 기간이면 완료를 고를 때 비우고, 다른 상태로 돌아가면 되돌린다', () => {
    const done = changeProgress(FALLBACK, DEFAULT_FILTERS, 'completed', FALLBACK);

    expect(done.period).toEqual(NO_PERIOD);
    expect(changeProgress(done.period, done.filters, 'all', FALLBACK).period).toEqual(FALLBACK);
  });

  it('직접 바꾼 기간은 유지한다', () => {
    const done = changeProgress(PICKED, DEFAULT_FILTERS, 'completed', FALLBACK);

    expect(done.period).toEqual(PICKED);
    expect(changeProgress(done.period, done.filters, 'open', FALLBACK).period).toEqual(PICKED);
  });

  it('완료와 지연은 함께 걸리지 않는다', () => {
    const done = changeProgress(FALLBACK, filters({ overdueOnly: true }), 'completed', FALLBACK);
    expect(done.filters.overdueOnly).toBe(false);

    const overdue = changeOverdueOnly(done.period, done.filters, true, FALLBACK);
    expect(overdue).toEqual({ period: FALLBACK, filters: filters({ overdueOnly: true }) });
  });
});
