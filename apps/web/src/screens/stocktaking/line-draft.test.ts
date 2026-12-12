import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { countLineResponse } from './fixtures';
import {
  EMPTY_LINE_DRAFTS,
  hasAnyLineDraftValue,
  nonNegativeQtyText,
  parseCountedQty,
  parseVarianceReason,
  readDraftQty,
  readDraftReason,
  setDraftQty,
  setDraftReason,
  type LineDrafts,
} from './line-draft';
import { toCountLineView } from './types';
import { CODE_MAX } from './validation';

const t = messages.stocktaking;

const line = (overrides: Parameters<typeof countLineResponse>[0] = {}) =>
  toCountLineView(countLineResponse(overrides));

describe('parseCountedQty — 친 글자를 실물 수량으로 읽는다', () => {
  it('빈 칸과 공백만은 미입력이다', () => {
    expect(parseCountedQty('')).toEqual({ kind: 'empty' });
    expect(parseCountedQty('   ')).toEqual({ kind: 'empty' });
  });

  it('0을 수량으로 받는다', () => {
    expect(parseCountedQty('0')).toEqual({ kind: 'qty', value: 0 });
  });

  it('소수를 수량으로 받는다', () => {
    expect(parseCountedQty('12.5')).toEqual({ kind: 'qty', value: 12.5 });
  });

  it('「0.」처럼 미완성인 입력도 수량으로 읽어 계속 칠 수 있게 둔다', () => {
    expect(parseCountedQty('0.')).toEqual({ kind: 'qty', value: 0 });
  });

  it('음수는 사유를 갈라 막는다', () => {
    expect(parseCountedQty('-1')).toEqual({ kind: 'invalid', message: t.errors.qtyNegative });
  });

  it.each(['abc', 'Infinity', '.', '1,000'])('숫자가 아닌 「%s」는 형식 오류다', (raw) => {
    expect(parseCountedQty(raw)).toEqual({ kind: 'invalid', message: t.errors.qtyNotNumber });
  });
});

describe('nonNegativeQtyText — 실물 수량 칸이 받는 글자(음수 막기)', () => {
  it('빼기 · 글자를 떼어 음수를 칠 수도 붙여 넣을 수도 없다', () => {
    expect(nonNegativeQtyText('-')).toBe('');
    expect(nonNegativeQtyText('-12')).toBe('12');
    expect(nonNegativeQtyText('1-2')).toBe('12');
    expect(nonNegativeQtyText('-1e3')).toBe('13');
  });

  it('0 · 소수는 그대로, 소수점은 하나만 남긴다', () => {
    expect(nonNegativeQtyText('0')).toBe('0');
    expect(nonNegativeQtyText('12.5')).toBe('12.5');
    expect(nonNegativeQtyText('1.2.3')).toBe('1.23');
    expect(nonNegativeQtyText('')).toBe('');
  });
});

describe('parseVarianceReason — 고른 차이 사유를 읽는다', () => {
  it('빈 값과 공백만은 고르지 않은 것이다', () => {
    expect(parseVarianceReason('')).toEqual({ kind: 'none' });
    expect(parseVarianceReason('  ')).toEqual({ kind: 'none' });
  });

  it('고른 코드는 다듬어 담는다', () => {
    expect(parseVarianceReason(' SAMPLE_R ')).toEqual({ kind: 'code', value: 'SAMPLE_R' });
  });

  it(`${String(CODE_MAX)}자는 받는다`, () => {
    const code = 'A'.repeat(CODE_MAX);

    expect(parseVarianceReason(code)).toEqual({ kind: 'code', value: code });
  });

  it(`${String(CODE_MAX + 1)}자는 형식 오류다`, () => {
    expect(parseVarianceReason('A'.repeat(CODE_MAX + 1))).toEqual({
      kind: 'invalid',
      message: t.errors.codeTooLong(CODE_MAX),
    });
  });

  it('앞뒤 공백을 뗀 길이로 잰다', () => {
    expect(parseVarianceReason(` ${'A'.repeat(CODE_MAX)} `).kind).toBe('code');
  });
});

describe('readDraftQty · readDraftReason — 칸에 처음 보이는 글자', () => {
  it('초안에 없는 줄의 실물 수량 칸은 빈 칸이다', () => {
    const target = line({ countedQty: 98 });

    expect(target.countedQty).toBe(98);
    expect(readDraftQty(EMPTY_LINE_DRAFTS, target)).toBe('');
  });

  it('초안에 없는 줄의 차이 사유 칸은 빈 칸이다', () => {
    const target = line({ varianceReasonCode: 'SAMPLE_VARIANCE_REASON_A' });

    expect(target.varianceReasonCode).toBe('SAMPLE_VARIANCE_REASON_A');
    expect(readDraftReason(EMPTY_LINE_DRAFTS, target)).toBe('');
  });

  it('친 글자를 그대로 돌려준다', () => {
    const target = line();
    const drafts = setDraftReason(
      setDraftQty(EMPTY_LINE_DRAFTS, target.inventoryCountLineId, '0.'),
      target.inventoryCountLineId,
      'SAMPLE_R',
    );

    expect(readDraftQty(drafts, target)).toBe('0.');
    expect(readDraftReason(drafts, target)).toBe('SAMPLE_R');
  });
});

describe('setDraftQty · setDraftReason — 한 줄만 고친다', () => {
  it('앞 초안을 고치지 않고 새 참조를 만든다', () => {
    const before: LineDrafts = setDraftQty(EMPTY_LINE_DRAFTS, 9401, '10');
    const after = setDraftQty(before, 9402, '20');

    expect(after).not.toBe(before);
    expect(before[9402]).toBeUndefined();
    expect(after[9401]?.countedQty).toBe('10');
    expect(after[9402]?.countedQty).toBe('20');
  });

  it('수량을 고쳐도 같은 줄의 사유가 남는다', () => {
    const drafts = setDraftQty(setDraftReason(EMPTY_LINE_DRAFTS, 9401, 'SAMPLE_R'), 9401, '10');

    expect(drafts[9401]).toEqual({ countedQty: '10', varianceReason: 'SAMPLE_R' });
  });
});

describe('hasAnyLineDraftValue — 버릴 것이 있는가', () => {
  it('아무것도 치지 않았으면 거짓이다', () => {
    expect(hasAnyLineDraftValue(EMPTY_LINE_DRAFTS)).toBe(false);
  });

  it('형식이 잘못된 수량도 버릴 값이다', () => {
    expect(hasAnyLineDraftValue(setDraftQty(EMPTY_LINE_DRAFTS, 9401, 'abc'))).toBe(true);
  });

  it('사유만 골라도 버릴 값이다', () => {
    expect(hasAnyLineDraftValue(setDraftReason(EMPTY_LINE_DRAFTS, 9401, 'SAMPLE_R'))).toBe(true);
  });

  it('공백만 친 칸은 버릴 값이 아니다', () => {
    expect(hasAnyLineDraftValue(setDraftQty(EMPTY_LINE_DRAFTS, 9401, '   '))).toBe(false);
  });
});
