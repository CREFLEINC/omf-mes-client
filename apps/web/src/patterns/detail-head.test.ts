import { describe, expect, it } from 'vitest';

import { headSpans, type DetailHeadCell } from './detail-head';

const cell = (key: string, size?: DetailHeadCell['size']): DetailHeadCell => ({
  key,
  label: key,
  value: key,
  ...(size === undefined ? {} : { size }),
});

describe('headSpans — 머리 격자 표 칸 폭(빈칸 없이)', () => {
  /* IQC 상세(사용자 지시 2026-12-06 「중요도 순」) — 품목코드 · 품목명 · 공급사 · 검사 수량 · 입하 LOT · 검사 기준. */
  const iqc = [
    cell('itemCode'),
    cell('itemName', 'wide'),
    cell('supplier'),
    cell('qty'),
    cell('inboundLot'),
    cell('plan', 'row'),
  ];

  it('세 짝이면 줄마다 꽉 찬다 — 늘리는 칸이 없다', () => {
    expect(headSpans(iqc, 3)).toEqual([1, 2, 1, 1, 1, 3]);
  });

  it('두 짝이면 공급사가 품목명 앞 빈자리로 올라가 늘리는 칸이 없다', () => {
    expect(headSpans(iqc, 2)).toEqual([1, 2, 1, 1, 1, 2]);
  });

  it('끝내 남은 자리는 그 줄 마지막 칸이 메운다', () => {
    expect(headSpans([cell('a'), cell('b'), cell('c'), cell('d')], 3)).toEqual([1, 1, 1, 3]);
    expect(headSpans([cell('a'), cell('b'), cell('c')], 2)).toEqual([1, 1, 2]);
  });

  it('한 줄 전체 칸 뒤의 칸은 그 앞 줄로 올라가지 않는다 — 앞 줄 빈자리는 앞 칸이 메운다', () => {
    expect(headSpans([cell('a'), cell('lot', 'row'), cell('b')], 3)).toEqual([3, 3, 3]);
  });
});
