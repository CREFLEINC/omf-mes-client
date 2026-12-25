import { describe, expect, it } from 'vitest';

import {
  PAGE_SIZE,
  type ProgressFilters,
  readDetailTab,
  readFilters,
  readPage,
  readSelectedWorkOrderId,
  toAppliedSearchParams,
  readView,
  toProgressListQuery,
  toStatusCountQuery,
  withDetailTab,
  withPage,
  withPeriod,
  withSelectedWorkOrder,
  withSort,
  withView,
} from './filters';
import { DEFAULT_SORT, type SortState } from './sort';

const TODAY = new Date(2026, 7, 30);
const KST = 540;
const NARROW = { from: '2026-08-01', to: '2026-08-30' };

const params = (search: string): URLSearchParams => new URLSearchParams(search);

const filters = (overrides: Partial<ProgressFilters> = {}): ProgressFilters => ({
  ...NARROW,
  productionLineId: '',
  statusCode: '',
  processId: '',
  keyword: '',
  itemQ: '',
  shiftId: '',
  includeCancelled: false,
  includeBomChildren: false,
  ...overrides,
});

const queryOf = (
  overrides: Partial<ProgressFilters> = {},
  sort: SortState = DEFAULT_SORT,
  page = 1,
) => toProgressListQuery(filters(overrides), sort, page, KST);

