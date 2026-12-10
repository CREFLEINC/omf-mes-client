import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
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
  /* 주소가 비어 있으면 화면 기본 — 미완료만 켬, 납기 지난 것만 끔. */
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
      openOnly: false,
      overdueOnly: true,
      stage: 'RECEIPT',
      sort: null,
    });
  });

  /* 단계 묶음 이름이 아니면 조건이 아니다 — 모르는 값을 서버에 보내지 않는다(서버는 400). */
  it.each(['RECEIPT_READY', 'receipt', 'x'])(
    '묶음 이름이 아닌 단계 %j 는 조건으로 받지 않는다',
    (raw) => {
      expect(readFilters(new URLSearchParams({ stage: raw })).stage).toBe('');
    },
  );

  /* 그대로 `Number()`에 넘기면 `NaN`이 요청에 실려 조회 전체가 400이 된다. */
  it.each(['abc', '1.5', '-3', '0', ''])('정수가 아닌 번호 %j 는 조건으로 받지 않는다', (raw) => {
    const read = readFilters(new URLSearchParams({ supplier: raw, plant: raw, item: raw }));

    expect([read.supplier, read.plant, read.item]).toEqual(['', '', '']);
  });

  /* 못 알아듣는 값은 기본으로 — 대상이 아닌 라인까지 보이는 것보다 놀랍지 않다. */
  it('알 수 없는 켜짐 표시는 기본으로 본다', () => {
    const read = readFilters(new URLSearchParams('open=no&overdue=yes'));

    expect(read.openOnly).toBe(true);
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
  /* 기본값을 주소에 적으면 같은 화면의 주소가 두 가지가 된다. */
  it('기본 조건·첫 쪽이면 주소가 비어 있다', () => {
    expect(toSearchParams(NO_PERIOD, DEFAULT_FILTERS, 1, NO_PERIOD).toString()).toBe('');
  });

  it('미완료만 끔과 납기 지난 것만 켬만 적는다', () => {
    const params = toSearchParams(
      NO_PERIOD,
      filters({ openOnly: false, overdueOnly: true }),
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

  /* 기본 기간과 같은 쪽은 적지 않고, 지운 쪽은 빈 값으로 적는다 — 다시 읽어도 지운 채다. */
  it('기간은 기본과 다를 때만 적고, 지운 기간은 빈 값으로 적는다', () => {
    const fallback = { from: '2026-10-07', to: '2026-11-04' };

    expect(toSearchParams(fallback, DEFAULT_FILTERS, 1, fallback).toString()).toBe('');
    expect(
      toSearchParams({ from: '', to: '2026-11-04' }, DEFAULT_FILTERS, 1, fallback).toString(),
    ).toBe('from=');
  });

  /* 주소를 손으로 고쳐 넣은 번호가 다시 주소에 남지 않게 한다. */
  it('정수가 아닌 번호는 주소에 적지 않는다', () => {
    expect(
      toSearchParams(NO_PERIOD, filters({ supplier: 'x' }), 1, NO_PERIOD).has('supplier'),
    ).toBe(false);
  });

  /* 조건을 실어 갈아 끼운 뒤 다시 읽으면 같은 조건이다 — 새로고침·공유가 같은 결과를 낸다. */
  it('주소로 옮겼다가 다시 읽으면 같은 조건이다', () => {
    const given = filters({ supplier: '8101', q: 'SAMPLE', openOnly: false, overdueOnly: true });

    expect(readFilters(toSearchParams(NO_PERIOD, given, 1, NO_PERIOD))).toEqual(given);
  });
});

describe('toFilterQuery', () => {
  /* 발주 목록 서버는 openOnly 가 없으면 거르지 않는다 — 켠 미완료만도 싣는다. */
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

  it('미완료만을 끄면 openOnly=false 를, 납기 지난 것만을 켜면 overdueOnly=true 를 싣는다', () => {
    expect(toFilterQuery(filters({ openOnly: false, overdueOnly: true }))).toEqual({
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

  /* 공급업체는 조건 줄의 선택 칸이 값을 보인다 — 칩으로 겹쳐 적지 않는다(C-6). */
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
        openOnly: false,
      }),
      NAMES,
    );

    expect(chips.map((chip) => chip.label)).toEqual([
      t.filters.chipItem(NAMES.item),
      t.filters.chipOverdue,
      t.filters.chipPlant(NAMES.plant),
      t.filters.chipQ('SAMPLE-PO'),
      t.filters.chipOpenOnlyOff,
    ]);
    expect(JSON.stringify(chips)).not.toMatch(/8101|8201|8301/);
  });

  /* 「제거」가 여럿이면 어느 조건을 푸는 것인지 알 수 없다. */
  it('제거 버튼의 접근 이름이 조건마다 다르다', () => {
    const chips = toFilterChips(
      filters({ plant: '8201', item: '8301', q: 'Q', overdueOnly: true, openOnly: false }),
      NAMES,
    );

    expect(new Set(chips.map((chip) => chip.removeLabel)).size).toBe(5);
  });
});

describe('clearFilter', () => {
  it('그 조건만 처음 값으로 돌린다 — 미완료만은 켬, 지연은 끔', () => {
    const applied = filters({ plant: '8201', q: 'Q', overdueOnly: true, openOnly: false });

    expect(clearFilter(applied, 'openOnly')).toEqual({ ...applied, openOnly: true });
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
