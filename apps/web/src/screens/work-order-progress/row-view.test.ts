import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { toWorkOrderRow } from './row-view';
import type { WorkOrder, WorkOrderProgressFact } from './types';

const t = messages.workOrderProgress.list;
const BASIS = new Date('2026-08-05T09:12:00+09:00');

const progress = (overrides: Partial<WorkOrderProgressFact> = {}): WorkOrderProgressFact => ({
  goodQty: 2850,
  achievementRate: 0.95,
  completionJudgmentCode: 'UNDER',
  ...overrides,
});

const workOrder = (overrides: Partial<WorkOrder> = {}): WorkOrder => ({
  workOrderId: 7001,
  workOrderNo: 'SYN-WO-0007',
  productionPlanId: 31,
  routingOperationId: 901,
  itemId: 5001,
  orderQty: 3000,
  uomId: 11,
  workOrderTypeCode: 'SYN_NORMAL',
  statusCode: 'SYN_RUN',
  priorityNo: 1,
  ...overrides,
});

const rowOf = (overrides: Partial<WorkOrder> = {}) => toWorkOrderRow(workOrder(overrides), BASIS);

describe('toWorkOrderRow', () => {
  it('식별과 수량을 옮긴다', () => {
    const row = rowOf({ progress: progress() });

    expect(row).toMatchObject({
      workOrderId: 7001,
      workOrderNo: 'SYN-WO-0007',
      orderQtyText: '3,000',
      goodQtyText: '2,850',
      statusCode: 'SYN_RUN',
    });
  });

  describe('없음과 0을 가른다', () => {
    it('⛔ 실적이 아예 안 오면 수량 다섯이 모두 「—」다', () => {
      const row = rowOf();

      for (const text of [
        row.goodQtyText,
        row.defectQtyText,
        row.holdQtyText,
        row.scrapQtyText,
        row.reworkQtyText,
      ]) {
        expect(text).toBe(t.blank);
        expect(text).not.toBe('0');
      }
    });

    it('0 으로 온 값은 0 으로 보인다 — 셌더니 0인 것이다', () => {
      expect(rowOf({ progress: progress({ goodQty: 0 }) }).goodQtyText).toBe('0');
    });

    it('일부만 와도 온 것만 보이고 나머지는 「—」다', () => {
      const row = rowOf({ progress: progress({ defectQty: 12 }) });

      expect(row.defectQtyText).toBe('12');
      expect(row.holdQtyText).toBe(t.blank);
    });
  });

  it('⛔ 수량을 셋으로 접지 않는다 — 다섯을 그대로 옮긴다', () => {
    const row = rowOf({
      progress: progress({ defectQty: 10, holdQty: 5, scrapQty: 3, reworkQty: 2 }),
    });

    expect(row.defectQtyText).toBe('10');
    expect(row.holdQtyText).toBe('5');
    expect(row.scrapQtyText).toBe('3');
    expect(row.reworkQtyText).toBe('2');
    expect(row.defectQtyText).not.toBe('12');
  });

  describe('불량률 — 불량 ÷ 생산 수량', () => {
    it('양품 · 불량 · 보류 · 스크랩 · 재작업을 모두 생산 수량으로 본다', () => {
      const row = rowOf({
        progress: progress({
          goodQty: 900,
          defectQty: 50,
          holdQty: 20,
          scrapQty: 20,
          reworkQty: 10,
        }),
      });

      expect(row.defectRateText).toBe('5%');
    });

    it('소수 한 자리까지 보인다', () => {
      const row = rowOf({ progress: progress({ goodQty: 2850, defectQty: 10 }) });

      expect(row.defectRateText).toBe('0.3%');
    });

    it('불량이 0 이면 0% 다', () => {
      expect(rowOf({ progress: progress({ defectQty: 0 }) }).defectRateText).toBe('0%');
    });

    it('생산 수량이 0 이거나 불량을 받지 못했으면 「—」다', () => {
      expect(rowOf({ progress: progress({ goodQty: 0, defectQty: 0 }) }).defectRateText).toBe(
        t.blank,
      );
      expect(rowOf({ progress: progress() }).defectRateText).toBe(t.blank);
      expect(rowOf().defectRateText).toBe(t.blank);
    });
  });

  describe('달성률 — 서버가 계산한 값을 모양만 바꾼다', () => {
    it('비율로 보인다', () => {
      expect(rowOf({ progress: progress({ achievementRate: 0.95 }) }).achievementRateText).toBe(
        '95%',
      );
    });

    it('소수 한 자리까지 보인다', () => {
      expect(rowOf({ progress: progress({ achievementRate: 0.966 }) }).achievementRateText).toBe(
        '96.6%',
      );
    });

    it('100%를 넘겨도 그대로 보인다 — 초과 생산이 있다', () => {
      expect(rowOf({ progress: progress({ achievementRate: 1.2 }) }).achievementRateText).toBe(
        '120%',
      );
    });

    it.each([
      ['안 옴', undefined],
      ['0 나눗셈 결과', Number.POSITIVE_INFINITY],
      ['수가 아님', Number.NaN],
    ])('⛔ %s 이면 「—」다 — 화면이 다시 계산하지 않는다', (_name, achievementRate) => {
      const row = rowOf({
        progress: progress({ achievementRate: achievementRate as unknown as number }),
      });

      expect(row.achievementRateText).toBe(t.blank);
    });

    it('⛔ 지시가 0이어도 화면이 나눠 보지 않는다 — 서버 값만 쓴다', () => {
      const row = rowOf({ orderQty: 0, progress: progress({ achievementRate: 0 }) });

      expect(row.achievementRateText).toBe('0%');
      expect(row.orderQtyText).toBe('0');
    });
  });

  describe('계획 종료', () => {
    it('공장 시각의 날짜와 시각만 보인다', () => {
      expect(rowOf({ plannedEndAt: '2026-08-04T18:00:00+09:00' }).plannedEndAtText).toBe(
        '2026-08-04 16:00',
      );
    });

    it('없으면 「—」다', () => {
      expect(rowOf().plannedEndAtText).toBe(t.blank);
    });

    it('읽을 수 없는 값은 받은 대로 보인다 — 조용히 지우지 않는다', () => {
      expect(rowOf({ plannedEndAt: '언젠가' }).plannedEndAtText).toBe('언젠가');
    });
  });

  describe('지연', () => {
    it('계획 종료가 지났고 안 끝났으면 지연이다', () => {
      expect(rowOf({ plannedEndAt: '2026-08-04T18:00:00+09:00' }).delay).toBe('delayed');
    });

    it('⛔ 계획 종료가 없으면 「모름」이다 — 「지연 아님」이 아니다', () => {
      expect(rowOf().delay).toBe('unknown');
    });

    it('기준 시각을 바꾸면 판정도 바뀐다 — 함수가 「지금」을 읽지 않는다', () => {
      const target = workOrder({ plannedEndAt: '2026-08-05T12:00:00+09:00' });

      expect(toWorkOrderRow(target, new Date('2026-08-05T09:12:00+09:00')).delay).toBe('onTime');
      expect(toWorkOrderRow(target, new Date('2026-08-05T15:00:00+09:00')).delay).toBe('delayed');
    });
  });
});

