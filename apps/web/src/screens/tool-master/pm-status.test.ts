import { describe, expect, it } from 'vitest';

import { judgePm, type PmTarget } from './pm-status';

const make = (overrides: Partial<PmTarget> = {}): PmTarget => ({
  pmTriggerTypeCode: 'BOTH',
  pmDue: false,
  ...overrides,
});

describe('judgePm', () => {
  it('`pmDue` 가 오지 않으면 「판정 없음」이지 「도래 전」이 아니다', () => {
    const judged = judgePm(make({ pmDue: undefined }));

    expect(judged.status).toBe('unknown');
    expect(judged.status).not.toBe('beforeDue');
  });

  it('`pmDue` 가 거짓이면 「도래 전」이다', () => {
    expect(judgePm(make({ pmDue: false }))).toEqual({ status: 'beforeDue', axis: null });
  });

  it('판정 기준이 NONE 이면 「대상 아님」이다', () => {
    expect(judgePm(make({ pmTriggerTypeCode: 'NONE', pmDue: false }))).toEqual({
      status: 'notRequired',
      axis: null,
    });
    expect(judgePm(make({ pmTriggerTypeCode: 'NONE', pmDue: undefined })).status).toBe(
      'notRequired',
    );
  });

  it('기준이 NONE 이어도 서버가 도래라 하면 도래로 그린다', () => {
    expect(
      judgePm(make({ pmTriggerTypeCode: 'NONE', pmDue: true, pmDueAxisCode: 'SHOT' })),
    ).toEqual({ status: 'due', axis: 'SHOT' });
  });

  it('도래한 축을 그대로 들고 온다', () => {
    expect(judgePm(make({ pmDue: true, pmDueAxisCode: 'DATE' })).axis).toBe('DATE');
  });

  it('축이 생략되면 축 없이 도래만 말한다', () => {
    expect(judgePm(make({ pmDue: true, pmDueAxisCode: undefined }))).toEqual({
      status: 'due',
      axis: null,
    });
  });

  it('네 모양이 서로 다른 값을 낸다', () => {
    const statuses = [
      judgePm(make({ pmTriggerTypeCode: 'NONE' })).status,
      judgePm(make({ pmDue: true })).status,
      judgePm(make({ pmDue: false })).status,
      judgePm(make({ pmDue: undefined })).status,
    ];

    expect(new Set(statuses).size).toBe(4);
  });
});
