import { describe, expect, it } from 'vitest';

import { closeBodyOf, closeReasonProblem, defaultCloseReason } from './close-choice';

const choice = { disposition: 'CARRY_OVER', reasonCode: 'SHIFT_END', remarks: '' } as const;
const listed = ['SHIFT_END', 'OVER_PRODUCTION', 'EQUIPMENT_FAILURE', 'OTHER'];

describe('마감 본문', () => {
  it('판정에 맞는 칸만 보낸다', () => {
    expect(closeBodyOf('NORMAL', choice)).toEqual({});
    expect(closeBodyOf('OVER', choice)).toEqual({ reasonCode: 'SHIFT_END' });
    expect(closeBodyOf('UNDER', choice)).toEqual({
      remainderDispositionCode: 'CARRY_OVER',
      reasonCode: 'SHIFT_END',
    });
    expect(closeBodyOf(null, choice)).toBeNull();
  });

  it('직접 입력은 적은 글을 비고로 보내고, 글이 없으면 마감할 수 없다', () => {
    const direct = { ...choice, reasonCode: 'OTHER' };

    expect(closeReasonProblem('UNDER', direct)).toBe('directReason');
    expect(closeBodyOf('UNDER', { ...direct, remarks: '  ' })).toBeNull();
    expect(closeBodyOf('OVER', { ...direct, remarks: ' 시험 생산 ' })).toEqual({
      reasonCode: 'OTHER',
      remarks: '시험 생산',
    });
  });

  it('직접 입력에서 다른 사유로 바꾸면 적었던 글을 보내지 않는다', () => {
    expect(closeBodyOf('UNDER', { ...choice, remarks: '시험 생산' })).not.toHaveProperty('remarks');
    expect(
      closeBodyOf('UNDER', { ...choice, disposition: 'WRITE_OFF', remarks: '주문 취소' }),
    ).toHaveProperty('remarks', '주문 취소');
  });
});

describe('마감 사유 기본값', () => {
  const base = { saved: null, suggested: null, isHandingOver: false, listed };

  it('저장된 사유가 있으면 그것을 쓴다', () => {
    expect(
      defaultCloseReason({
        ...base,
        judgment: 'UNDER',
        saved: 'EQUIPMENT_FAILURE',
        isHandingOver: true,
      }),
    ).toEqual({ code: 'EQUIPMENT_FAILURE', isSuggested: false });
  });

  it('채우던 LOT을 넘기며 미달로 마감하면 교대 종료를 고른다', () => {
    const handover = {
      ...base,
      judgment: 'UNDER',
      isHandingOver: true,
      suggested: 'OTHER',
    } as const;

    expect(defaultCloseReason(handover).code).toBe('SHIFT_END');
    expect(defaultCloseReason({ ...handover, listed: ['OTHER'] }).code).toBe('OTHER');
  });

  it('수량을 넣어 초과가 되면 초과 생산을 고른다', () => {
    expect(defaultCloseReason({ ...base, judgment: 'OVER', suggested: 'OTHER' }).code).toBe(
      'OVER_PRODUCTION',
    );
  });
});
