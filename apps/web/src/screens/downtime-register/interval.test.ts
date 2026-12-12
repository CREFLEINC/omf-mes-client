import { describe, expect, it } from 'vitest';

import {
  EMPTY_INTERVAL,
  findOverlaps,
  hasIntervalError,
  intervalMinutes,
  readInterval,
  readTimeField,
  toTimeFieldDraft,
  validateInterval,
  type IntervalDraft,
} from './interval';

const draft = (overrides: Partial<IntervalDraft> = {}): IntervalDraft => ({
  ...EMPTY_INTERVAL,
  startedAt: { date: '2026-08-11', time: '14:20' },
  endedAt: { date: '2026-08-11', time: '15:07' },
  ...overrides,
});

const NOW = new Date('2026-08-11T16:00:00+07:00');

describe('readTimeField', () => {
  it('날짜와 시각 두 칸을 공장 시각(+07:00) 한 순간으로 읽는다', () => {
    const at = readTimeField({ date: '2026-08-11', time: '14:20' });

    expect(at?.toISOString()).toBe('2026-08-11T07:20:00.000Z');
  });

  it('없는 날짜·시각은 읽지 않는다', () => {
    expect(readTimeField({ date: '2026-02-30', time: '10:00' })).toBeNull();
    expect(readTimeField({ date: '2026-08-11', time: '25:00' })).toBeNull();
  });

  it('한쪽 칸이 비어 있으면 읽지 않는다', () => {
    expect(readTimeField({ date: '2026-08-11', time: '' })).toBeNull();
    expect(readTimeField({ date: '', time: '14:20' })).toBeNull();
  });

  it('없는 날짜는 다른 달로 넘기지 않고 거절한다', () => {
    expect(readTimeField({ date: '2026-02-30', time: '09:00' })).toBeNull();
  });
});

describe('readInterval', () => {
  it('「아직 진행 중」이면 끝 칸에 글자가 남아 있어도 읽지 않는다', () => {
    const moments = readInterval(draft({ stillOngoing: true }));

    expect(moments.started).not.toBeNull();
    expect(moments.ended).toBeNull();
  });
});

describe('validateInterval', () => {
  it('시작이 덜 채워져도 **끝 칸의 문제를 함께** 말한다', () => {
    const errors = validateInterval(
      draft({
        startedAt: { date: '2026-08-11', time: '' },
        endedAt: { date: '2026-08-11', time: '' },
      }),
      NOW,
    );

    expect(errors.startedAt).toBe('incomplete');
    expect(errors.endedAt).toBe('incomplete');
  });

  it('시작 칸도 「덜 친 것」과 「안 친 것」을 가른다', () => {
    expect(
      validateInterval(draft({ startedAt: { date: '2026-08-11', time: '' } }), NOW).startedAt,
    ).toBe('incomplete');

    expect(validateInterval(draft({ startedAt: { date: '', time: '' } }), NOW).startedAt).toBe(
      'required',
    );
  });

  it('시작이 비어 있으면 필수로 잡는다', () => {
    const errors = validateInterval(draft({ startedAt: { date: '', time: '' } }), NOW);

    expect(errors.startedAt).toBe('required');
  });

  it('미래 시각은 거절한다', () => {
    const errors = validateInterval(
      draft({ startedAt: { date: '2026-08-11', time: '17:00' } }),
      NOW,
    );

    expect(errors.startedAt).toBe('future');
  });

  it('끝이 시작보다 앞서면 **두 칸에 함께** 표시한다', () => {
    const errors = validateInterval(draft({ endedAt: { date: '2026-08-11', time: '13:00' } }), NOW);

    expect(errors.startedAt).toBe('order');
    expect(errors.endedAt).toBe('order');
    expect(hasIntervalError(errors)).toBe(true);
  });

  it('끝이 없어도 정상이다 — 진행 중은 오류가 아니다', () => {
    const errors = validateInterval(draft({ stillOngoing: true }), NOW);

    expect(hasIntervalError(errors)).toBe(false);
  });

  it('끝 칸에 손을 댔는데 읽히지 않으면 잡는다 — 「비었는가」가 아니라 「읽히는가」다', () => {
    expect(
      validateInterval(draft({ endedAt: { date: '2026-08-11', time: '' } }), NOW).endedAt,
    ).toBe('incomplete');

    expect(
      validateInterval(draft({ endedAt: { date: '2026-02-30', time: '15:00' } }), NOW).endedAt,
    ).toBe('incomplete');

    expect(
      validateInterval(draft({ endedAt: { date: '2026-08-11', time: '25:00' } }), NOW).endedAt,
    ).toBe('incomplete');
  });

  it('「아직 진행 중」이면 끝 칸에 무엇이 남아 있든 잡지 않는다', () => {
    const errors = validateInterval(
      draft({ endedAt: { date: '2026-02-30', time: '15:00' }, stillOngoing: true }),
      NOW,
    );

    expect(hasIntervalError(errors)).toBe(false);
  });

  it('미래 판정의 여유는 시계의 틱 간격만큼이다 — 그보다 넓히지 않는다', () => {
    const oneMinuteAhead = draft({
      startedAt: { date: '2026-08-11', time: '16:01' },
      endedAt: { date: '', time: '' },
      stillOngoing: true,
    });

    expect(validateInterval(oneMinuteAhead, NOW).startedAt).toBe('future');

    const tickedAtFortyFive = new Date('2026-08-11T16:00:45+07:00');
    const justNow = draft({
      startedAt: { date: '2026-08-11', time: '16:01' },
      endedAt: { date: '', time: '' },
      stillOngoing: true,
    });

    expect(validateInterval(justNow, tickedAtFortyFive).startedAt).toBeNull();
  });
});