describe('readFilters', () => {
  it('주소에서 조건을 읽는다', () => {
    const read = readFilters(
      params('from=2026-08-01&to=2026-08-30&line=7&st=SYN_RUN&proc=41&q=WO-1&item=SYN-IT&shift=42'),
      TODAY,
    );

    expect(read).toEqual({
      from: '2026-08-01',
      to: '2026-08-30',
      productionLineId: '7',
      statusCode: 'SYN_RUN',
      processId: '41',
      keyword: 'WO-1',
      itemQ: 'SYN-IT',
      shiftId: '42',
      includeCancelled: false,
      includeBomChildren: false,
    });
    expect(readFilters(params('from=2026-08-01&to=2026-08-30&cancel=1'), TODAY)).toMatchObject({
      includeCancelled: true,
    });
  });

  describe('취소 포함', () => {
    const CODES = ['PLANNED', 'RELEASED', 'CANCELLED'];

    it('끄면 목록 · 상태 칩 건수 모두 취소를 뺀 상태들로 묻는다', () => {
      expect(toProgressListQuery(filters(), DEFAULT_SORT, 1, KST, 50, CODES)?.statusCode).toBe(
        'PLANNED,RELEASED',
      );
      expect(toStatusCountQuery(filters({ statusCode: 'PLANNED' }), KST, CODES)?.statusCode).toBe(
        'PLANNED,RELEASED',
      );
      expect(
        toProgressListQuery(filters({ statusCode: 'PLANNED' }), DEFAULT_SORT, 1, KST, 50, CODES)
          ?.statusCode,
      ).toBe('PLANNED');
    });

    it('켜면 상태를 걸지 않는다', () => {
      const applied = filters({ includeCancelled: true });
      expect(toProgressListQuery(applied, DEFAULT_SORT, 1, KST, 50, CODES)).not.toHaveProperty(
        'statusCode',
      );
      expect(
        toStatusCountQuery({ ...applied, statusCode: 'PLANNED' }, KST, CODES),
      ).not.toHaveProperty('statusCode');
    });

    it('상태 선택지를 받는 중이면 조회를 미루고, 받지 못했으면 빼지 않는다', () => {
      expect(toProgressListQuery(filters(), DEFAULT_SORT, 1, KST, 50, null)).toBeNull();
      expect(toProgressListQuery(filters(), DEFAULT_SORT, 1, KST, 50, [])).not.toHaveProperty(
        'statusCode',
      );
    });

    it('주소에는 켰을 때만 cancel=1 을 싣는다', () => {
      expect(
        toAppliedSearchParams(params(''), filters({ includeCancelled: true }), 1).get('cancel'),
      ).toBe('1');
      expect(toAppliedSearchParams(params('cancel=1'), filters(), 1).has('cancel')).toBe(false);
    });
  });

  it('품목코드 · 교대 조건을 itemQ · plannedShiftId 로 보내고 주소에 싣는다', () => {
    const applied = filters({ itemQ: 'SYN-IT', shiftId: '42', statusCode: 'SYN_RUN' });

    expect(toProgressListQuery(applied, DEFAULT_SORT, 1, KST)).toMatchObject({
      itemQ: 'SYN-IT',
      plannedShiftId: 42,
    });
    expect(toStatusCountQuery(applied, KST)).toMatchObject({ itemQ: 'SYN-IT', plannedShiftId: 42 });
    const search = toAppliedSearchParams(params(''), applied, 1);
    expect(search.get('item')).toBe('SYN-IT');
    expect(search.get('shift')).toBe('42');
    expect(toProgressListQuery(filters(), DEFAULT_SORT, 1, KST)).not.toHaveProperty('itemQ');
    expect(toAppliedSearchParams(params('item=X&shift=1'), filters(), 1).has('item')).toBe(false);
  });

  describe('BOM 하위 품목 포함', () => {
    it('품목코드와 함께 켜면 includeBomChildren 을 보내고 주소에 bom=1 을 싣는다', () => {
      const applied = filters({ itemQ: 'SYN-IT', includeBomChildren: true, statusCode: 'SYN_RUN' });

      expect(toProgressListQuery(applied, DEFAULT_SORT, 1, KST)).toMatchObject({
        itemQ: 'SYN-IT',
        includeBomChildren: true,
      });
      expect(toStatusCountQuery(applied, KST)).toMatchObject({ includeBomChildren: true });
      expect(toAppliedSearchParams(params(''), applied, 1).get('bom')).toBe('1');
      expect(
        readFilters(params('from=2026-08-01&to=2026-08-30&item=SYN-IT&bom=1'), TODAY),
      ).toMatchObject({ itemQ: 'SYN-IT', includeBomChildren: true });
    });

    it('품목코드가 비면 켜 두어도 걸지 않는다', () => {
      const applied = filters({ includeBomChildren: true });

      expect(toProgressListQuery(applied, DEFAULT_SORT, 1, KST)).not.toHaveProperty(
        'includeBomChildren',
      );
      expect(toAppliedSearchParams(params('bom=1'), applied, 1).has('bom')).toBe(false);
      expect(readFilters(params('from=2026-08-01&to=2026-08-30&bom=1'), TODAY)).toMatchObject({
        includeBomChildren: false,
      });
    });

    it('끄면 보내지도, 적지도 않는다', () => {
      const applied = filters({ itemQ: 'SYN-IT' });

      expect(toProgressListQuery(applied, DEFAULT_SORT, 1, KST)).not.toHaveProperty(
        'includeBomChildren',
      );
      expect(toAppliedSearchParams(params('item=SYN-IT&bom=1'), applied, 1).has('bom')).toBe(false);
    });
  });

  it('⛔ P/O 조건을 읽지 않는다', () => {
    const read = readFilters(params('from=2026-08-01&to=2026-08-30&po=31'), TODAY);

    expect(read).not.toHaveProperty('productionOrderId');
    expect(toProgressListQuery(read, DEFAULT_SORT, 1, KST)).not.toHaveProperty('productionOrderId');
  });

  it.each([
    ['빈 주소', ''],
    ['기간 절반만', 'from=2026-08-01'],
    ['달력에 없는 날', 'from=2026-02-31&to=2026-03-05'],
    ['역순', 'from=2026-08-30&to=2026-08-01'],
  ])('⛔ %s 이면 기본 기간으로 되돌린다', (_name, search) => {
    const read = readFilters(params(search), TODAY);

    expect({ from: read.from, to: read.to }).toEqual({ from: '2026-08-16', to: '2026-09-13' });
  });

  it.each([
    ['0', 'line=0'],
    ['음수', 'line=-1'],
    ['숫자가 아님', 'line=abc'],
  ])('⛔ 부를 수 없는 라인 식별자(%s)는 안 고른 것으로 둔다', (_name, search) => {
    expect(readFilters(params(search), TODAY).productionLineId).toBe('');
  });
});

