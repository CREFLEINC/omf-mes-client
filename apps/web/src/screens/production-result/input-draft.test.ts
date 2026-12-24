// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  INPUT_DRAFT_STORAGE_KEY,
  keepInputDraft,
  MAX_AGE_MS,
  nextDefectKeyAfter,
  readInputDraft,
} from './input-draft';

const draft = {
  lotId: 90101,
  goodQty: '7',
  defectRows: [{ key: 'preset-12', defectCodeId: 12, qty: '2' }],
};

describe('보내지 않은 생산 입력(input-draft)', () => {
  beforeEach(() => {
    globalThis.sessionStorage.clear();
  });
  afterEach(() => {
    globalThis.sessionStorage.clear();
  });

  it('작업자 · 작업지시마다 따로 붙든다', () => {
    keepInputDraft('100029', 701, draft, 1_000);

    expect(readInputDraft('100029', 701, 2_000)).toEqual(draft);
    expect(readInputDraft('100030', 701, 2_000)).toBeNull();
    expect(readInputDraft('100029', 702, 2_000)).toBeNull();
  });

  it('null 을 적으면 지운다', () => {
    keepInputDraft('100029', 701, draft, 1_000);
    keepInputDraft('100029', 701, null, 1_000);

    expect(readInputDraft('100029', 701, 2_000)).toBeNull();
    expect(globalThis.sessionStorage.getItem(INPUT_DRAFT_STORAGE_KEY)).toBeNull();
  });

  it('한 교대가 지난 입력은 되살리지 않는다', () => {
    keepInputDraft('100029', 701, draft, 1_000);

    expect(readInputDraft('100029', 701, 1_000 + MAX_AGE_MS)).toEqual(draft);
    expect(readInputDraft('100029', 701, 1_001 + MAX_AGE_MS)).toBeNull();
  });

  it('스무 건을 넘으면 오래된 것부터 버린다', () => {
    for (let id = 1; id <= 21; id += 1) keepInputDraft('100029', id, draft, id);

    expect(readInputDraft('100029', 1, 100)).toBeNull();
    expect(readInputDraft('100029', 2, 100)).toEqual(draft);
    expect(readInputDraft('100029', 21, 100)).toEqual(draft);
  });

  it('모양이 틀린 기록은 없는 것으로 본다', () => {
    globalThis.sessionStorage.setItem(
      INPUT_DRAFT_STORAGE_KEY,
      JSON.stringify({ '100029|701': { lotId: 'x', goodQty: 7, defectRows: [], at: 1 } }),
    );

    expect(readInputDraft('100029', 701, 2)).toBeNull();
  });

  it('[불량 추가] 줄 번호는 되살린 줄 다음부터다', () => {
    expect(nextDefectKeyAfter([])).toBe(1);
    expect(
      nextDefectKeyAfter([
        { key: 'preset-12', defectCodeId: 12, qty: '2' },
        { key: 'defect-3', defectCodeId: 19, qty: '1' },
      ]),
    ).toBe(4);
  });
});
