import { describe, expect, it } from 'vitest';

import { addCycle, emptyRecordDraft, toRecordBody, validateRecord } from './calibration-record';

describe('addCycle — 날짜 + 검교정 주기', () => {
  it('일 · 주는 날수로 더한다', () => {
    expect(addCycle('2026-12-30', 3, 'DAY')).toBe('2027-01-02');
    expect(addCycle('2026-12-09', 2, 'WEEK')).toBe('2026-12-23');
  });

  it('개월 · 년은 달력으로 더하고 없는 날은 그달 말일로 맞춘다', () => {
    expect(addCycle('2026-03-10', 3, 'MONTH')).toBe('2026-06-10');
    expect(addCycle('2026-01-31', 1, 'MONTH')).toBe('2026-02-28');
    expect(addCycle('2028-02-29', 1, 'YEAR')).toBe('2029-02-28');
  });

  it('주기를 모르면 비운다', () => {
    expect(addCycle('2026-03-10', null, 'MONTH')).toBe('');
    expect(addCycle('2026-03-10', 3, null)).toBe('');
    expect(addCycle('2026-03-10', 3, 'HOUR')).toBe('');
    expect(addCycle('', 3, 'MONTH')).toBe('');
  });
});

describe('validateRecord', () => {
  it('검교정일 · 구분 · 결과는 필수다', () => {
    const errors = validateRecord({ ...emptyRecordDraft(''), historyTypeCode: '' });

    expect(Object.keys(errors).sort()).toEqual(['historyTypeCode', 'performedOn', 'resultCode']);
  });

  it('차기 예정일이 검교정일보다 빠르면 막는다', () => {
    const errors = validateRecord({
      ...emptyRecordDraft('2026-03-10'),
      resultCode: 'PASS',
      nextDueOn: '2026-03-09',
    });

    expect(errors.nextDueOn).toBeDefined();
  });
});

describe('toRecordBody', () => {
  it('점검이면 기관 · 성적서 · 차기 예정일을 싣지 않는다', () => {
    const body = toRecordBody(1, {
      ...emptyRecordDraft('2026-03-10'),
      historyTypeCode: 'CHECK',
      resultCode: 'PASS',
      agencyName: '사내',
      certificateNo: 'C-1',
      nextDueOn: '2026-06-10',
    });

    expect(body).toEqual({
      equipmentId: 1,
      historyTypeCode: 'CHECK',
      performedOn: '2026-03-10',
      resultCode: 'PASS',
      blocksUse: false,
    });
  });

  it('빈칸 · 공백은 보내지 않는다', () => {
    const body = toRecordBody(1, {
      ...emptyRecordDraft('2026-03-10'),
      resultCode: 'PASS',
      agencyName: '  ',
      remarks: ' 메모 ',
    });

    expect(body).not.toHaveProperty('agencyName');
    expect(body.remarks).toBe('메모');
  });
});
