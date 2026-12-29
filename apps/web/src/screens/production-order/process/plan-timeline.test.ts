import type { LineSchedulePlan } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import type { PlanShift } from './plan-shifts';
import { HOUR, ticksOf, timeOfSeconds, timelineOf } from './plan-timeline';

const day: PlanShift = {
  id: 1,
  plantId: 1,
  code: 'DAY',
  name: 'DAY',
  startTime: '06:00:00',
  endTime: '18:00:00',
  crossesMidnight: false,
  processTypeCode: null,
};

const at = (time: string, date = '2026-12-30') => `${date}T${time}:00+07:00`;

const plan = (patch: Partial<LineSchedulePlan>): LineSchedulePlan => ({
  productionPlanId: 1,
  planNo: 'PP-1',
  itemId: 1,
  planDate: '2026-12-30',
  plannedShiftId: 1,
  lineSequenceNo: 1,
  progressCode: 'NOT_STARTED',
  isStale: false,
  remainingQty: 600,
  plannedStartAt: at('07:00'),
  plannedEndAt: at('09:46'),
  setupMinutes: 60,
  expectedSetupStartAt: at('06:10'),
  expectedStartAt: at('07:10'),
  expectedEndAt: at('10:02'),
  delayMinutes: 16,
  exceedsShift: false,
  ...patch,
});

const timeline = (plans: (LineSchedulePlan | undefined)[]) => timelineOf(plans, '2026-12-30', day)!;

const barTexts = (plans: LineSchedulePlan[]) =>
  timeline(plans).rows.map((row) =>
    row.bars.map(
      (bar) => `${bar.lane} ${bar.kind} ${timeOfSeconds(bar.from)}~${timeOfSeconds(bar.to)}`,
    ),
  );

describe('시간 축', () => {
  it('교대 시작에서 시작하고 교대 종료 뒤 한 시간까지 보인다', () => {
    const { from, to, shiftEnd } = timeline([plan({})]);
    expect([from, to, shiftEnd!].map(timeOfSeconds)).toEqual(['06:00', '19:00', '18:00']);
  });

  it('전날 끝난 실적은 축을 늘리지 않고 날짜로 알린다', () => {
    const result = timeline([
      plan({
        progressCode: 'FINISHED',
        expectedSetupStartAt: null,
        expectedStartAt: at('09:08', '2026-12-29'),
        expectedEndAt: at('09:14', '2026-12-29'),
      }),
    ]);
    expect(timeOfSeconds(result.from)).toBe('06:00');
    expect((result.to - result.from) / HOUR).toBe(13);
    expect(result.rows[0]!.outside).toEqual([
      { lane: 'expected', side: 'before', date: '2026-12-29', progress: 'FINISHED' },
    ]);
  });

  it('교대를 넘기면 끝나는 시각까지 축을 늘리되 교대 길이만큼까지만 늘린다', () => {
    const over = (expectedEndAt: string) =>
      timeline([plan({ expectedEndAt, exceedsShift: true })]).to;
    expect(timeOfSeconds(over(at('02:36', '2026-12-31')))).toBe('03:00');
    expect(over(at('02:36', '2027-01-03')) - over(at('02:36', '2026-12-31'))).toBe(3 * HOUR);
  });

  it('교대 정보가 없으면 계획 시각을 기준으로 잡고, 시각도 없으면 그리지 않는다', () => {
    const { from, shiftEnd } = timelineOf([plan({})], '2026-12-30', undefined)!;
    expect(timeOfSeconds(from)).toBe('06:00');
    expect(shiftEnd).toBeNull();
    expect(timelineOf([undefined], '2026-12-30', undefined)).toBeNull();
  });
});

describe('막대', () => {
  it('교대 종료를 넘긴 예상만 종료 시각에서 나눈다', () => {
    const late = { expectedEndAt: at('18:16'), exceedsShift: true };
    expect(barTexts([plan(late), plan({ ...late, progressCode: 'FINISHED' })])).toEqual([
      [
        'planned setup 06:00~07:00',
        'planned planned 07:00~09:46',
        'expected setup 06:10~07:10',
        'expected expected 07:10~18:00',
        'expected over 18:00~18:16',
      ],
      [
        'planned setup 06:00~07:00',
        'planned planned 07:00~09:46',
        'expected setup 06:10~07:10',
        'expected done 07:10~18:16',
      ],
    ]);
  });

  it('저장하지 않은 계획과 예상 시각이 없는 계획은 빈 줄로 둔다', () => {
    const { rows } = timeline([
      undefined,
      plan({ plannedEndAt: null, expectedStartAt: null, expectedEndAt: null }),
    ]);
    expect(rows).toEqual([
      { bars: [], outside: [] },
      { bars: [], outside: [] },
    ]);
  });
});

describe('눈금', () => {
  const day13 = timeline([plan({})]);
  const labels = (width: number) =>
    ticksOf(day13, width).ticks.map(({ seconds }) => timeOfSeconds(seconds).slice(0, 2));

  it('폭이 좁으면 눈금을 줄이고 교대 종료 글자와 겹치는 눈금은 뺀다', () => {
    expect(labels(1300)).toHaveLength(12);
    expect(labels(400)).toEqual(['06', '08', '10', '12', '14']);
    expect(ticksOf(day13, 1300).endLabelBefore).toBe(false);
    expect(ticksOf(day13, 400).endLabelBefore).toBe(true);
  });

  it('자정 눈금은 날짜가 바뀐 것으로 표시한다', () => {
    const night = timeline([
      plan({ expectedEndAt: at('02:36', '2026-12-31'), exceedsShift: true }),
    ]);
    const newDays = ticksOf(night, 1300).ticks.filter((tick) => tick.newDay);
    expect(newDays.map(({ seconds }) => timeOfSeconds(seconds))).toEqual(['00:00']);
  });
});
