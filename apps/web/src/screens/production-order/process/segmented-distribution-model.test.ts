import { describe, expect, it } from 'vitest';
import { availableFromTag } from './distribution-summary';
import type { LinePlan } from './line-day-plans';
import type { PlanShift } from './plan-shifts';
import {
  ALL_SHIFTS,
  baseCycle,
  bottleneckCycle,
  distributionCells,
  segmentCycleQty,
  expandSegment,
  isRestDay,
  previewSegments,
  type DistributionSegment,
  type DistributionTarget,
  type LineContext,
  type PreviewContext,
  expectedEndKey,
} from './segmented-distribution-model';
const targets: DistributionTarget[] = [
  {
    id: 'A',
    label: 'ERP W/O A / 품목 A',
    unit: 'EA',
    pending: 120,
    lines: [
      { id: 1, code: 'L1', name: '라인 1' },
      { id: 2, code: 'L2', name: '라인 2' },
    ],
  },
  {
    id: 'B',
    label: 'ERP W/O B / 품목 B',
    unit: 'KG',
    pending: 20.5,
    lines: [{ id: 2, code: 'L2', name: '라인 2' }],
  },
];
const other = (patch: Partial<LinePlan> = {}): LinePlan => ({
  date: '2026-12-02',
  lineId: '1',
  shiftId: '36',
  by: 'PD-900',
  itemId: 100,
  itemCode: 'ITEM-9',
  quantity: 100,
  planId: 900,
  sequenceNo: 1,
  setupMinutes: null,
  productionSeconds: 3600,
  ...patch,
});
const segment = (patch: Partial<DistributionSegment> = {}): DistributionSegment => ({
  id: '1',
  owner: 'A',
  start: '2026-11-02',
  end: '2026-11-04',
  lineId: '1',
  shiftId: '',
  mode: 'equal',
  quantity: '10',
  daily: {},
  ...patch,
});
describe('ERP W/O별 다중 구간 분배', () => {
  it('정수 균등 배분은 나머지를 앞 날짜에 배정하며 총수량을 보존한다', () =>
    expect(expandSegment(segment()).map((row) => row.quantity)).toEqual(['4', '3', '3']));
  it('소수 수량은 입력 자릿수로 배분한다', () =>
    expect(expandSegment(segment({ quantity: '1.0' })).map((row) => row.quantity)).toEqual([
      '1',
      '0',
      '0',
    ]));
  it('서로 다른 ERP W/O의 기간·라인·날짜별 수량과 단위를 독립적으로 처리한다', () => {
    const result = previewSegments(
      targets,
      [
        segment({ quantity: '100' }),
        segment({
          id: '2',
          owner: 'A',
          lineId: '2',
          start: '2026-11-05',
          end: '2026-11-06',
          mode: 'daily',
          daily: { '2026-11-05': '5', '2026-11-06': '15' },
        }),
        segment({
          id: '3',
          owner: 'B',
          lineId: '2',
          start: '2026-11-03',
          end: '2026-11-03',
          quantity: '20.5',
        }),
      ],
      [],
    );
    expect(result.orders.map((order) => [order.added, order.pending])).toEqual([
      [120, 0],
      [20.5, 0],
    ]);
    expect(result.drafts.find((row) => row.owner === 'B')).toMatchObject({
      planDate: '2026-11-03',
      plannedLineId: '2',
      plannedQty: '20.5',
    });
  });
  it('ERP W/O별 구간 합계가 편성 대기를 넘으면 전체 미리보기를 거부한다', () =>
    expect(() =>
      previewSegments(
        targets,
        [segment({ quantity: '100' }), segment({ id: '2', lineId: '2', quantity: '21' })],
        [],
      ),
    ).toThrow('초과'));
  describe('표준 C/T가 없으면 빈 칸부터 채운다', () => {
    it('이 화면의 계획이 있는 날보다 빈 날을 먼저 채운다', () => {
      const result = previewSegments(
        targets,
        [segment()],
        [
          {
            owner: 'A',
            planDate: '2026-11-02',
            plannedLineId: '1',
            plannedShiftId: '',
            plannedQty: '5',
          },
        ],
      );
      expect(result.drafts.map((row) => [row.planDate, row.plannedQty])).toEqual([
        ['2026-11-03', '5'],
        ['2026-11-04', '5'],
      ]);
    });
    it('다른 ERP W/O 계획이 있는 날도 뒤로 미루고, 다른 라인의 계획은 보지 않는다', () => {
      const taken = [
        other({ date: '2026-11-03', shiftId: '' }),
        other({ date: '2026-11-02', shiftId: '', lineId: '2' }),
      ];
      const result = previewSegments(targets, [segment()], [], undefined, undefined, taken);
      expect(result.drafts.map((row) => row.planDate)).toEqual(['2026-11-02', '2026-11-04']);
    });
    it('라인을 정하지 않은 계획은 자리를 차지하지 않는다', () => {
      const result = previewSegments(
        targets,
        [segment()],
        [
          {
            owner: 'A',
            planDate: '2026-11-02',
            plannedLineId: '',
            plannedShiftId: '',
            plannedQty: '5',
          },
        ],
      );
      expect(result.drafts.map((row) => row.planDate)).toEqual([
        '2026-11-02',
        '2026-11-03',
        '2026-11-04',
      ]);
    });
    it('분배 조건끼리 같은 라인이면 뒤 조건은 남은 날로 가고, 남은 날이 없으면 같은 날 계획에 더한다', () => {
      const result = previewSegments(
        targets,
        [
          segment({ end: '2026-11-03', lineId: '2', quantity: '20' }),
          segment({ id: '2', owner: 'B', lineId: '2', quantity: '20.5' }),
        ],
        [],
      );
      expect(result.drafts.map((row) => [row.owner, row.planDate])).toEqual([
        ['A', '2026-11-02'],
        ['A', '2026-11-03'],
        ['B', '2026-11-04'],
      ]);
      const together = previewSegments(
        targets,
        [segment({ quantity: '30' }), segment({ id: '2', start: '2026-11-03', quantity: '1' })],
        [],
      );
      expect(together.drafts.map((row) => [row.planDate, row.plannedQty])).toEqual([
        ['2026-11-02', '10'],
        ['2026-11-03', '11'],
        ['2026-11-04', '10'],
      ]);
    });
    it('일별 직접 입력은 계획 있는 날에도 넣을 수 있고, 0이면 만들지 않는다', () => {
      const existing = [
        {
          owner: 'A',
          planDate: '2026-11-03',
          plannedLineId: '1',
          plannedShiftId: '',
          plannedQty: '5',
        },
      ];
      const daily = (qty: string) =>
        segment({
          mode: 'daily',
          daily: { '2026-11-02': '1', '2026-11-03': qty, '2026-11-04': '2' },
        });
      expect(
        previewSegments(targets, [daily('1')], existing).drafts.map((row) => row.planDate),
      ).toEqual(['2026-11-02', '2026-11-03', '2026-11-04']);
      expect(
        previewSegments(targets, [daily('0')], existing).drafts.map((row) => row.planDate),
      ).toEqual(['2026-11-02', '2026-11-04']);
    });
  });
  describe('교대 단위 분배', () => {
    const shift = (id: number, name: string, startTime: string, endTime: string): PlanShift => ({
      id,
      plantId: 1,
      code: name,
      name,
      startTime,
      endTime,
      crossesMidnight: endTime < startTime,
      processTypeCode: null,
    });
    const day = shift(41, '주간', '08:00:00', '20:00:00');
    const night = shift(42, '야간', '20:00:00', '08:00:00');
    const shifted = targets.map((target) => ({ ...target, shifts: [day, night] }));
    it('같은 교대에 계획이 있는 날과 교대가 빈 옛 계획의 날보다 빈 날을 먼저 채운다', () => {
      const result = previewSegments(
        shifted,
        [segment({ shiftId: '41', end: '2026-11-05', quantity: '4' })],
        [
          {
            owner: 'A',
            planDate: '2026-11-02',
            plannedLineId: '1',
            plannedShiftId: '42',
            plannedQty: '1',
          },
          {
            owner: 'A',
            planDate: '2026-11-03',
            plannedLineId: '1',
            plannedShiftId: '41',
            plannedQty: '1',
          },
        ],
        undefined,
        undefined,
        [other({ date: '2026-11-04', shiftId: '' })],
      );
      expect(
        result.drafts.map((row) => [row.planDate, row.plannedShiftId, row.plannedQty]),
      ).toEqual([
        ['2026-11-02', '41', '2'],
        ['2026-11-05', '41', '2'],
      ]);
    });
    it('같은 날 같은 라인이라도 주간 · 야간 조건은 둘 다 만든다', () => {
      const result = previewSegments(
        shifted,
        [
          segment({ shiftId: '41', end: '2026-11-02', quantity: '3' }),
          segment({ id: '2', shiftId: '42', end: '2026-11-02', quantity: '2' }),
        ],
        [],
      );
      expect(result.drafts.map((row) => [row.planDate, row.plannedShiftId])).toEqual([
        ['2026-11-02', '41'],
        ['2026-11-02', '42'],
      ]);
    });
    it('교대를 고르지 않았거나 공장에 교대가 없으면 거부한다', () => {
      expect(() => previewSegments(shifted, [segment()], [])).toThrow('교대를 선택해 주세요');
      expect(() =>
        previewSegments(
          targets.map((target) => ({ ...target, shifts: [] })),
          [segment()],
          [],
        ),
      ).toThrow('공장에 교대가 없습니다');
    });
    it('표준 C/T 상한은 그 교대 시간만큼이다', () => {
      const hour = shift(43, '1시간', '08:00:00', '09:00:00');
      const result = previewSegments(
        [
          {
            ...targets[0]!,
            pending: 450,
            bottleneckCycleTimeSec: 12,
            decimalScale: 0,
            shifts: [hour],
          },
        ],
        [segment({ shiftId: '43', end: '2026-11-03', quantity: '450' })],
        [],
        new Map([
          [
            '1',
            [
              { date: '2026-11-02', statusCode: 'WORKING', capacityQty: 7200 },
              { date: '2026-11-03', statusCode: 'WORKING', capacityQty: 7200 },
            ],
          ],
        ]),
      );
      expect(result.drafts.map((row) => [row.planDate, row.plannedQty])).toEqual([
        ['2026-11-02', '300'],
        ['2026-11-03', '150'],
      ]);
    });
  });
  describe('주야간 모두 — 하루를 교대별 계획으로 나눈다(사용자 지시 2026-12-02)', () => {
    const shift = (id: number, name: string, startTime: string, endTime: string): PlanShift => ({
      id,
      plantId: 1,
      code: name,
      name,
      startTime,
      endTime,
      crossesMidnight: endTime < startTime,
      processTypeCode: null,
    });
    const night = shift(37, '야간', '20:00:00', '07:00:00');
    const day = shift(36, '주간', '07:00:00', '20:00:00');
    const plant = { ...targets[0]!, pending: 2000, decimalScale: 0, shifts: [night, day] };
    const working = (dates: string[]) =>
      new Map([['1', dates.map((date) => ({ date, statusCode: 'WORKING', capacityQty: 1440 }))]]);
    const order = (result: ReturnType<typeof previewSegments>) =>
      result.drafts
        .map((row) => [row.planDate, row.plannedShiftId, row.plannedQty])
        .sort((a, b) => `${a[0]}${a[1]}`.localeCompare(`${b[0]}${b[1]}`));

    it('표준 C/T 상한이면 날마다 주간, 야간 순으로 교대 시간 ÷ C/T 까지 채운다', () => {
      const result = previewSegments(
        [{ ...plant, bottleneckCycleTimeSec: 60 }],
        [
          segment({
            shiftId: ALL_SHIFTS,
            start: '2026-12-02',
            end: '2026-12-04',
            quantity: '2000',
          }),
        ],
        [],
        working(['2026-12-02', '2026-12-03', '2026-12-04']),
      );
      expect(order(result)).toEqual([
        ['2026-12-02', '36', '780'],
        ['2026-12-02', '37', '660'],
        ['2026-12-03', '36', '560'],
      ]);
      expect(result.shortages).toEqual([]);
    });
    it('균등 분배는 교대 칸마다 똑같이 나누고 나머지는 앞 칸부터 준다', () => {
      const result = previewSegments(
        [plant],
        [segment({ shiftId: ALL_SHIFTS, start: '2026-12-02', end: '2026-12-03', quantity: '10' })],
        [],
      );
      expect(order(result)).toEqual([
        ['2026-12-02', '36', '3'],
        ['2026-12-02', '37', '3'],
        ['2026-12-03', '36', '2'],
        ['2026-12-03', '37', '2'],
      ]);
    });
    it('표준 C/T가 없으면 같은 날 빈 교대를 먼저 채운다', () => {
      const result = previewSegments(
        [plant],
        [segment({ shiftId: ALL_SHIFTS, start: '2026-12-02', end: '2026-12-02', quantity: '4' })],
        [],
        undefined,
        undefined,
        [other({ shiftId: '37' })],
      );
      expect(order(result)).toEqual([['2026-12-02', '36', '4']]);
    });
    it('달력 칸은 교대마다 최대 수량, 다른 계획, 휴일을 보인다', () => {
      const cells = distributionCells(
        [{ ...plant, bottleneckCycleTimeSec: 60 }],
        [segment({ shiftId: ALL_SHIFTS, start: '2026-12-05', end: '2026-12-06', quantity: '1' })],
        [],
        new Map([
          [
            '1',
            [
              { date: '2026-12-05', statusCode: 'WORKING', capacityQty: 1440 },
              { date: '2026-12-06', statusCode: 'HOLIDAY', capacityQty: 0 },
            ],
          ],
        ]),
        [other({ date: '2026-12-05', shiftId: '37' })],
      );
      expect(
        cells.map((cell) => [
          cell.date,
          cell.shiftId,
          cell.capacity,
          cell.others.map((plan) => plan.by),
          cell.holiday,
        ]),
      ).toEqual([
        ['2026-12-05', '36', 780, [], false],
        ['2026-12-05', '37', 600, ['PD-900'], false],
        ['2026-12-06', '36', 0, [], true],
        ['2026-12-06', '37', 0, [], true],
      ]);
    });
  });
  it('적용한 조건은 재실행으로 중복 추가하지 않는다', () =>
    expect(() => previewSegments(targets, [segment({ applied: true })], [])).toThrow(
      '새 분배 조건',
    ));
  it.each([
    { lineId: '404' },
    { owner: '404' },
    { start: '2026-02-30' },
    { quantity: '-1' },
    { quantity: '1.0000001' },
    { mode: 'daily' as const, daily: { '2026-11-02': 'bad' } },
  ])('잘못된 조건을 거부한다: %j', (patch) =>
    expect(() => previewSegments(targets, [segment(patch)], [])).toThrow(),
  );
  it('직접 입력은 현재 기간의 날짜만 합산하며 0인 날짜는 생성하지 않는다', () => {
    const result = previewSegments(
      targets,
      [
        segment({
          mode: 'daily',
          daily: { '2026-11-02': '1', '2026-11-03': '0', '2026-11-04': '2', '2026-11-05': '1000' },
        }),
      ],
      [],
    );
    expect(result.drafts.map((row) => row.plannedQty)).toEqual(['1', '2']);
    expect(result.orders[0]?.added).toBe(3);
  });
  it('단위 소수 자릿수로 균등 배분하고 허용되지 않은 소수 입력을 거부한다', () => {
    expect(expandSegment(segment({ quantity: '1' }), 1).map((row) => row.quantity)).toEqual([
      '0.4',
      '0.3',
      '0.3',
    ]);
    expect(() => expandSegment(segment({ quantity: '1.5' }), 0)).toThrow('소수 0자리');
  });
});