describe('intervalMinutes', () => {
  it('끝이 있으면 분으로 잰다', () => {
    expect(intervalMinutes(readInterval(draft()))).toBe(47);
  });

  it('진행 중이면 **0이 아니라 산출 불가**다', () => {
    expect(intervalMinutes(readInterval(draft({ stillOngoing: true })))).toBeNull();
  });

  it('아직 시작을 찍지 않았으면 「진행 중」이 아니다', () => {
    const untouched = readInterval(draft({ startedAt: { date: '', time: '' } }));

    expect(untouched.started).toBeNull();
    expect(intervalMinutes(untouched)).toBeNull();
  });
});

describe('toTimeFieldDraft', () => {
  it('한 자리 수를 두 자리로 채워 브라우저 입력이 읽는 모양으로 낸다', () => {
    expect(toTimeFieldDraft(new Date('2026-01-05T09:07:00+07:00'))).toEqual({
      date: '2026-01-05',
      time: '09:07',
    });
  });
});

describe('findOverlaps', () => {
  const existing = [
    { startedAt: '2026-08-11T13:05:00+07:00', endedAt: '2026-08-11T13:20:00+07:00' },
    { startedAt: '2026-08-11T09:40:00+07:00', endedAt: '2026-08-11T10:30:00+07:00' },
  ];

  it('구간이 겹치면 그 건들을 낸다 — 막지는 않는다', () => {
    const moments = readInterval(
      draft({
        startedAt: { date: '2026-08-11', time: '13:10' },
        endedAt: { date: '2026-08-11', time: '13:30' },
      }),
    );

    expect(findOverlaps(existing, moments)).toHaveLength(1);
  });

  it('경계가 맞닿은 것은 겹침이 아니다', () => {
    const moments = readInterval(
      draft({
        startedAt: { date: '2026-08-11', time: '13:20' },
        endedAt: { date: '2026-08-11', time: '13:40' },
      }),
    );

    expect(findOverlaps(existing, moments)).toHaveLength(0);
  });

  it('끝이 없는 새 구간은 이후의 모든 구간과 겹친다', () => {
    const moments = readInterval(
      draft({ startedAt: { date: '2026-08-11', time: '09:00' }, stillOngoing: true }),
    );

    expect(findOverlaps(existing, moments)).toHaveLength(2);
  });

  it('열려 있는 기존 구간은 그 뒤 어느 구간과도 겹친다', () => {
    const moments = readInterval(
      draft({
        startedAt: { date: '2026-08-11', time: '20:00' },
        endedAt: { date: '2026-08-11', time: '20:10' },
      }),
    );

    expect(
      findOverlaps([{ startedAt: '2026-08-11T19:00:00+07:00', endedAt: null }], moments),
    ).toHaveLength(1);
  });

  it('시작을 읽을 수 없으면 아무것도 겹치지 않는다', () => {
    expect(findOverlaps(existing, { started: null, ended: null })).toHaveLength(0);
  });
});
