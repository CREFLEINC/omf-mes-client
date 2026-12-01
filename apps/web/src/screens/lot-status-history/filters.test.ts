import { describe, expect, it, vi } from 'vitest';

import {
  EMPTY_HISTORY_FILTERS,
  EMPTY_LOT_FILTERS,
  readHistoryFilters,
  readHistoryPage,
  readLotFilters,
  readLotPage,
  readMode,
  readSelectedLotId,
  toAppliedHistorySearchParams,
  toAppliedLotSearchParams,
  toModeSearchParams,
  withSelectedLot,
} from './filters';

const paramsOf = (search: string): URLSearchParams => new URLSearchParams(search);

describe('readMode', () => {
  it.each([
    ['mode=history', 'history'],
    ['', 'lot'],
    ['mode=lot', 'lot'],
    ['mode=unknown', 'lot'],
  ] as const)('%s를 $expected 모드로 정규화한다', (search, expected) => {
    expect(readMode(paramsOf(search))).toBe(expected);
  });
});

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
});

describe('page readers', () => {
  it.each([
    ['3', '7', 3, 7],
    ['0', '0', 1, 1],
    ['-1', '-1', 1, 1],
    ['1.5', '1.5', 1, 1],
    ['abc', 'abc', 1, 1],
    ['9007199254740992', '9007199254740992', 1, 1],
  ])('LOT %s, 이력 %s 페이지를 각각 %i, %i로 읽는다', (lot, history, lotPage, historyPage) => {
    const params = paramsOf(`page=${lot}&historyPage=${history}`);
    expect(readLotPage(params)).toBe(lotPage);
    expect(readHistoryPage(params)).toBe(historyPage);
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

describe('readHistoryFilters', () => {
  it.each([
    [
      'from=2026-08-01&to=2026-08-07&actor=505&historyLot=606',
      { from: '2026-08-01', to: '2026-08-07', actor: '505', lot: '606' },
    ],
  ])('기간·행위자·LOT 조건을 주소에서 읽는다', (search, expected) => {
    expect(readHistoryFilters(paramsOf(search))).toEqual(expected);
  });
  it('기간이 주소에 없으면 시작일 · 종료일 모두 오늘이다(2026-11-02)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 2, 9, 30));
    try {
      expect(readHistoryFilters(paramsOf(''))).toEqual({
        ...EMPTY_HISTORY_FILTERS,
        from: '2026-11-02',
        to: '2026-11-02',
      });
    } finally {
      vi.useRealTimers();
    }
  });
  it.each(['0', '-1', '1.5', 'abc'])('식별자가 아닌 값(%s)은 행위자로 받지 않는다', (raw) => {
    expect(readHistoryFilters(paramsOf(`actor=${raw}`))).toMatchObject({ actor: '' });
  });

  it.each(['SAMPLE-LOT-001', 'LOT/2026-A', '0'])(
    'LOT 번호 %s는 숫자 식별자로 해석하지 않고 원문을 보존한다',
    (lotNo) => {
      expect(readHistoryFilters(paramsOf(`historyLot=${encodeURIComponent(lotNo)}`)).lot).toBe(
        lotNo,
      );
    },
  );
});

describe('toModeSearchParams', () => {
  it('모드를 바꿔도 두 모드의 적용 조건과 페이지를 보존하고 선택 LOT만 제거한다', () => {
    const current = paramsOf(
      'lotType=TYPE_A&page=2&from=2026-08-01&to=2026-08-07&historyPage=3&lot=404',
    );
    const next = toModeSearchParams(current, 'history');
    expect(Object.fromEntries(next)).toEqual({
      lotType: 'TYPE_A',
      page: '2',
      from: '2026-08-01',
      to: '2026-08-07',
      historyPage: '3',
      mode: 'history',
    });
  });
  it('기본 LOT 모드는 mode 키를 남기지 않는다', () => {
    expect(toModeSearchParams(paramsOf('mode=history'), 'lot').has('mode')).toBe(false);
  });
});

describe('toAppliedLotSearchParams', () => {
  it('LOT 조건과 페이지만 교체하고 이력 상태를 보존한다', () => {
    const current = paramsOf(
      'mode=history&lotType=OLD&page=8&from=2026-08-01&to=2026-08-07&actor=505&historyLot=606&historyPage=4&extra=keep',
    );
    const filters = {
      lotType: 'TYPE_B',
      q: 'SAMPLE-LOT',
      item: '101',
      status: 'STATUS_B',
      warehouse: '202',
      location: '303',
      sort: 'itemAsc' as const,
    };
    const next = toAppliedLotSearchParams(current, filters, 5);
    expect(Object.fromEntries(next)).toEqual({
      mode: 'history',
      lotType: 'TYPE_B',
      page: '5',
      from: '2026-08-01',
      to: '2026-08-07',
      actor: '505',
      historyLot: '606',
      historyPage: '4',
      extra: 'keep',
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
        'lotType=OLD&q=OLD&item=101&status=OLD&warehouse=202&location=303&sort=itemAsc&page=9&historyPage=4',
      ),
      EMPTY_LOT_FILTERS,
      1,
    );
    for (const key of ['lotType', 'q', 'item', 'status', 'warehouse', 'location', 'sort', 'page']) {
      expect(next.has(key)).toBe(false);
    }
    expect(next.get('historyPage')).toBe('4');
  });
});

describe('toAppliedHistorySearchParams', () => {
  it('이력 조건과 페이지만 교체하고 LOT 상태를 보존한다', () => {
    const current = paramsOf(
      'lotType=TYPE_A&q=SAMPLE&page=3&lot=404&from=OLD&to=OLD&actor=1&historyLot=2&historyPage=9&extra=keep',
    );
    const next = toAppliedHistorySearchParams(
      current,
      { from: '2026-08-01', to: '2026-08-07', actor: '505', lot: '606' },
      4,
    );
    expect(Object.fromEntries(next)).toEqual({
      lotType: 'TYPE_A',
      q: 'SAMPLE',
      page: '3',
      lot: '404',
      from: '2026-08-01',
      to: '2026-08-07',
      actor: '505',
      historyLot: '606',
      historyPage: '4',
      extra: 'keep',
    });
  });
  it('빈 조건과 첫 페이지는 해당 URL 키를 만들지 않는다', () => {
    const next = toAppliedHistorySearchParams(
      paramsOf('from=OLD&to=OLD&actor=1&historyLot=2&historyPage=9&page=3'),
      EMPTY_HISTORY_FILTERS,
      1,
    );
    for (const key of ['from', 'to', 'actor', 'historyLot', 'historyPage']) {
      expect(next.has(key)).toBe(false);
    }
    expect(next.get('page')).toBe('3');
  });
});

describe('withSelectedLot', () => {
  it('다른 주소 상태를 보존하고 선택 LOT만 추가한다', () => {
    const next = withSelectedLot(paramsOf('mode=history&q=SAMPLE&historyPage=2'), 404);
    expect(Object.fromEntries(next)).toEqual({
      mode: 'history',
      q: 'SAMPLE',
      historyPage: '2',
      lot: '404',
    });
  });
  it.each([null, 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])(
    '유효한 선택이 아닌 값(%s)은 선택 키를 제거한다',
    (lotId) => {
      expect(withSelectedLot(paramsOf('lot=404&q=SAMPLE'), lotId).has('lot')).toBe(false);
    },
  );

  it('입력 URLSearchParams를 직접 변경하지 않는다', () => {
    const current = paramsOf('mode=history&lot=404');
    toModeSearchParams(current, 'lot');
    toAppliedLotSearchParams(current, EMPTY_LOT_FILTERS, 1);
    toAppliedHistorySearchParams(current, EMPTY_HISTORY_FILTERS, 1);
    withSelectedLot(current, null);
    expect(current.toString()).toBe('mode=history&lot=404');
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
