import { describe, expect, it } from 'vitest';

import {
  basisPosition,
  centeringShift,
  dayLabel,
  toTimelineAxis,
  toTimelineBar,
  toTimelinePills,
} from './timeline-model';

const DAYS = ['2026-08-01', '2026-08-02', '2026-08-03', '2026-08-04'];
const axis = toTimelineAxis(DAYS);
if (axis === null) throw new Error('축을 만들지 못했습니다.');

const at = (value: string): number => Date.parse(value);

describe('toTimelineAxis', () => {
  it('축은 공장 시각의 첫날 0시에서 마지막 날 끝까지다', () => {
    expect(axis.startMs).toBe(at('2026-08-01T00:00:00+07:00'));
    expect(axis.endMs).toBe(at('2026-08-05T00:00:00+07:00'));
  });

  it('날이 없으면 축도 없다', () => {
    expect(toTimelineAxis([])).toBeNull();
  });
});

describe('toTimelineBar', () => {
  const row = (overrides: Partial<Parameters<typeof toTimelineBar>[0]> = {}) => ({
    plannedStartAt: '2026-08-02T00:00:00+07:00',
    plannedEndAt: '2026-08-03T00:00:00+07:00',
    delay: 'onTime' as const,
    ...overrides,
  });
  const BASIS = at('2026-08-03T12:00:00+07:00');

  it('계획 구간을 축 폭에 대한 비율로 놓는다', () => {
    expect(toTimelineBar(row(), axis, BASIS)).toEqual({
      plan: { left: 25, width: 25 },
      late: null,
    });
  });

  it('UTC 로 온 시각도 같은 자리에 놓는다', () => {
    const utc = row({
      plannedStartAt: '2026-08-01T17:00:00.000Z',
      plannedEndAt: '2026-08-02T17:00:00.000Z',
    });

    expect(toTimelineBar(utc, axis, BASIS)?.plan).toEqual({ left: 25, width: 25 });
  });

  it('지연이면 계획 종료부터 기준 시각까지를 지연 구간으로 잇는다', () => {
    expect(toTimelineBar(row({ delay: 'delayed' }), axis, BASIS)?.late).toEqual({
      left: 50,
      width: 12.5,
    });
  });

  it('⛔ 계획 종료가 지났어도 지연 판정이 아니면 지연 구간을 그리지 않는다', () => {
    expect(toTimelineBar(row({ delay: 'onTime' }), axis, BASIS)?.late).toBeNull();
    expect(toTimelineBar(row({ delay: 'unknown' }), axis, BASIS)?.late).toBeNull();
  });

  it('축 밖으로 나간 부분은 잘라 낸다', () => {
    const long = row({
      plannedStartAt: '2026-07-30T00:00:00+07:00',
      plannedEndAt: '2026-08-09T00:00:00+07:00',
    });

    expect(toTimelineBar(long, axis, BASIS)?.plan).toEqual({ left: 0, width: 100 });
  });

  it('지연 구간도 축 끝에서 멈춘다', () => {
    const late = toTimelineBar(row({ delay: 'delayed' }), axis, at('2026-08-20T00:00:00+07:00'));

    expect(late?.late).toEqual({ left: 50, width: 50 });
  });

  it('계획 종료를 모르면 시작 자리만 표시한다 — 폭이 0 이다', () => {
    expect(toTimelineBar(row({ plannedEndAt: undefined }), axis, BASIS)?.plan).toEqual({
      left: 25,
      width: 0,
    });
  });

  it.each([
    ['계획 시작을 모르면', { plannedStartAt: undefined }],
    ['읽을 수 없는 값이면', { plannedStartAt: '어제' }],
    [
      '계획 구간이 축에 걸리지 않으면',
      { plannedStartAt: '2026-08-10T00:00:00+07:00', plannedEndAt: '2026-08-11T00:00:00+07:00' },
    ],
  ])('⛔ %s 막대가 없다', (_name, overrides) => {
    expect(toTimelineBar(row(overrides), axis, BASIS)).toBeNull();
  });
});

describe('basisPosition', () => {
  it('기준 시각의 자리를 비율로 준다', () => {
    expect(basisPosition(axis, at('2026-08-03T00:00:00+07:00'))).toBe(50);
  });

  it('⛔ 축 밖이면 선을 긋지 않는다', () => {
    expect(basisPosition(axis, at('2026-08-09T00:00:00+07:00'))).toBeNull();
    expect(basisPosition(axis, at('2026-07-09T00:00:00+07:00'))).toBeNull();
  });
});

describe('dayLabel', () => {
  it('해를 빼고 월-일만 적는다', () => {
    expect(dayLabel('2026-08-03')).toBe('08-03');
  });
});

