import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { toWorkOrderRow } from './row-view';
import { toTimelineRuns } from './timeline-runs';
import type { WorkOrder } from './types';

const BASIS = new Date('2026-08-03T12:00:00+07:00');
const blank = messages.workOrderProgress.list.blank;

let nextId = 1;
const order = (overrides: Partial<WorkOrder> = {}) => {
  const workOrderId = nextId++;

  return toWorkOrderRow(
    {
      workOrderId,
      workOrderNo: `SYN-WO-${String(workOrderId)}`,
      productionPlanId: 31,
      routingOperationId: 901,
      processId: 31,
      itemId: 5001,
      orderQty: 1000,
      uomId: 11,
      workOrderTypeCode: 'SYN_NORMAL',
      statusCode: 'RELEASED',
      priorityNo: 1,
      productionLineId: 7,
      plannedShiftId: 41,
      plannedStartAt: '2026-08-02T08:00:00+07:00',
      plannedEndAt: '2026-08-02T16:00:00+07:00',
      ...overrides,
    },
    BASIS,
  );
};

const idsOf = (rows: ReturnType<typeof order>[]) =>
  toTimelineRuns(rows).map((run) => run.rows.map((row) => row.workOrderId));

describe('toTimelineRuns', () => {
  it('같은 라인에서 같은 품목 · 공정으로 이어지는 W/O 는 날 · 교대가 달라도 한 줄이다', () => {
    const day = order();
    const night = order({ plannedShiftId: 42, plannedStartAt: '2026-08-02T20:00:00+07:00' });
    const nextDay = order({ plannedStartAt: '2026-08-03T08:00:00+07:00' });

    expect(idsOf([day, night, nextDay])).toEqual([
      [day.workOrderId, night.workOrderId, nextDay.workOrderId],
    ]);
  });

  it('다른 라인의 W/O 가 목록에서 사이에 끼어도 같은 라인끼리 잇는다', () => {
    const first = order();
    const otherLine = order({ productionLineId: 8, itemId: 5002 });
    const second = order({ plannedStartAt: '2026-08-02T20:00:00+07:00' });

    expect(idsOf([first, otherLine, second])).toEqual([
      [first.workOrderId, second.workOrderId],
      [otherLine.workOrderId],
    ]);
  });

  it('⛔ 같은 라인에서 다른 품목이 사이에 끼면 줄을 나눈다', () => {
    const before = order();
    const other = order({ itemId: 5002, plannedStartAt: '2026-08-02T20:00:00+07:00' });
    const after = order({ plannedStartAt: '2026-08-03T08:00:00+07:00' });

    expect(idsOf([before, other, after])).toEqual([
      [before.workOrderId],
      [other.workOrderId],
      [after.workOrderId],
    ]);
  });

  it('⛔ 설비 · 공정 · W/O 유형이 다르면 잇지 않는다', () => {
    const base = order({ plannedEquipmentId: 950 });
    const otherEquipment = order({ plannedEquipmentId: 951 });
    const otherProcess = order({ plannedEquipmentId: 950, processId: 32 });
    const rework = order({ plannedEquipmentId: 950, workOrderTypeCode: 'SYN_REWORK' });

    expect(idsOf([base, otherEquipment, otherProcess, rework])).toHaveLength(4);
  });

  it('⛔ 라인도 설비도 없거나 계획 시작이 없거나 취소된 W/O 는 잇지 않는다', () => {
    const base = order();
    const noStation = order({ productionLineId: undefined });
    const noStation2 = order({ productionLineId: undefined });
    const noStart = order({ plannedStartAt: undefined });
    const cancelled = order({ statusCode: 'CANCELLED' });
    const next = order({ plannedStartAt: '2026-08-03T08:00:00+07:00' });

    expect(idsOf([base, noStation, noStation2, noStart, cancelled, next])).toEqual([
      [base.workOrderId, next.workOrderId],
      [noStation.workOrderId],
      [noStation2.workOrderId],
      [noStart.workOrderId],
      [cancelled.workOrderId],
    ]);
  });

  it('묶은 줄의 수량 · 불량 · 달성률은 묶인 W/O 를 합쳐 낸다', () => {
    const progress = { completionJudgmentCode: 'UNDER' as const };
    const [run] = toTimelineRuns([
      order({ progress: { ...progress, goodQty: 900, defectQty: 10, achievementRate: 0.9 } }),
      order({ progress: { ...progress, goodQty: 300, defectQty: 5, achievementRate: 0.3 } }),
      order(),
    ]);

    expect(run).toMatchObject({
      isMerged: true,
      orderQtyText: '3,000',
      defectQtyText: '15',
      achievementRateText: '40%',
    });
  });

  it('실적이 하나도 없으면 묶은 줄도 불량 · 달성률이 「—」다', () => {
    const [run] = toTimelineRuns([order(), order()]);

    expect(run).toMatchObject({ defectQtyText: blank, achievementRateText: blank });
  });

  it('한 건뿐인 줄은 그 W/O 의 값을 그대로 쓴다', () => {
    const only = order({
      progress: { goodQty: 950, achievementRate: 0.95, completionJudgmentCode: 'UNDER' },
    });
    const [run] = toTimelineRuns([only]);

    expect(run).toMatchObject({
      isMerged: false,
      lead: only,
      orderQtyText: only.orderQtyText,
      achievementRateText: '95%',
    });
  });

  describe('줄을 대표하는 W/O', () => {
    const done = { completedAt: '2026-08-02T16:00:00+07:00', statusCode: 'COMPLETED' };

    it('진행 중인 W/O 가 있으면 그것이다', () => {
      const running = order({ statusCode: 'IN_PROGRESS' });
      const [run] = toTimelineRuns([order(done), order(), running]);

      expect(run?.lead).toBe(running);
    });

    it('진행 중이 없으면 끝나지 않은 첫 W/O 다', () => {
      const waiting = order();
      const [run] = toTimelineRuns([order(done), waiting, order()]);

      expect(run?.lead).toBe(waiting);
    });

    it('모두 끝났으면 마지막 W/O 다', () => {
      const last = order(done);
      const [run] = toTimelineRuns([order(done), last]);

      expect(run?.lead).toBe(last);
    });
  });

  it('교대는 나온 차례대로 겹치지 않게 모으고, 계획 종료가 가장 늦은 W/O 를 안다', () => {
    const late = order({ plannedShiftId: 42, plannedEndAt: '2026-08-04T06:00:00+07:00' });
    const [run] = toTimelineRuns([order(), late, order()]);

    expect(run?.shiftIdTexts).toEqual(['41', '42']);
    expect(run?.lastEndRow).toBe(late);
  });

  it('지연된 W/O 가 하나라도 있으면 줄이 지연이다', () => {
    const [run] = toTimelineRuns([
      order({
        progress: {
          goodQty: 0,
          achievementRate: 0,
          completionJudgmentCode: 'UNDER',
          delayStatusCode: 'DELAYED',
        },
      }),
      order(),
    ]);

    expect(run?.isDelayed).toBe(true);
  });
});