describe('toProgressListQuery', () => {
  it('⛔ 기간이 막히면 요청을 만들지 않는다', () => {
    expect(toProgressListQuery(filters({ from: '', to: '' }), DEFAULT_SORT, 1, KST)).toBeNull();
  });

  it('기간을 반열림으로 싣는다', () => {
    expect(queryOf()).toMatchObject({
      plannedStartFrom: '2026-08-01T00:00:00+09:00',
      plannedStartTo: '2026-08-31T00:00:00+09:00',
    });
  });

  it('실적 누계를 함께 받는다 — 목록의 양품·달성률이 여기서 온다', () => {
    expect(queryOf()?.withProgress).toBe(true);
  });

  it('요약 집계를 함께 받는다 — 요약 줄과 상태 칩의 건수가 여기서 온다', () => {
    expect(queryOf()?.withSummary).toBe(true);
  });

  it(`한 쪽에 ${String(PAGE_SIZE)}건을 받는다`, () => {
    expect(queryOf()?.size).toBe(PAGE_SIZE);
  });

  it('정렬을 요청에 싣는다 — 규칙 자체는 sort 모듈이 갖는다', () => {
    expect(queryOf({}, { key: 'workOrderNo', direction: 'desc' })?.sort).toBe('workOrderNo,desc');
  });

  it('고른 조건만 싣는다 — 비운 칸은 키 자체를 보내지 않는다', () => {
    const query = queryOf();

    for (const key of ['productionLineId', 'statusCode', 'processId', 'q']) {
      expect(query).not.toHaveProperty(key);
    }
  });

  it('채운 조건은 싣는다', () => {
    expect(
      queryOf({
        productionLineId: '7',
        statusCode: 'SYN_RUN',
        processId: '41',
        keyword: 'WO-1',
      }),
    ).toMatchObject({
      productionLineId: 7,
      statusCode: 'SYN_RUN',
      processId: 41,
      q: 'WO-1',
    });
  });

  it('첫 쪽은 쪽 번호를 싣지 않는다', () => {
    expect(queryOf()).not.toHaveProperty('page');
    expect(queryOf({}, DEFAULT_SORT, 2)?.page).toBe(2);
  });

  it('⛔ 공정 조건은 processId 로만 싣는다', () => {
    const query = queryOf({ processId: '41' });

    for (const key of ['routingOperationId', 'operationId']) {
      expect(query).not.toHaveProperty(key);
    }
  });
});

describe('toStatusCountQuery', () => {
  it('상태를 고르지 않았으면 묻지 않는다', () => {
    expect(toStatusCountQuery(filters(), KST)).toBeNull();
  });

  it('⛔ 상태만 빼고 나머지 조건은 그대로 싣는다 — 다른 상태 칩의 건수가 남는다', () => {
    const query = toStatusCountQuery(
      filters({ statusCode: 'SYN_RUN', productionLineId: '7', processId: '41', keyword: 'WO-1' }),
      KST,
    );

    expect(query).toEqual({
      plannedStartFrom: '2026-08-01T00:00:00+09:00',
      plannedStartTo: '2026-08-31T00:00:00+09:00',
      productionLineId: 7,
      processId: 41,
      q: 'WO-1',
      size: 1,
      withSummary: true,
    });
  });

  it('⛔ 기간이 막히면 묻지 않는다', () => {
    expect(toStatusCountQuery(filters({ statusCode: 'SYN_RUN', from: '' }), KST)).toBeNull();
  });
});

describe('보기', () => {
  it('주소에 적히지 않았거나 모르는 값이면 표다', () => {
    expect(readView(params(''))).toBe('table');
    expect(readView(params('view=cards'))).toBe('table');
    expect(readView(params('view=timeline'))).toBe('timeline');
  });

  it('일정으로 바꾸면 주소에 적고, 표는 기본이라 지운다', () => {
    expect(withView(params('q=WO-1'), 'timeline').toString()).toBe('q=WO-1&view=timeline');
    expect(withView(params('q=WO-1&view=timeline'), 'table').toString()).toBe('q=WO-1');
  });

  it('⛔ 보기를 바꾸면 첫 쪽으로 되돌리되 고른 W/O 는 놓지 않는다', () => {
    const next = withView(params('page=3&workOrderId=7001&sort=workOrderNo,desc'), 'timeline');

    expect(next.has('page')).toBe(false);
    expect(next.get('workOrderId')).toBe('7001');
    expect(next.get('sort')).toBe('workOrderNo,desc');
  });
});

