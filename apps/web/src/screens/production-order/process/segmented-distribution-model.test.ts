import { describe, expect, it } from 'vitest';
import { takenLineShifts } from './line-day-plans';
import type { PlanShift } from './plan-shifts';
import {
  expandSegment,
  previewSegments,
  type DistributionSegment,
  type DistributionTarget,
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
    expect(result.totals.map((row) => row.unit)).toContain('KG');
  });
  it('ERP W/O별 구간 합계가 편성 대기를 넘으면 전체 미리보기를 거부한다', () =>
    expect(() =>
      previewSegments(
        targets,
        [segment({ quantity: '100' }), segment({ id: '2', lineId: '2', quantity: '21' })],
        [],
      ),
    ).toThrow('초과'));
  describe('한 라인의 하루에는 계획 하나(사용자 지시 2026-12-02)', () => {
    it('이 화면의 계획이 있는 날은 균등 배분이 건너뛰고 건너뛴 날을 알린다', () => {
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
      expect(result.skipped).toEqual([
        { owner: 'A', date: '2026-11-02', lineId: '1', shiftId: '', by: 'ERP W/O A / 품목 A' },
      ]);
      expect(result.warnings).toEqual([]);
    });
    it('다른 ERP W/O 계획이 있는 날도 건너뛰고, 다른 라인은 막지 않는다', () => {
      const taken = takenLineShifts([
        { planDate: '2026-11-03', plannedLineId: '1', plannedShiftId: '', by: 'PD-OTHER' },
        { planDate: '2026-11-02', plannedLineId: '2', plannedShiftId: '', by: 'PD-LINE2' },
      ]);
      const result = previewSegments(targets, [segment()], [], undefined, undefined, taken);
      expect(result.drafts.map((row) => row.planDate)).toEqual(['2026-11-02', '2026-11-04']);
      expect(result.skipped.map((day) => [day.date, day.by])).toEqual([['2026-11-03', 'PD-OTHER']]);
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
    it('분배 조건끼리 같은 라인이면 뒤 조건은 남은 날로 가고, 남은 날이 없으면 거부한다', () => {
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
      expect(() =>
        previewSegments(
          targets,
          [segment({ quantity: '30' }), segment({ id: '2', start: '2026-11-03', quantity: '1' })],
          [],
        ),
      ).toThrow('편성 가능한 날짜가 없습니다');
    });
    it('일별 직접 입력이 계획 있는 날에 수량을 넣으면 거부하고, 0이면 받는다', () => {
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
      expect(() => previewSegments(targets, [daily('1')], existing)).toThrow(
        '2026-11-03에는 이 생산 라인에 ERP W/O A / 품목 A 계획이 이미 있습니다',
      );
      expect(
        previewSegments(targets, [daily('0')], existing).drafts.map((row) => row.planDate),
      ).toEqual(['2026-11-02', '2026-11-04']);
    });
  });
  describe('교대 단위 — 한 라인 · 한 날 · 한 교대에 계획 하나(사용자 결정 2026-12-02)', () => {
    const shift = (id: number, name: string, startTime: string, endTime: string): PlanShift => ({
      id,
      plantId: 1,
      code: name,
      name,
      startTime,
      endTime,
      crossesMidnight: endTime < startTime,
    });
    const day = shift(41, '주간', '08:00:00', '20:00:00');
    const night = shift(42, '야간', '20:00:00', '08:00:00');
    const shifted = targets.map((target) => ({ ...target, shifts: [day, night] }));
    it('같은 교대가 찬 날과 교대가 빈 옛 계획의 날은 건너뛰고, 다른 교대의 계획은 막지 않는다', () => {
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
        takenLineShifts([
          { planDate: '2026-11-04', plannedLineId: '1', plannedShiftId: '', by: 'PD-OLD' },
        ]),
      );
      expect(
        result.drafts.map((row) => [row.planDate, row.plannedShiftId, row.plannedQty]),
      ).toEqual([
        ['2026-11-02', '41', '2'],
        ['2026-11-05', '41', '2'],
      ]);
      expect(result.skipped.map((skipped) => [skipped.date, skipped.by])).toEqual([
        ['2026-11-03', 'ERP W/O A / 품목 A'],
        ['2026-11-04', 'PD-OLD'],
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
      expect(() => previewSegments(shifted, [segment()], [])).toThrow('교대를 선택하세요');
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

  it('기간 용량 초과 시 미배정량을 알려준다', () => {
    expect(() => previewSegments(capped, [segment({ quantity: '13' })], [], calendar)).toThrow(
      '1 EA를 배정할 수 없습니다',
    );
  });
});
