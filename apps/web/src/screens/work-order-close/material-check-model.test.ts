import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { canFilterByNeedsCheck, lastErrorText, materialCheckCellOf } from './material-check-model';

const t = messages.workOrderClose.materialCheck;

describe('자재 수량 확인', () => {
  it('첫 이유와 나머지 건수만 적고 모든 이유와 품목은 힌트에 한 줄씩 적는다', () => {
    expect(
      materialCheckCellOf({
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
      text: '부족 2품목 외 3건',
      hint: '부족: AD-1 2 EA, AD-2 0.5 KG\n투입 미확인: L-1\n반제품 투입 부족 10 EA\n작업 미종료 INJ-28',
    });
  });

  it('환산할 수 없는 품목은 수량 없이 코드만 적는다', () => {
    expect(
      materialCheckCellOf({
        stateCode: 'BLOCKED',
        reasons: [
          {
            reasonCode: 'UOM_UNCONVERTIBLE',
            items: [{ itemId: 1, itemCode: 'AD-1', itemName: '가', uomCode: 'EA' }],
          },
        ],
      })?.hint,
    ).toBe('단위 환산 불가: AD-1');
  });

  it('확인할 것이 없으면 비우고 처리 오류는 까닭과 함께 보인다', () => {
    for (const stateCode of ['SCHEDULED', 'NEXT_RUN', 'OFF'] as const)
      expect(materialCheckCellOf({ stateCode, reasons: [] })).toBeNull();
    expect(
      materialCheckCellOf({
        stateCode: 'ERROR',
        reasons: [],
        lastAttempt: {
          attemptedAt: '2026-12-22T00:01:00+07:00',
          resultCode: 'ERROR',
          reasonCodes: [],
          errorMessage: 'timeout',
        },
      }),
    ).toEqual({ text: t.error, hint: 'timeout' });
  });

  it('마감이나 취소를 볼 때만 확인 필요로 거른다', () => {
    expect(canFilterByNeedsCheck('IN_PROGRESS,SUSPENDED')).toBe(false);
    expect(canFilterByNeedsCheck('IN_PROGRESS,CLOSED:NOT_FINALIZED')).toBe(true);
    expect(canFilterByNeedsCheck('CANCELLED')).toBe(true);
  });

  it('최근 자동 처리는 오류일 때만 적는다', () => {
    const attempt = { attemptedAt: '2026-12-22T00:01:00+07:00', reasonCodes: [] };
    expect(lastErrorText(undefined)).toBeNull();
    expect(lastErrorText({ ...attempt, resultCode: 'BLOCKED' })).toBeNull();
    expect(lastErrorText({ ...attempt, resultCode: 'ERROR', errorMessage: 'timeout' })).toContain(
      'timeout',
    );
  });
});