describe('표와 일정 보기가 함께 쓰는 값', () => {
  it('라인 번호를 옮긴다 — 정해지지 않았으면 없음이다', () => {
    expect(rowOf({ productionLineId: 7 }).productionLineIdText).toBe('7');
    expect(rowOf().productionLineIdText).toBeNull();
  });

  it('공정은 공정 마스터의 이름이 먼저고, 없으면 Routing 공정 이름이다', () => {
    expect(rowOf({ processName: '사출', routingOperationName: 'OP-10' }).processText).toBe('사출');
    expect(rowOf({ routingOperationName: 'OP-10' }).processText).toBe('OP-10');
    expect(rowOf().processText).toBe(t.blank);
  });

  it('값이 든 수량만 가린다 — 없거나 0 이면 아니다', () => {
    const row = rowOf({ progress: progress({ holdQty: 4, scrapQty: 0 }) });

    expect(row).toMatchObject({ hasHoldQty: true, hasScrapQty: false, hasReworkQty: false });
  });

  it('막대로 그릴 달성률은 0~100 으로 묶는다 — 넘친 실적도 막대는 100 에서 멈춘다', () => {
    expect(rowOf({ progress: progress({ achievementRate: 0.65 }) }).achievementPercent).toBe(65);
    expect(rowOf({ progress: progress({ achievementRate: 1.2 }) }).achievementPercent).toBe(100);
  });

  it('⛔ 받지 못한 달성률은 0 이 아니라 없음이다', () => {
    expect(rowOf().achievementPercent).toBeNull();
  });

  it('계획 시작 · 종료의 원문과 배포 · 종료 여부를 옮긴다', () => {
    const row = rowOf({
      plannedStartAt: '2026-08-04T01:00:00.000Z',
      plannedEndAt: '2026-08-04T11:00:00.000Z',
      releasedAt: '2026-08-03T23:00:00.000Z',
    });

    expect(row).toMatchObject({
      plannedStartAt: '2026-08-04T01:00:00.000Z',
      plannedStartAtText: '2026-08-04 08:00',
      plannedEndAtText: '2026-08-04 18:00',
      isReleased: true,
      isFinished: false,
    });
    expect(rowOf({ completedAt: '2026-08-04T11:00:00.000Z' }).isFinished).toBe(true);
    expect(rowOf().isReleased).toBe(false);
  });
});