describe('작업 캘린더가 정해지지 않은 일요일(사용자 지시 2026-12-02 「휴일에 값 입력을 막고」)', () => {
  const unset = new Map([
    [
      '1',
      ['2026-11-07', '2026-11-08', '2026-11-09'].map((date) => ({
        date,
        statusCode: 'UNDETERMINED',
      })),
    ],
  ]);
  const weekend = segment({ start: '2026-11-07', end: '2026-11-09', quantity: '4' });

  it('일요일은 휴일 칸이 되고 분배하지 않는다', () => {
    expect(isRestDay('2026-11-08', { date: '2026-11-08', statusCode: 'UNDETERMINED' })).toBe(true);
    expect(isRestDay('2026-11-08', { date: '2026-11-08', statusCode: 'WORKING' })).toBe(false);
    expect(isRestDay('2026-11-07', { date: '2026-11-07', statusCode: 'UNDETERMINED' })).toBe(false);
    expect(
      distributionCells(targets, [weekend], [], unset).map((cell) => [cell.date, cell.holiday]),
    ).toEqual([
      ['2026-11-07', false],
      ['2026-11-08', true],
      ['2026-11-09', false],
    ]);
    expect(
      previewSegments(targets, [weekend], [], unset).drafts.map((row) => [
        row.planDate,
        row.plannedQty,
      ]),
    ).toEqual([
      ['2026-11-07', '2'],
      ['2026-11-09', '2'],
    ]);
  });

  it('조건의 휴일 포함을 켜면 일요일에도 분배한다', () =>
    expect(
      previewSegments(targets, [{ ...weekend, includeHolidays: true }], [], unset).drafts.map(
        (row) => row.planDate,
      ),
    ).toEqual(['2026-11-07', '2026-11-08', '2026-11-09']));
});