describe('centeringShift', () => {
  it('기준선이 가운데보다 오른쪽이면 그만큼 더 굴린다', () => {
    expect(centeringShift(1300, 600, 1400)).toBe(300);
  });

  it('기준선이 가운데보다 왼쪽이면 그만큼 되돌린다', () => {
    expect(centeringShift(800, 600, 1400)).toBe(-200);
  });

  it('이미 가운데면 굴리지 않는다', () => {
    expect(centeringShift(1000, 600, 1400)).toBe(0);
  });

  it('⛔ 붙은 칸이 넓어지면 가운데도 오른쪽으로 옮겨 간다', () => {
    expect(centeringShift(1000, 800, 1400)).toBe(-100);
  });
});

describe('toTimelinePills', () => {
  const WEEK = toTimelineAxis([
    '2026-08-01',
    '2026-08-02',
    '2026-08-03',
    '2026-08-04',
    '2026-08-05',
    '2026-08-06',
    '2026-08-07',
    '2026-08-08',
  ]);
  if (WEEK === null) throw new Error('축을 만들지 못했습니다.');

  const shift = (id: string, day: string, night = false) => ({
    id,
    plannedStartAt: `2026-08-${day}T${night ? '20' : '08'}:00:00+07:00`,
    plannedEndAt: night
      ? `2026-08-${String(Number(day) + 1).padStart(2, '0')}T08:00:00+07:00`
      : `2026-08-${day}T20:00:00+07:00`,
  });
  const idsOf = (pills: ReturnType<typeof toTimelinePills<ReturnType<typeof shift>>>) =>
    pills.map((pill) => pill.segments.map((segment) => segment.row.id));

  it('주간만 도는 날들은 밤사이 빈 시간이 있어도 한 막대로 잇는다', () => {
    const pills = toTimelinePills([shift('a', '01'), shift('b', '02'), shift('c', '03')], WEEK);

    expect(idsOf(pills)).toEqual([['a', 'b', 'c']]);
    expect(pills[0]?.span.left).toBeCloseTo((8 / 192) * 100);
    expect(pills[0]?.span.width).toBeCloseTo((60 / 192) * 100);
    expect(pills[0]?.segments.map((segment) => segment.span.width)).toEqual([40, 40, 20]);
  });

  it('⛔ 일하는 날을 하루 넘게 비우면 막대를 나눈다', () => {
    const pills = toTimelinePills([shift('a', '01'), shift('b', '03')], WEEK);

    expect(idsOf(pills)).toEqual([['a'], ['b']]);
  });

  it('사이에 낀 날이 휴일이면 한 막대로 잇고 그 구간만 빗금으로 낸다', () => {
    const pills = toTimelinePills(
      [shift('a', '01'), shift('b', '03')],
      WEEK,
      new Set(['2026-08-02']),
    );

    expect(idsOf(pills)).toEqual([['a', 'b']]);
    expect(pills[0]?.rests).toHaveLength(1);
    expect(pills[0]?.rests[0]?.left).toBeCloseTo((16 / 60) * 100);
    expect(pills[0]?.rests[0]?.width).toBeCloseTo((24 / 60) * 100);
  });

  it('휴일에 걸친 계획 시간은 빗금에서 뺀다', () => {
    const pills = toTimelinePills(
      [shift('a', '01', true), shift('b', '03')],
      WEEK,
      new Set(['2026-08-02']),
    );

    expect(pills[0]?.rests).toHaveLength(1);
    expect(pills[0]?.rests[0]?.left).toBeCloseTo((12 / 48) * 100);
    expect(pills[0]?.rests[0]?.width).toBeCloseTo((16 / 48) * 100);
  });

  it('계획 시작이 같은 W/O 는 그 구간을 똑같이 나눠 가진다', () => {
    const pills = toTimelinePills([shift('a', '01'), shift('b', '01'), shift('c', '02')], WEEK);

    expect(pills[0]?.segments.map((segment) => [segment.row.id, segment.span])).toEqual([
      ['a', { left: 0, width: 33.33333333333333 }],
      ['b', { left: 33.33333333333333, width: 33.33333333333333 }],
      ['c', { left: 66.66666666666666, width: 33.33333333333333 }],
    ]);
  });

  it('계획 시작이 없는 줄은 막대에 넣지 않고, 축 밖의 막대는 그리지 않는다', () => {
    const pills = toTimelinePills(
      [
        { id: 'x', plannedStartAt: undefined, plannedEndAt: undefined },
        { id: 'y', plannedStartAt: '2026-09-01T08:00:00+07:00', plannedEndAt: undefined },
      ],
      WEEK,
    );

    expect(pills).toEqual([]);
  });

  it('계획 종료가 없으면 폭 없는 막대 하나로 둔다', () => {
    const pills = toTimelinePills(
      [{ id: 'z', plannedStartAt: '2026-08-02T00:00:00+07:00', plannedEndAt: undefined }],
      WEEK,
    );

    expect(pills).toEqual([
      {
        span: { left: 12.5, width: 0 },
        segments: [{ row: expect.objectContaining({ id: 'z' }), span: { left: 0, width: 100 } }],
        rests: [],
      },
    ]);
  });
});
