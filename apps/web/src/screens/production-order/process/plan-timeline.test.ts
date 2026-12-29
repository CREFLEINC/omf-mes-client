import type { LineSchedulePlan } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import { breakSpansOf, setupStepsOf, type SetupStep, type TimeSpan } from './plan-setup';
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

const wholeSetup = (schedule: LineSchedulePlan | undefined) => ({
  schedule,
  setup: setupStepsOf(schedule?.setupMinutes, true, undefined),
});

const timeline = (plans: (LineSchedulePlan | undefined)[]) =>
  timelineOf(plans.map(wholeSetup), '2026-12-30', day, [])!;

const textsOf = (row: { bars: { lane: string; kind: string; from: number; to: number }[] }) =>
  row.bars.map(
    (bar) => `${bar.lane} ${bar.kind} ${timeOfSeconds(bar.from)}~${timeOfSeconds(bar.to)}`,
  );

const barTexts = (plans: LineSchedulePlan[]) => timeline(plans).rows.map(textsOf);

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
    const { from, shiftEnd } = timelineOf([wholeSetup(plan({}))], '2026-12-30', undefined, [])!;
    expect(timeOfSeconds(from)).toBe('06:00');
    expect(shiftEnd).toBeNull();
    expect(timelineOf([wholeSetup(undefined)], '2026-12-30', undefined, [])).toBeNull();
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
      { bars: [], outside: [], restSeconds: null },
      { bars: [], outside: [], restSeconds: null },
    ]);
  });
});

describe('준비 시간 나누기', () => {
  const changeover = { moldChangeSeconds: 3600, purgeSeconds: 1800 };
  const kinds = (steps: SetupStep[]) => steps.map(({ kind, seconds }) => `${kind} ${seconds / 60}`);

  it('자동 준비 시간은 합계에 맞춰 금형 교체와 퍼징으로 나눈다', () => {
    expect(kinds(setupStepsOf(90, false, changeover))).toEqual(['mold 60', 'purge 30']);
    expect(kinds(setupStepsOf(30, false, changeover))).toEqual(['purge 30']);
    expect(kinds(setupStepsOf(60, false, { ...changeover, purgeSeconds: 0 }))).toEqual(['mold 60']);
    expect(setupStepsOf(0, false, changeover)).toEqual([]);
    expect(setupStepsOf(null, false, changeover)).toEqual([]);
  });

  it('직접 입력했거나 합계가 맞지 않으면 나누지 않는다', () => {
    expect(kinds(setupStepsOf(90, true, changeover))).toEqual(['setup 90']);
    expect(kinds(setupStepsOf(45, false, changeover))).toEqual(['setup 45']);
    expect(kinds(setupStepsOf(90, false, undefined))).toEqual(['setup 90']);
  });
});

describe('휴식', () => {
  const assembly = (patch: Partial<PlanShift>): PlanShift => ({
    ...day,
    processTypeCode: 'ASSEMBLY',
    startTime: '08:00:00',
    endTime: '20:00:00',
    ...patch,
  });
  const dayShift = assembly({
    breaks: [
      { breakName: '오전', startTime: '10:00:00', endTime: '10:30:00' },
      { breakName: '점심', startTime: '12:00:00', endTime: '13:00:00' },
    ],
  });
  const nightShift = assembly({
    id: 2,
    startTime: '20:00:00',
    endTime: '08:00:00',
    crossesMidnight: true,
    breaks: [{ breakName: '야식', startTime: '00:00:00', endTime: '01:00:00' }],
  });
  const injection = { ...day, id: 3, processTypeCode: 'MACHINING', breaks: dayShift.breaks! };
  const breaksOf = (isClosed: (date: string) => boolean = () => false) =>
    breakSpansOf('2026-12-30', dayShift, [dayShift, nightShift, injection], isClosed);
  const dayText = ({ from, to }: TimeSpan) =>
    `${new Date(from * 1000).toISOString().slice(8, 16)}~${timeOfSeconds(to)}`;

  it('같은 공정 유형의 교대만 보고, 자정을 넘긴 휴식은 다음 날로, 휴일은 뺀다', () => {
    const texts = breaksOf((date) => date === '2026-12-31').map(dayText);
    expect(texts.filter((text) => text.startsWith('30') || text.startsWith('31'))).toEqual([
      '30T00:00~01:00',
      '30T10:00~10:30',
      '30T12:00~13:00',
      '31T00:00~01:00',
    ]);
  });

  it('준비와 생산 막대를 휴식에서 끊고 예상 구간의 휴식 시간을 더한다', () => {
    const entry = {
      schedule: plan({
        setupMinutes: 90,
        plannedStartAt: at('10:00'),
        plannedEndAt: at('13:30'),
        expectedSetupStartAt: at('09:30'),
        expectedStartAt: at('11:30'),
        expectedEndAt: at('14:00'),
      }),
      setup: setupStepsOf(90, false, { moldChangeSeconds: 3600, purgeSeconds: 1800 }),
    };
    const { rows } = timelineOf([entry], '2026-12-30', dayShift, breaksOf())!;
    expect(textsOf(rows[0]!)).toEqual([
      'planned mold 08:30~09:30',
      'planned purge 09:30~10:00',
      'planned rest 10:00~10:30',
      'planned planned 10:30~12:00',
      'planned rest 12:00~13:00',
      'planned planned 13:00~13:30',
      'expected mold 09:30~10:00',
      'expected rest 10:00~10:30',
      'expected mold 10:30~11:00',
      'expected purge 11:00~11:30',
      'expected expected 11:30~12:00',
      'expected rest 12:00~13:00',
      'expected expected 13:00~14:00',
    ]);
    expect(rows[0]!.restSeconds).toBe(90 * 60);
  });

  it('계획 준비 시간이 휴식에 걸리면 그만큼 앞에서 시작하고, 완료한 실적은 끊지 않는다', () => {
    const entry = {
      schedule: plan({
        progressCode: 'FINISHED',
        setupMinutes: 90,
        plannedStartAt: at('11:00'),
        plannedEndAt: at('12:00'),
        expectedSetupStartAt: null,
        expectedStartAt: at('09:00'),
        expectedEndAt: at('11:00'),
      }),
      setup: setupStepsOf(90, true, undefined),
    };
    const { rows } = timelineOf([entry], '2026-12-30', dayShift, breaksOf())!;
    expect(textsOf(rows[0]!)).toEqual([
      'planned setup 09:00~10:00',
      'planned rest 10:00~10:30',
      'planned setup 10:30~11:00',
      'planned planned 11:00~12:00',
      'expected done 09:00~11:00',
    ]);
    expect(rows[0]!.restSeconds).toBeNull();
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