describe('표준 C/T 자동 분배 상한', () => {
  const capped = [{ ...targets[0]!, bottleneckCycleTimeSec: 12 }];
  const calendar = new Map([
    [
      '1',
      [
        { date: '2026-11-02', statusCode: 'WORKING', capacityQty: 6 },
        { date: '2026-11-03', statusCode: 'HOLIDAY', capacityQty: 6 },
        { date: '2026-11-04', statusCode: 'WORKING', capacityQty: 6 },
        { date: '2026-11-05', statusCode: 'WORKING', capacityQty: 6 },
      ],
    ],
  ]);

  it('지정한 휴일은 휴일 포함 조건에서도 비우고, 해제한 휴일은 사용자가 고른 날짜로 채운다', () => {
    const chosen = new Map([
      [
        '1',
        calendar
          .get('1')!
          .map((day) =>
            day.date === '2026-11-02'
              ? { ...day, override: 'REST' as const }
              : day.date === '2026-11-03'
                ? { ...day, override: 'WORK' as const }
                : day,
          ),
      ],
    ]);
    const draftsOf = (includeHolidays: boolean) =>
      previewSegments(
        capped,
        [segment({ end: '2026-11-05', includeHolidays })],
        [],
        chosen,
      ).drafts.map((row) => [row.planDate, row.plannedQty, row.planDateSourceCode]);
    const expected = [
      ['2026-11-03', '6', 'USER'],
      ['2026-11-04', '4', 'SYSTEM'],
    ];
    expect(draftsOf(false)).toEqual(expected);
    expect(draftsOf(true)).toEqual(expected);
  });

  it('계획이 있는 날과 휴일을 건너 다음 근무일로 이월한다', () => {
    const result = previewSegments(
      capped,
      [segment({ end: '2026-11-05' })],
      [
        {
          owner: 'A',
          planDate: '2026-11-02',
          plannedLineId: '1',
          plannedShiftId: '',
          plannedQty: '2',
        },
      ],
      calendar,
    );
    expect(result.drafts.map((row) => [row.planDate, row.plannedQty])).toEqual([
      ['2026-11-04', '6'],
      ['2026-11-05', '4'],
    ]);
  });

  it('기간 용량을 넘으면 넣은 만큼만 펴고 못 넣은 수량과 최대 수량 합을 남긴다', () => {
    const result = previewSegments(capped, [segment({ quantity: '13' })], [], calendar);
    expect(result.drafts.map((row) => [row.planDate, row.plannedQty])).toEqual([
      ['2026-11-02', '6'],
      ['2026-11-04', '6'],
    ]);
    expect(result.shortages).toEqual([{ owner: 'A', lineId: '1', quantity: 1, capacity: 12 }]);
  });
});

