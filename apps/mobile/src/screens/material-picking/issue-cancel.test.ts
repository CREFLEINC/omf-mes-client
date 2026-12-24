import { NETWORK_ERROR, normalizeApiError } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import { cancelFailureOf, issuedItemsOf, type GoodsIssueLine } from './issue-cancel';

const line = (overrides: Partial<GoodsIssueLine>): GoodsIssueLine =>
  ({ itemId: 1, lotId: 10, uomId: 9, issueQty: 100, ...overrides }) as GoodsIssueLine;

const refusal = (status: number, code: string, message: string) =>
  normalizeApiError(status, { errors: [{ scope: 'screen', code, message }] });

describe('issuedItemsOf', () => {
  it('같은 품목과 단위를 한 줄로 묶고 LOT 은 한 번만 센다', () => {
    expect(
      issuedItemsOf([
        line({}),
        line({ issueQty: 50 }),
        line({ lotId: 11 }),
        line({ uomId: 8 }),
      ]).map(({ itemId, uomId, lotCount, qty }) => [itemId, uomId, lotCount, qty]),
    ).toEqual([
      [1, 9, 2, 250],
      [1, 8, 1, 100],
    ]);
  });
});

describe('cancelFailureOf', () => {
  it('답을 못 받았거나 서버 장애면 취소 여부를 모른다', () => {
    expect(cancelFailureOf(NETWORK_ERROR)).toEqual({ kind: 'unknown' });
    expect(cancelFailureOf(normalizeApiError(503, null))).toEqual({ kind: 'unknown' });
  });

  it.each([
    [409, 'STATE_LOCKED', false],
    [409, 'SUCCESSOR_EXISTS', false],
    [409, 'ALREADY_CANCELLED', true],
    [401, 'PERMISSION_DENIED', false],
  ])('%s %s 는 서버 문구를 그대로 싣는다', (status, code, settled) => {
    expect(cancelFailureOf(refusal(status, code, '서버 문구'))).toEqual({
      kind: 'refused',
      message: '서버 문구',
      settled,
    });
  });
});
