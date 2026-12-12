import { describe, expect, it } from 'vitest';

import type { DataScopeDraft } from './data-scope-draft';
import { dataScopeBlockReason } from './data-scope-validation';

const draftOf = (overrides: Partial<DataScopeDraft> = {}): DataScopeDraft => ({
  draftId: 'new:1',
  businessUnitId: '',
  plantId: '',
  ...overrides,
});

describe('dataScopeBlockReason — 최소 1축', () => {
  it('두 축이 모두 비면 막는다', () => {
    expect(dataScopeBlockReason(draftOf(), [])).toBe('targetRequired');
  });

  it('사업부만 골라도 만들 수 있다', () => {
    expect(dataScopeBlockReason(draftOf({ businessUnitId: '2001' }), [])).toBeNull();
  });

  it('공장만 골라도 만들 수 있다', () => {
    expect(dataScopeBlockReason(draftOf({ plantId: '4001' }), [])).toBeNull();
  });

  it('두 축을 다 골라도 만들 수 있다', () => {
    expect(
      dataScopeBlockReason(draftOf({ businessUnitId: '2001', plantId: '4001' }), []),
    ).toBeNull();
  });
});

describe('dataScopeBlockReason — 중복', () => {
  it('같은 짝이 이미 있으면 막는다', () => {
    const existing = draftOf({ draftId: 'saved:9001', businessUnitId: '2001', plantId: '4001' });

    expect(
      dataScopeBlockReason(draftOf({ businessUnitId: '2001', plantId: '4001' }), [existing]),
    ).toBe('duplicatePair');
  });

  it('빈 축을 접어 판정한다 — 사업부만 고른 줄을 두 번 만들 수 없다', () => {
    const existing = draftOf({ draftId: 'saved:9001', businessUnitId: '2001' });

    expect(dataScopeBlockReason(draftOf({ businessUnitId: '2001' }), [existing])).toBe(
      'duplicatePair',
    );
  });

  it('사업부만 고른 줄과 두 축을 다 고른 줄은 겹치지 않는다', () => {
    const existing = draftOf({ draftId: 'saved:9001', businessUnitId: '2001' });

    expect(
      dataScopeBlockReason(draftOf({ businessUnitId: '2001', plantId: '4001' }), [existing]),
    ).toBeNull();
  });

  it('자기 자신은 중복으로 세지 않는다', () => {
    const self = draftOf({ draftId: 'saved:9001', businessUnitId: '2001' });

    expect(dataScopeBlockReason(self, [self])).toBeNull();
  });

  it('축이 다르면 겹치지 않는다', () => {
    const existing = draftOf({ draftId: 'saved:9001', businessUnitId: '2001' });

    expect(dataScopeBlockReason(draftOf({ businessUnitId: '2002' }), [existing])).toBeNull();
  });
});

describe('dataScopeBlockReason — 사유의 순서', () => {
  it('두 축이 비었고 그런 줄이 이미 있어도 최소 1축을 먼저 낸다', () => {
    const existing = draftOf({ draftId: 'saved:9001' });

    expect(dataScopeBlockReason(draftOf(), [existing])).toBe('targetRequired');
  });
});
