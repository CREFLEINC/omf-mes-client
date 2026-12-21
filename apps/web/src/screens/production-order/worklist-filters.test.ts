import { describe, expect, it } from 'vitest';

import {
  DEFAULT_WORKLIST_FILTERS,
  processPath,
  readWorklistFilters,
  toWorklistSearchParams,
} from './worklist-filters';

describe('작업함 주소 조건', () => {
  it('빈 주소는 기본 조건(전체, 1쪽, 50건)이고 기본값은 주소에 쓰지 않는다', () => {
    expect(readWorklistFilters(new URLSearchParams())).toEqual(DEFAULT_WORKLIST_FILTERS);
    expect(readWorklistFilters(new URLSearchParams()).state).toBe('ALL');
    expect(toWorklistSearchParams(DEFAULT_WORKLIST_FILTERS).toString()).toBe('');
  });

  it('바뀐 조건만 주소에 남기고 잘못된 값은 버린다', () => {
    const params = toWorklistSearchParams({
      ...DEFAULT_WORKLIST_FILTERS,
      state: 'RELEASE_PENDING',
      page: 2,
      size: 20,
    });
    expect(params.toString()).toBe('state=RELEASE_PENDING&page=2&size=20');
    expect(
      readWorklistFilters(new URLSearchParams('state=X&size=7&page=-1&plannedFrom=bad')),
    ).toEqual(DEFAULT_WORKLIST_FILTERS);
  });

  it('품목코드 정렬은 주소에 남고 모르는 정렬 값은 기본 수신순으로 읽는다', () => {
    const params = toWorklistSearchParams({ ...DEFAULT_WORKLIST_FILTERS, order: 'itemCodeDesc' });
    expect(params.toString()).toBe('order=itemCodeDesc');
    expect(readWorklistFilters(params).order).toBe('itemCodeDesc');
    expect(readWorklistFilters(new URLSearchParams('order=toString')).order).toBe('received');
  });

  it('기간은 계획 시작일 — 옛 주소의 납기 기간은 읽지 않는다(사용자 지시 2026-12-02)', () => {
    const params = toWorklistSearchParams({
      ...DEFAULT_WORKLIST_FILTERS,
      plannedFrom: '2026-12-01',
      plannedTo: '2026-12-31',
    });
    expect(params.toString()).toBe('plannedFrom=2026-12-01&plannedTo=2026-12-31');
    expect(readWorklistFilters(params)).toMatchObject({
      plannedFrom: '2026-12-01',
      plannedTo: '2026-12-31',
    });
    expect(readWorklistFilters(new URLSearchParams('dueFrom=2026-10-01&dueTo=2026-10-31'))).toEqual(
      DEFAULT_WORKLIST_FILTERS,
    );
  });

  it('옛 주소의 autoPlan 값도 받는다(옛 W-02-04 주소, 저장해 둔 조건)', () => {
    const stateOf = (query: string) => readWorklistFilters(new URLSearchParams(query)).state;
    expect(stateOf('autoPlan=DONE')).toBe('RELEASE_PENDING');
    expect(stateOf('autoPlan=NEEDS_REVIEW')).toBe('ACTION_REQUIRED');
    expect(stateOf('autoPlan=ALL')).toBe('ALL');
    expect(stateOf('autoPlan=X')).toBe('ALL');
    expect(stateOf('state=ALL&autoPlan=DONE')).toBe('ALL');
  });

  it.each(['BEFORE_PLAN', 'RELEASED', 'CANCELLED'] as const)(
    '%s 상태를 주소에 보존한다',
    (state) => {
      const params = toWorklistSearchParams({ ...DEFAULT_WORKLIST_FILTERS, state });
      expect(readWorklistFilters(params).state).toBe(state);
    },
  );

  it('처리 화면 주소는 업무 번호를 쓴다', () => {
    expect(processPath('UIR-PO-001')).toBe('/production/production-orders/UIR-PO-001');
  });
});