describe('표준 C/T 기준 수량 — 표준 C/T 동안 N개(사용자 결정 2026-12-02)', () => {
  it('병목은 1개당 시간(표준 C/T ÷ 기준 수량)이 가장 긴 공정이고 기준 수량이 없으면 1이다', () => {
    expect(
      bottleneckCycle([
        { standardCycleTimeSec: 60, standardCycleQty: 4 },
        { standardCycleTimeSec: 20 },
      ]),
    ).toEqual({ seconds: 20, qty: 1 });
    expect(
      bottleneckCycle([
        { standardCycleTimeSec: 60, standardCycleQty: 2 },
        { standardCycleTimeSec: 20 },
      ]),
    ).toEqual({ seconds: 60, qty: 2 });
    expect(
      bottleneckCycle([{ standardCycleTimeSec: 60 }, { standardCycleTimeSec: null }]),
    ).toBeNull();
    expect(bottleneckCycle([{ standardCycleTimeSec: 60, standardCycleQty: 0 }])).toBeNull();
    expect(bottleneckCycle([])).toBeNull();
  });
  it('교대 칸 최대 수량은 교대 시간 ÷ 표준 C/T × 기준 수량이다', () => {
    const day: PlanShift = {
      id: 36,
      plantId: 1,
      code: 'D',
      name: '주간',
      startTime: '07:00:00',
      endTime: '20:00:00',
      crossesMidnight: false,
      processTypeCode: null,
    };
    const cells = distributionCells(
      [
        {
          ...targets[0]!,
          pending: 100_000,
          decimalScale: 0,
          bottleneckCycleTimeSec: 60,
          cycleQty: 7,
          shifts: [day],
        },
      ],
      [segment({ shiftId: '36', start: '2026-12-02', end: '2026-12-02' })],
      [],
      new Map([['1', [{ date: '2026-12-02', statusCode: 'WORKING', capacityQty: 1440 }]]]),
    );
    expect(cells.map((cell) => cell.capacity)).toEqual([5460]);
  });
  it('이번 분배에서 고친 기준 수량이 대상의 기준 수량보다 앞선다(캐비티 하나가 막힌 때)', () => {
    const target = {
      ...targets[0]!,
      pending: 100_000,
      decimalScale: 0,
      bottleneckCycleTimeSec: 60,
      cycleQty: 4,
    };
    const calendar = new Map([
      ['1', [{ date: '2026-12-02', statusCode: 'WORKING', capacityQty: 1440 }]],
    ]);
    const capacity = (cycleQty?: string) =>
      distributionCells(
        [target],
        [
          segment({
            start: '2026-12-02',
            end: '2026-12-02',
            ...(cycleQty === undefined ? {} : { cycleQty }),
          }),
        ],
        [],
        calendar,
      )[0]?.capacity;
    expect(capacity()).toBe(5760);
    expect(capacity('3')).toBe(4320);
    expect(segmentCycleQty(4, { cycleQty: '' })).toBe(4);
    expect(segmentCycleQty(4, { cycleQty: '0' })).toBeNull();
    expect(segmentCycleQty(4, { cycleQty: 'x' })).toBeNull();
  });
});

