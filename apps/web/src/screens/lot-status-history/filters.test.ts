import { describe, expect, it } from 'vitest';

import {
  EMPTY_LOT_FILTERS,
  readLotFilters,
  readLotPage,
  readSelectedLotId,
  toAppliedLotSearchParams,
  withSelectedLot,
} from './filters';

const paramsOf = (search: string): URLSearchParams => new URLSearchParams(search);

describe('readLotFilters', () => {
  it.each([
    [
      'lotType=SAMPLE_TYPE&q=SAMPLE-LOT-001&item=101&status=SAMPLE_STATUS&warehouse=202&location=303',
      {
        lotType: 'SAMPLE_TYPE',
        q: 'SAMPLE-LOT-001',
        item: '101',
        status: 'SAMPLE_STATUS',
        warehouse: '202',
        location: '303',
        sort: 'latestTransitionDesc',
        /* FR-035 — 입하 LOT 조건 둘(이 주소에는 없어 빈 값). */
        inboundLotNo: '',
        inboundLot: '',
        /* 최종 변경일 기간(이 주소에는 없어 빈 값). */
        changedFrom: '',
        changedTo: '',
      },
    ],
    ['', EMPTY_LOT_FILTERS],
  ])('LOT 모드의 적용 조건을 주소에서 읽는다', (search, expected) => {
    expect(readLotFilters(paramsOf(search))).toEqual(expected);
  });
  it.each(['0', '-1', '1.5', 'abc'])(
    '식별자가 아닌 값(%s)은 품목·창고·Location 조건으로 받지 않는다',
    (raw) => {
      expect(
        readLotFilters(paramsOf(`item=${raw}&warehouse=${raw}&location=${raw}`)),
      ).toMatchObject({ item: '', warehouse: '', location: '' });
    },
  );
  it('미확정 코드와 검색 문자열은 형태를 지어내지 않고 원문을 보존한다', () => {
    expect(
      readLotFilters(paramsOf('lotType=%EA%B0%80%2F%EB%82%98&status=NEW.VALUE&q=%20LOT%20')),
    ).toMatchObject({ lotType: '가/나', status: 'NEW.VALUE', q: ' LOT ' });
  });

  it.each([
    ['lotNoAsc', 'lotNoAsc'],
    ['lotNoDesc', 'lotNoDesc'],
    ['itemAsc', 'itemAsc'],
    ['itemDesc', 'itemDesc'],
    ['latestTransitionAsc', 'latestTransitionAsc'],
    ['latestTransitionDesc', 'latestTransitionDesc'],
    ['', 'latestTransitionDesc'],
    ['lotNoSideways', 'latestTransitionDesc'],
  ] as const)('정렬값 %s를 계약 enum 안에서 %s로 읽는다', (raw, expected) => {
    expect(readLotFilters(paramsOf(`sort=${raw}`))).toMatchObject({ sort: expected });
  });

  /* 탭 통합(2026-12-08) — 「LOT 상태 변경」 탭의 기간 조건을 옮겨 왔다. 처음 값은 비어 있다. */
  it('최종 변경일 기간을 주소에서 읽고, 없으면 비워 둔다', () => {
    expect(readLotFilters(paramsOf('changedFrom=2026-12-01&changedTo=2026-12-08'))).toMatchObject({
      changedFrom: '2026-12-01',
      changedTo: '2026-12-08',
    });
    expect(readLotFilters(paramsOf(''))).toMatchObject({ changedFrom: '', changedTo: '' });
  });
});

describe('readLotPage', () => {
  it.each([
    ['3', 3],
    ['0', 1],
    ['-1', 1],
    ['1.5', 1],
    ['abc', 1],
    ['9007199254740992', 1],
  ])('쪽 %s를 %i로 읽는다', (raw, expected) => {
    expect(readLotPage(paramsOf(`page=${raw}`))).toBe(expected);
  });
});

describe('readSelectedLotId', () => {
  it.each([
    ['404', 404],
    ['0', null],
    ['-1', null],
    ['1.5', null],
    ['abc', null],
    ['9007199254740992', null],
  ])('LOT 식별자 %s를 %s로 읽는다', (raw, expected) => {
    expect(readSelectedLotId(paramsOf(`lot=${raw}`))).toBe(expected);
  });
});