describe('주소 갱신', () => {
  it('조건을 주소에 싣고 비운 것은 지운다', () => {
    const next = toAppliedSearchParams(params('line=7&st=OLD'), filters({ keyword: 'WO-1' }), 1);

    expect(next.get('q')).toBe('WO-1');
    expect(next.has('line')).toBe(false);
    expect(next.has('st')).toBe(false);
  });

  it('⛔ 조건을 바꾸면 고른 W/O를 지운다', () => {
    expect(toAppliedSearchParams(params('workOrderId=7001'), filters(), 1).has('workOrderId')).toBe(
      false,
    );
  });

  it('⛔ 순서를 바꾸면 첫 쪽으로 되돌린다', () => {
    const next = withSort(params('page=3'), { key: 'workOrderNo', direction: 'asc' });

    expect(next.get('sort')).toBe('workOrderNo,asc');
    expect(next.has('page')).toBe(false);
  });

  it('쪽 이동은 첫 쪽에서 키를 지운다 — 주소를 깨끗이 둔다', () => {
    expect(withPage(params('page=3'), 1).has('page')).toBe(false);
    expect(withPage(params(''), 2).get('page')).toBe('2');
  });

  it('고른 W/O를 주소에 담고 지울 수 있다', () => {
    expect(withSelectedWorkOrder(params(''), 7001).get('workOrderId')).toBe('7001');
    expect(withSelectedWorkOrder(params('workOrderId=7001'), null).has('workOrderId')).toBe(false);
  });
});

describe('readPage · readSelectedWorkOrderId', () => {
  it.each([
    ['없음', '', 1],
    ['1쪽', 'page=1', 1],
    ['3쪽', 'page=3', 3],
    ['0쪽', 'page=0', 1],
    ['숫자 아님', 'page=abc', 1],
  ])('쪽 번호(%s)를 읽는다', (_name, search, expected) => {
    expect(readPage(params(search))).toBe(expected);
  });

  it.each([
    ['없음', '', null],
    ['식별자', 'workOrderId=7001', 7001],
    ['0', 'workOrderId=0', null],
    ['숫자 아님', 'workOrderId=abc', null],
  ])('고른 W/O(%s)를 읽는다', (_name, search, expected) => {
    expect(readSelectedWorkOrderId(params(search))).toBe(expected);
  });
});

describe('withPeriod', () => {
  it('기간을 적는다', () => {
    const next = withPeriod(params(''), NARROW);

    expect(next.get('from')).toBe('2026-08-01');
    expect(next.get('to')).toBe('2026-08-30');
  });

  it('⛔ 고른 W/O 를 지우지 않는다 — 조회를 다시 거는 것이 아니다', () => {
    const next = withPeriod(params('workOrderId=7001'), NARROW);

    expect(next.get('workOrderId')).toBe('7001');
  });

  it('⛔ 쪽도 정렬도 건드리지 않는다', () => {
    const next = withPeriod(params('page=3&sort=workOrderNo,desc'), NARROW);

    expect(next.get('page')).toBe('3');
    expect(next.get('sort')).toBe('workOrderNo,desc');
  });

  it('다른 조건도 그대로 둔다', () => {
    const next = withPeriod(params('q=SYN-WO&line=7'), NARROW);

    expect(next.get('q')).toBe('SYN-WO');
    expect(next.get('line')).toBe('7');
  });

  it('쓸 수 없는 날짜는 적지 않는다', () => {
    const next = withPeriod(params(''), { from: '2026-13-01', to: '' });

    expect(next.has('from')).toBe(false);
    expect(next.has('to')).toBe(false);
  });
});

describe('readDetailTab · withDetailTab', () => {
  it('주소에 없거나 모르는 값이면 기본 정보 탭이다', () => {
    expect(readDetailTab(params(''))).toBe('info');
    expect(readDetailTab(params('tab=unknown'))).toBe('info');
  });

  it('고른 탭을 주소에 담고 다시 읽는다', () => {
    const next = withDetailTab(params('q=SYN-WO&workOrderId=42&page=3'), 'inputs');

    expect(readDetailTab(next)).toBe('inputs');
    expect(next.get('q')).toBe('SYN-WO');
    expect(next.get('workOrderId')).toBe('42');
    expect(next.get('page')).toBe('3');
  });

  it('기본 정보 탭으로 돌아오면 주소에서 지운다', () => {
    expect(withDetailTab(params('tab=close&q=SYN-WO'), 'info').has('tab')).toBe(false);
  });

  it('다른 W/O를 골라도 탭을 유지한다', () => {
    const next = withSelectedWorkOrder(params('tab=quality&workOrderId=42'), 43);

    expect(readDetailTab(next)).toBe('quality');
    expect(readSelectedWorkOrderId(next)).toBe(43);
  });

  it('조회를 다시 걸어도 탭을 유지한다', () => {
    const next = toAppliedSearchParams(params('tab=inputs'), filters(), 1);

    expect(readDetailTab(next)).toBe('inputs');
  });
});
