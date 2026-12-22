import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  AUTO_SETTLE_REASON_CODES,
  AUTO_SETTLE_STATE_CODES,
  autoSettleCellOf,
  autoSettleFilterOptions,
  canFilterByAutoSettle,
  lastAttemptText,
  toAutoSettleQuery,
} from './auto-settle-model';

const t = messages.workOrderClose.autoSettle;

describe('자동 정산 상태', () => {
  it('막힌 이유를 모두 한 줄로 줄이고 품목과 LOT 은 힌트에 적는다', () => {
    expect(
      autoSettleCellOf({
        stateCode: 'BLOCKED',
        dueOn: '2026-12-24',
        reasons: [
          {
            reasonCode: 'CONSUMPTION_SHORTAGE',
            items: [
              { itemId: 1, itemCode: 'AD-1', itemName: '가', qty: 2, uomCode: 'EA' },
              { itemId: 2, itemCode: 'AD-2', itemName: '나', qty: 0.5, uomCode: 'KG' },
            ],
          },
          { reasonCode: 'INPUT_UNCONFIRMED', lotNos: ['L-1'] },
          { reasonCode: 'WIP_INPUT_SHORTAGE', qty: 10, uomCode: 'EA' },
          { reasonCode: 'OPEN_SESSION', terminalCodes: ['INJ-28'] },
        ],
      }),
    ).toEqual({
      text: '자재 부족 2품목, 투입 미확인 LOT 1건, 반제품 투입 부족 10 EA, 작업 미종료 INJ-28',
      hint: '자재 부족: AD-1 2 EA, AD-2 0.5 KG / 투입 미확인: L-1 / 반제품 투입 부족 10 EA / 작업 미종료 INJ-28',
      tone: 'error',
    });
  });

  it('환산할 수 없는 품목은 수량 없이 코드만 적는다', () => {
    expect(
      autoSettleCellOf({
        stateCode: 'BLOCKED',
        reasons: [
          {
            reasonCode: 'UOM_UNCONVERTIBLE',
            items: [{ itemId: 1, itemCode: 'AD-1', itemName: '가', uomCode: 'EA' }],
          },
        ],
      }).hint,
    ).toBe('단위 환산 불가: AD-1');
  });

  it('막히지 않은 상태는 예정일이나 상태만 보인다', () => {
    expect(
      autoSettleCellOf({ stateCode: 'SCHEDULED', dueOn: '2026-12-25', reasons: [] }).text,
    ).toBe('12-25 예정');
    expect(autoSettleCellOf({ stateCode: 'NEXT_RUN', reasons: [] }).text).toBe(t.nextRun);
    expect(autoSettleCellOf({ stateCode: 'OFF', reasons: [] })).toEqual({
      text: t.off,
      hint: null,
      tone: 'muted',
    });
    expect(
      autoSettleCellOf({
        stateCode: 'ERROR',
        reasons: [],
        lastAttempt: {
          attemptedAt: '2026-12-22T00:01:00+07:00',
          resultCode: 'ERROR',
          reasonCodes: [],
          errorMessage: 'timeout',
        },
      }),
    ).toEqual({ text: t.error, hint: 'timeout', tone: 'error' });
  });

  it('조회 조건 하나를 상태와 이유 질의로 나눈다', () => {
    for (const code of AUTO_SETTLE_STATE_CODES)
      expect(toAutoSettleQuery(code)).toEqual({ autoFinalizeStateCode: code });
    for (const code of AUTO_SETTLE_REASON_CODES)
      expect(toAutoSettleQuery(code)).toEqual({ autoFinalizeReasonCode: code });
    expect(toAutoSettleQuery('')).toEqual({});
    expect(autoSettleFilterOptions()).toHaveLength(
      AUTO_SETTLE_STATE_CODES.length + AUTO_SETTLE_REASON_CODES.length,
    );
  });

  it('마감이나 취소를 볼 때만 자동 정산으로 거른다', () => {
    expect(canFilterByAutoSettle('IN_PROGRESS,SUSPENDED')).toBe(false);
    expect(canFilterByAutoSettle('IN_PROGRESS,CLOSED:NOT_FINALIZED')).toBe(true);
    expect(canFilterByAutoSettle('CANCELLED')).toBe(true);
  });

  it('최근 자동 정산 시도를 한 문장으로 적는다', () => {
    const attempt = { attemptedAt: '2026-12-22T00:01:00+07:00', reasonCodes: [] };
    expect(lastAttemptText(undefined)).toBeNull();
    expect(
      lastAttemptText({
        ...attempt,
        resultCode: 'BLOCKED',
        reasonCodes: ['CONSUMPTION_SHORTAGE', 'OPEN_SESSION'],
      }),
    ).toContain('사유: 자재 부족, 작업 미종료');
    expect(lastAttemptText({ ...attempt, resultCode: 'LOCKED' })).toContain(
      '다른 작업에서 처리 중',
    );
    expect(lastAttemptText({ ...attempt, resultCode: 'ERROR', errorMessage: 'timeout' })).toContain(
      'timeout',
    );
  });
});