describe('교대 휴식 · 생산 전환 · 사용 캐비티(서버 #1215 ~ #1222, 사용자 2026-12-02)', () => {
  const day: PlanShift = {
    id: 36,
    plantId: 1,
    code: 'D',
    name: '주간',
    startTime: '07:00:00',
    endTime: '20:00:00',
    crossesMidnight: false,
    processTypeCode: null,
  };
  const night: PlanShift = {
    ...day,
    id: 37,
    code: 'N',
    name: '야간',
    startTime: '20:00:00',
    endTime: '07:00:00',
    crossesMidnight: true,
  };
  const plant: DistributionTarget = {
    ...targets[0]!,
    itemId: 100,
    pending: 100_000,
    decimalScale: 0,
    cycleOperations: [{ seconds: 60, moldRequired: true }],
    shifts: [day, night],
  };
  const calendar = (dates: string[]) =>
    new Map([
      [
        '1',
        dates.map((date) => ({
          date,
          statusCode: 'WORKING',
          capacityQty: 1280,
          shifts: [
            { shiftId: 36, availableSeconds: 42_000, capacityQty: 700 },
            { shiftId: 37, availableSeconds: 34_800, capacityQty: 580 },
          ],
        })),
      ],
    ]);
  const changeovers = new Map([
    [
      100,
      {
        moldId: 9,
        cavityCount: 4,
        activeCavityCount: 3,
        moldChangeSeconds: 1800,
        purgeSeconds: 900,
      },
    ],
    [
      200,
      {
        moldId: 8,
        cavityCount: 2,
        activeCavityCount: 2,
        moldChangeSeconds: 600,
        purgeSeconds: 300,
      },
    ],
  ]);
  const context = (lastPlanBefore: LineContext['lastPlanBefore'] = null): PreviewContext => ({
    lines: new Map([['1', { changeovers, lastPlanBefore }]]),
  });
  const row = segment({
    shiftId: ALL_SHIFTS,
    start: '2026-12-02',
    end: '2026-12-03',
    quantity: '100000',
  });

  it('칸 최대 수량은 휴식을 뺀 교대 가동 시간과 라인 기본 금형의 사용 캐비티로 센다', () => {
    const cells = distributionCells(
      [plant],
      [row],
      [],
      calendar(['2026-12-02', '2026-12-03']),
      undefined,
      context({ planDate: '2026-12-01', shiftId: '37', itemId: 100, moldId: 9 }),
    );
    expect(cells.map((cell) => [cell.date, cell.shiftId, cell.capacity, cell.changeover])).toEqual([
      ['2026-12-02', '36', 2100, undefined],
      ['2026-12-02', '37', 1740, undefined],
      ['2026-12-03', '36', 2100, undefined],
      ['2026-12-03', '37', 1740, undefined],
    ]);
  });
  it('라인에 앞 계획이 없으면 첫 칸에서 금형 교체와 퍼징을 모두 뺀다', () => {
    const result = previewSegments(
      [plant],
      [{ ...row, quantity: '3000' }],
      [],
      calendar(['2026-12-02', '2026-12-03']),
      undefined,
      undefined,
      context(),
    );
    expect(
      result.drafts.map((draft) => [draft.planDate, draft.plannedShiftId, draft.plannedQty]),
    ).toEqual([
      ['2026-12-02', '36', '1965'],
      ['2026-12-02', '37', '1035'],
    ]);
    expect(result.cells.slice(0, 2).map((cell) => [cell.capacity, cell.changeover])).toEqual([
      [1965, { purge: true, moldChange: true, seconds: 2700 }],
      [1740, undefined],
    ]);
  });
  it('기간 직전 계획이 다른 품목이면 첫 칸에서 금형 교체와 퍼징을 빼고, 이어 채운 칸은 빼지 않는다', () => {
    const result = previewSegments(
      [plant],
      [{ ...row, quantity: '3000' }],
      [],
      calendar(['2026-12-02', '2026-12-03']),
      undefined,
      undefined,
      context({ planDate: '2026-12-01', shiftId: '37', itemId: 200, moldId: 8 }),
    );
    expect(
      result.drafts.map((draft) => [draft.planDate, draft.plannedShiftId, draft.plannedQty]),
    ).toEqual([
      ['2026-12-02', '36', '1965'],
      ['2026-12-02', '37', '1035'],
    ]);
    expect(result.cells.slice(0, 2).map((cell) => [cell.capacity, cell.changeover])).toEqual([
      [1965, { purge: true, moldChange: true, seconds: 2700 }],
      [1740, undefined],
    ]);
  });
  describe('한 교대에 여러 계획', () => {
    const before = { planDate: '2026-12-01', shiftId: '37', itemId: 100, moldId: 9 };
    const daySlot = (
      others: LinePlan[],
      {
        lastPlanBefore = before,
        expectedStopPct = 0,
        ...rest
      }: Partial<LineContext> & {
        expectedEnds?: PreviewContext['expectedEnds'];
      } = {},
    ) => {
      const { expectedEnds } = rest;
      return distributionCells(
        [plant],
        [{ ...row, end: '2026-12-02', shiftId: '36' }],
        [],
        calendar(['2026-12-02']),
        others,
        {
          lines: new Map([['1', { changeovers, lastPlanBefore, expectedStopPct }]]),
          ...(expectedEnds === undefined ? {} : { expectedEnds }),
        },
      )[0];
    };

    it('같은 품목 계획이 있으면 그 생산 시간만 뺀다', () => {
      expect(daySlot([other()])).toMatchObject({ capacity: 1920 });
    });
    it('다른 품목 계획이 있으면 그 계획의 전환 · 생산 시간과 내 전환 시간을 함께 뺀다', () => {
      expect(daySlot([other({ itemId: 200 })])).toMatchObject({
        capacity: 1740,
        changeover: { purge: true, moldChange: true, seconds: 2700 },
      });
    });
    it('다른 계획에 사람이 정한 준비 시간이 있으면 자동 값 대신 그 값을 뺀다', () => {
      expect(daySlot([other({ itemId: 200, setupMinutes: 30 })])).toMatchObject({ capacity: 1695 });
      expect(daySlot([other({ itemId: 200, setupMinutes: 0 })])).toMatchObject({ capacity: 1785 });
    });
    it('예상 중단 비율만큼 다른 계획의 생산 시간을 늘리고 내 최대 수량을 줄인다', () => {
      expect(daySlot([], { expectedStopPct: 10 })).toMatchObject({ capacity: 1890 });
      expect(daySlot([other()], { expectedStopPct: 10 })).toMatchObject({ capacity: 1710 });
    });
    describe('앞 교대의 계획이 밀려 넘어온 칸', () => {
      const start = Date.parse('2026-12-02T07:00:00Z') / 1000;
      const endsAt = (hours: number, byPlan: ReadonlyMap<number, number> = new Map()) => ({
        bySlot: new Map([[expectedEndKey('2026-12-01', '1', '37'), start + hours * 3600]]),
        byPlan,
      });
      it('앞 계획이 끝나는 시각을 알리고 그만큼 최대 수량을 줄인다', () => {
        expect(daySlot([], { expectedEnds: endsAt(6) })).toMatchObject({
          capacity: 1020,
          busyUntil: start + 6 * 3600,
        });
        expect(daySlot([], { expectedEnds: endsAt(30) })).toMatchObject({
          capacity: 0,
          busyUntil: start + 30 * 3600,
        });
      });
      it('같은 칸의 계획까지 밀리면 그 계획이 끝나는 시각을 알린다', () => {
        const plan = other({ planId: 77 });
        expect(
          daySlot([plan], { expectedEnds: endsAt(6, new Map([[77, start + 7 * 3600]])) }),
        ).toMatchObject({ busyUntil: start + 7 * 3600 });
      });
      it('끝나는 시각을 월일과 시분으로 적는다', () => {
        expect(availableFromTag(Date.parse('2026-12-31T03:02:40Z') / 1000)).toEqual({
          label: '12.31 03:02부터 생산 가능',
          hint: '앞 계획이 12.31 03:02에 끝납니다.',
        });
      });
      it('앞 계획이 교대 시작 전에 끝나면 알리지 않는다', () => {
        expect(daySlot([], { expectedEnds: endsAt(0) })?.busyUntil).toBeUndefined();
        expect(daySlot([])?.busyUntil).toBeUndefined();
      });
    });
    it('생산 시간을 모르는 계획이 있으면 자동으로 채우지 않는다', () => {
      expect(daySlot([other({ productionSeconds: null })])).toMatchObject({ capacity: 0 });
    });
  });
  describe('라인이 멈췄다가 다시 도는 칸의 퍼징', () => {
    const weekend = (dates: string[]) =>
      new Map([
        [
          '1',
          calendar(dates)
            .get('1')!
            .map((item) => ({
              ...item,
              statusCode: ['2026-12-05', '2026-12-06'].includes(item.date) ? 'HOLIDAY' : 'WORKING',
            })),
        ],
      ]);
    const sameItem = (planDate: string, shiftId: string) => ({
      planDate,
      shiftId,
      itemId: 100,
      moldId: 9,
    });
    const purgeOnly = { purge: true, moldChange: false, seconds: 900 };
    const cellsOf = (
      patch: Partial<DistributionSegment>,
      dates: string[],
      lastPlanBefore: LineContext['lastPlanBefore'],
    ) =>
      previewSegments(
        [plant],
        [{ ...row, ...patch }],
        [],
        weekend(dates),
        undefined,
        undefined,
        context(lastPlanBefore),
      ).cells.map((cell) => [cell.date, cell.shiftId, cell.capacity, cell.changeover]);

    it('앞 교대 칸까지 같은 품목을 생산했으면 빼지 않는다', () => {
      expect(
        cellsOf(
          { start: '2026-12-07', end: '2026-12-07' },
          ['2026-12-07'],
          sameItem('2026-12-06', '37'),
        ),
      ).toEqual([
        ['2026-12-07', '36', 2100, undefined],
        ['2026-12-07', '37', 1740, undefined],
      ]);
    });
    it('앞 계획과 사이에 빈 교대가 있으면 품목이 같아도 퍼징을 빼고, 금형 교체는 빼지 않는다', () => {
      expect(
        cellsOf(
          { start: '2026-12-07', end: '2026-12-07' },
          ['2026-12-07'],
          sameItem('2026-12-06', '36'),
        ),
      ).toEqual([
        ['2026-12-07', '36', 2055, purgeOnly],
        ['2026-12-07', '37', 1740, undefined],
      ]);
    });
    it('쉬는 날을 건너뛴 다음 첫 칸에서 퍼징을 뺀다', () => {
      expect(
        cellsOf(
          { start: '2026-12-04', end: '2026-12-07' },
          ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'],
          sameItem('2026-12-03', '37'),
        ).filter(([date]) => date === '2026-12-04' || date === '2026-12-07'),
      ).toEqual([
        ['2026-12-04', '36', 2100, undefined],
        ['2026-12-04', '37', 1740, undefined],
        ['2026-12-07', '36', 2055, purgeOnly],
        ['2026-12-07', '37', 1740, undefined],
      ]);
    });
    it('분배가 닿지 않은 빈 칸은 이어서 생산한다고 보고, 쉬는 날 다음 첫 칸에만 퍼징을 보인다', () => {
      expect(
        cellsOf(
          { start: '2026-12-04', end: '2026-12-07', quantity: '100' },
          ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'],
          sameItem('2026-12-03', '37'),
        ).filter(([date]) => date === '2026-12-04' || date === '2026-12-07'),
      ).toEqual([
        ['2026-12-04', '36', 2100, undefined],
        ['2026-12-04', '37', 1740, undefined],
        ['2026-12-07', '36', 2055, purgeOnly],
        ['2026-12-07', '37', 1740, undefined],
      ]);
    });
    it('퍼징을 뺀 칸은 그만큼 덜 채우고 나머지를 다음 칸으로 넘긴다', () => {
      const result = previewSegments(
        [plant],
        [{ ...row, start: '2026-12-07', end: '2026-12-07', quantity: '3000' }],
        [],
        weekend(['2026-12-07']),
        undefined,
        undefined,
        context(sameItem('2026-12-03', '37')),
      );
      expect(
        result.drafts.map((draft) => [draft.planDate, draft.plannedShiftId, draft.plannedQty]),
      ).toEqual([
        ['2026-12-07', '36', '2055'],
        ['2026-12-07', '37', '945'],
      ]);
    });
    it('주간만 분배하면 밤마다 멈추므로 둘째 날부터 날마다 퍼징을 뺀다', () => {
      expect(
        cellsOf(
          { start: '2026-12-02', end: '2026-12-04', shiftId: '36' },
          ['2026-12-02', '2026-12-03', '2026-12-04'],
          sameItem('2026-12-01', '37'),
        ),
      ).toEqual([
        ['2026-12-02', '36', 2100, undefined],
        ['2026-12-03', '36', 2055, purgeOnly],
        ['2026-12-04', '36', 2055, purgeOnly],
      ]);
    });
    it('시간이 겹치는 다른 공정 교대가 공장에 있어도 앞 교대가 끝난 시각으로 이어짐을 본다', () => {
      const assemblyDay: PlanShift = { ...day, id: 38, code: 'AD', name: '조립 주간' };
      const assemblyNight: PlanShift = {
        ...night,
        id: 39,
        code: 'AN',
        name: '조립 야간',
        startTime: '21:00:00',
        endTime: '08:00:00',
      };
      const cells = previewSegments(
        [
          {
            ...plant,
            shifts: [
              day,
              night,
              { ...assemblyDay, startTime: '08:00:00', endTime: '21:00:00' },
              assemblyNight,
            ],
          },
        ],
        [{ ...row, start: '2026-12-02', end: '2026-12-03', shiftId: '36' }],
        [],
        weekend(['2026-12-02', '2026-12-03']),
        undefined,
        undefined,
        context(sameItem('2026-12-01', '37')),
      ).cells.map((cell) => [cell.date, cell.shiftId, cell.capacity, cell.changeover]);
      expect(cells).toEqual([
        ['2026-12-02', '36', 2100, undefined],
        ['2026-12-03', '36', 2055, purgeOnly],
      ]);
    });
    it('쉬는 날에도 생산했으면 그날 첫 칸에서만 빼고 다음 날은 빼지 않는다', () => {
      expect(
        cellsOf(
          { start: '2026-12-06', end: '2026-12-07', includeHolidays: true },
          ['2026-12-06', '2026-12-07'],
          sameItem('2026-12-03', '37'),
        ),
      ).toEqual([
        ['2026-12-06', '36', 2055, purgeOnly],
        ['2026-12-06', '37', 1740, undefined],
        ['2026-12-07', '36', 2100, undefined],
        ['2026-12-07', '37', 1740, undefined],
      ]);
    });
    it('멈췄다 도는 칸에서 품목도 바뀌면 퍼징은 한 번만 빼고 금형 교체를 더한다', () => {
      expect(
        cellsOf({ start: '2026-12-07', end: '2026-12-07' }, ['2026-12-07'], {
          planDate: '2026-12-04',
          shiftId: '37',
          itemId: 200,
          moldId: 8,
        })[0],
      ).toEqual(['2026-12-07', '36', 1965, { purge: true, moldChange: true, seconds: 2700 }]);
    });
    it('퍼징 시간을 0으로 고치면 멈췄다 도는 칸에서도 빼지 않는다', () => {
      expect(
        cellsOf(
          { start: '2026-12-07', end: '2026-12-07', purgeMinutes: '0' },
          ['2026-12-07'],
          sameItem('2026-12-03', '37'),
        )[0],
      ).toEqual(['2026-12-07', '36', 2100, undefined]);
    });
  });
  it('조건 줄에서 고친 금형 교체 · 퍼징 시간을 이번 분배에만 쓴다 — 0 이면 빼지 않는다', () => {
    const cellOf = (patch: Partial<DistributionSegment>) =>
      distributionCells(
        [plant],
        [{ ...row, ...patch }],
        [],
        calendar(['2026-12-02']),
        undefined,
        context({ planDate: '2026-12-01', shiftId: '37', itemId: 200, moldId: 8 }),
      )[0];
    expect(cellOf({ moldChangeMinutes: '40' })).toMatchObject({
      capacity: 1935,
      changeover: { purge: true, moldChange: true, seconds: 3300 },
    });
    expect(cellOf({ moldChangeMinutes: '0', purgeMinutes: '0' })).toMatchObject({ capacity: 2100 });
    expect(cellOf({ moldChangeMinutes: '0', purgeMinutes: '0' })?.changeover).toBeUndefined();
    expect(cellOf({ purgeMinutes: '1500' })?.capacity).toBe(1965);
    expect(() =>
      previewSegments(
        [plant],
        [{ ...row, purgeMinutes: '1500' }],
        [],
        calendar(['2026-12-02']),
        undefined,
        undefined,
        context({ planDate: '2026-12-01', shiftId: '37', itemId: 200, moldId: 8 }),
      ),
    ).toThrow('금형 교체와 퍼징 시간은 0~1440 사이의 정수(분)로 입력해 주세요.');
  });
  it('설비 · 금형 연결이 없는 품목도 조건 줄에 적은 퍼징 시간을 뺀다', () => {
    const empty = {
      changeovers: new Map(),
      lastPlanBefore: { planDate: '2026-12-01', shiftId: '37', itemId: 200, moldId: 8 },
    };
    const cells = distributionCells(
      [plant],
      [{ ...row, purgeMinutes: '20' }],
      [],
      calendar(['2026-12-02']),
      undefined,
      { lines: new Map([[row.id, empty]]) },
    );
    expect(cells[0]).toMatchObject({
      capacity: 680,
      changeover: { purge: true, moldChange: false, seconds: 1200 },
    });
  });
  it('이번 분배에서 고친 기준 수량이 금형 사용 캐비티보다 앞선다', () => {
    const cells = distributionCells(
      [plant],
      [{ ...row, cycleQty: '2' }],
      [],
      calendar(['2026-12-02']).set('1', calendar(['2026-12-02']).get('1')!),
      undefined,
      context({ planDate: '2026-12-01', shiftId: '37', itemId: 100, moldId: 9 }),
    );
    expect(cells[0]?.capacity).toBe(1400);
  });
  it('금형이 필요 없는 공정이 병목이면 기준 수량은 1이다', () => {
    expect(
      baseCycle(
        {
          cycleOperations: [
            { seconds: 60, moldRequired: true },
            { seconds: 30, moldRequired: false },
          ],
        },
        4,
      ),
    ).toEqual({ seconds: 30, qty: 1 });
    expect(
      baseCycle(
        {
          cycleOperations: [
            { seconds: 60, moldRequired: true },
            { seconds: 10, moldRequired: false },
          ],
        },
        4,
      ),
    ).toEqual({ seconds: 60, qty: 4 });
  });
});
