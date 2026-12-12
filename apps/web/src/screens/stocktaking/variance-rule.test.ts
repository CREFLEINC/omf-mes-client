import { describe, expect, it } from 'vitest';

import { blindCountLineResponse, countLineResponse } from './fixtures';
import { parseCountedQty } from './line-draft';
import { toCountLineView } from './types';
import { isReasonRequired, isVarianceStale } from './variance-rule';

const SYSTEM_QTY = 100;

const view = (overrides: Parameters<typeof countLineResponse>[0] = {}) =>
  toCountLineView(countLineResponse({ systemQty: SYSTEM_QTY, ...overrides }));

const required = (raw: string, systemQty: number | null = SYSTEM_QTY, isBlind = false): boolean =>
  isReasonRequired({ isBlind, systemQty, qty: parseCountedQty(raw) });

describe('isReasonRequired — 차이 사유의 조건부 필수', () => {
  it('친 실물 수량이 장부와 다르면 필수다', () => {
    expect(required('98')).toBe(true);
    expect(required('101')).toBe(true);
  });

  it('친 실물 수량이 장부와 같으면 필수가 아니다', () => {
    expect(required(String(SYSTEM_QTY))).toBe(false);
  });

  it('장부가 0이고 실물도 0이면 필수가 아니다', () => {
    expect(required('0', 0)).toBe(false);
    expect(required('1', 0)).toBe(true);
  });

  it.each(['', '   ', 'abc', '-1'])('수량이 「%s」면 판정하지 않는다', (raw) => {
    expect(required(raw)).toBe(false);
  });

  it('블라인드 헤더에서는 장부가 실려 와도 판정하지 않는다', () => {
    expect(required('98', SYSTEM_QTY, false)).toBe(true);
    expect(required('98', SYSTEM_QTY, true)).toBe(false);
    expect(required('0', 0, true)).toBe(false);
  });

  it('장부가 오지 않은 줄은 헤더와 무관하게 판정하지 않는다', () => {
    expect(required('98', null, false)).toBe(false);
    expect(required('0', null, false)).toBe(false);
  });

  it('블라인드 응답을 옮긴 줄은 장부가 `null`이라 판정하지 않는다', () => {
    const blind = toCountLineView(blindCountLineResponse());

    expect(blind.systemQty).toBeNull();
    expect(
      isReasonRequired({ isBlind: false, systemQty: blind.systemQty, qty: parseCountedQty('98') }),
    ).toBe(false);
  });
});

describe('isVarianceStale — 차이 칸이 낡았는가', () => {
  it('친 값이 저장된 실물 수량과 다르면 낡았다', () => {
    const line = view({ countedQty: 98 });

    expect(
      isVarianceStale({ savedQty: line.countedQty, counted: true, qty: parseCountedQty('50') }),
    ).toBe(true);
  });

  it('친 값이 저장된 값과 같으면 낡지 않았다', () => {
    const line = view({ countedQty: 98 });

    expect(
      isVarianceStale({ savedQty: line.countedQty, counted: true, qty: parseCountedQty('98') }),
    ).toBe(false);
  });

  it.each(['', 'abc'])('수량이 「%s」면 낡지 않았다', (raw) => {
    expect(isVarianceStale({ savedQty: 98, counted: true, qty: parseCountedQty(raw) })).toBe(false);
  });

  it('미실사 줄은 저장된 수량이 마스킹된 0이라 무엇을 쳐도 낡지 않는다', () => {
    expect(isVarianceStale({ savedQty: 0, counted: false, qty: parseCountedQty('0') })).toBe(false);
    expect(isVarianceStale({ savedQty: 0, counted: false, qty: parseCountedQty('50') })).toBe(
      false,
    );
  });
});