describe('toAppliedLotSearchParams', () => {
  it('LOT 조건과 페이지만 교체하고 다른 주소 상태를 보존한다', () => {
    const current = paramsOf('lotType=OLD&page=8&extra=keep');
    const filters = {
      lotType: 'TYPE_B',
      q: 'SAMPLE-LOT',
      item: '101',
      status: 'STATUS_B',
      warehouse: '202',
      location: '303',
      sort: 'itemAsc' as const,
      changedFrom: '2026-12-01',
      changedTo: '2026-12-08',
    };
    const next = toAppliedLotSearchParams(current, filters, 5);
    expect(Object.fromEntries(next)).toEqual({
      lotType: 'TYPE_B',
      page: '5',
      extra: 'keep',
      changedFrom: '2026-12-01',
      changedTo: '2026-12-08',
      q: 'SAMPLE-LOT',
      item: '101',
      status: 'STATUS_B',
      warehouse: '202',
      location: '303',
      sort: 'itemAsc',
    });
  });
  it('LOT 적용값을 바꾸면 이전 선택 LOT을 제거한다', () => {
    const next = toAppliedLotSearchParams(
      paramsOf('lot=404'),
      { ...EMPTY_LOT_FILTERS, q: 'NEW' },
      1,
    );
    expect(next.has('lot')).toBe(false);
  });
  it('빈 조건과 첫 페이지는 해당 URL 키를 만들지 않는다', () => {
    const next = toAppliedLotSearchParams(
      paramsOf(
        'lotType=OLD&q=OLD&item=101&status=OLD&warehouse=202&location=303&sort=itemAsc&page=9&changedFrom=2026-12-01&changedTo=2026-12-08&extra=keep',
      ),
      EMPTY_LOT_FILTERS,
      1,
    );
    for (const key of [
      'lotType',
      'q',
      'item',
      'status',
      'warehouse',
      'location',
      'sort',
      'page',
      'changedFrom',
      'changedTo',
    ]) {
      expect(next.has(key)).toBe(false);
    }
    expect(next.get('extra')).toBe('keep');
  });
});

describe('withSelectedLot', () => {
  it('다른 주소 상태를 보존하고 선택 LOT만 추가한다', () => {
    const next = withSelectedLot(paramsOf('q=SAMPLE&page=2'), 404);
    expect(Object.fromEntries(next)).toEqual({ q: 'SAMPLE', page: '2', lot: '404' });
  });
  it.each([null, 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])(
    '유효한 선택이 아닌 값(%s)은 선택 키를 제거한다',
    (lotId) => {
      expect(withSelectedLot(paramsOf('lot=404&q=SAMPLE'), lotId).has('lot')).toBe(false);
    },
  );

  it('입력 URLSearchParams를 직접 변경하지 않는다', () => {
    const current = paramsOf('q=SAMPLE&lot=404');
    toAppliedLotSearchParams(current, EMPTY_LOT_FILTERS, 1);
    withSelectedLot(current, null);
    expect(current.toString()).toBe('q=SAMPLE&lot=404');
  });
});

/* 피처 018 FR-017 — 「남은 수량 있는 것만」은 끌 때만 주소에 적는다(켬이 기본). */
describe('반제품 「남은 수량 있는 것만」 주소(피처 018)', () => {
  it('US1-2 켬(기본)은 주소에 적지 않고, 반제품에서 끄면 wipRemaining=false, 다시 읽으면 끔', () => {
    const on = toAppliedLotSearchParams(
      new URLSearchParams(),
      { ...EMPTY_LOT_FILTERS, lotType: 'WIP' },
      1,
    );
    expect(on.has('wipRemaining')).toBe(false);
    expect(readLotFilters(on).wipRemainingOnly).toBeUndefined();

    const off = toAppliedLotSearchParams(
      new URLSearchParams(),
      { ...EMPTY_LOT_FILTERS, lotType: 'WIP', wipRemainingOnly: false },
      1,
    );
    expect(off.get('wipRemaining')).toBe('false');
    expect(readLotFilters(off).wipRemainingOnly).toBe(false);
  });

  it('US1-3 반제품이 아닌 유형이면 끈 값이 있어도 주소에 적지 않는다', () => {
    const next = toAppliedLotSearchParams(
      new URLSearchParams('wipRemaining=false'),
      { ...EMPTY_LOT_FILTERS, lotType: 'MATERIAL', wipRemainingOnly: false },
      1,
    );
    expect(next.has('wipRemaining')).toBe(false);
  });
});
