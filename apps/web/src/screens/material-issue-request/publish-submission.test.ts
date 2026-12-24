// @vitest-environment jsdom

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MaterialIssueRequestInput } from './material-issue-request-body';
import { usePublishSubmission } from './publish-submission';
import type { MaterialIssueLineDraft } from './types';

const line = (patch: Partial<MaterialIssueLineDraft> = {}): MaterialIssueLineDraft => ({
  key: 'shortage:1',
  origin: 'shortage',
  bomComponentId: 7601,
  itemId: '7401',
  uomId: '7501',
  requiredQty: 200,
  issuedQty: 120,
  shortageQty: 80,
  requestedQty: '80',
  ...patch,
});

const draft = (patch: Partial<MaterialIssueRequestInput> = {}): MaterialIssueRequestInput => ({
  workOrderId: '7101',
  destinationLocationId: '7301',
  requiredDate: '',
  requiredTime: '',
  reasonCode: '',
  remarks: '합성 비고',
  lines: [line()],
  shortage: [],
  ...patch,
});

const START = new Date(2026, 8, 1, 0, 12, 30);

const advanceClock = (seconds: number): void => {
  vi.setSystemTime(new Date(START.getTime() + seconds * 1000));
};

describe('usePublishSubmission — 제출 순간과 본문 조립의 이음매 (D-5 배선)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(START);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('시간이 흘러도 **같은 초안은 같은 본문**을 낸다 — 재시도가 같은 멱등 키를 받는다', () => {
    const { result } = renderHook(() => usePublishSubmission());

    let first: unknown = null;
    let second: unknown = null;

    act(() => {
      first = result.current.build(draft());
    });

    advanceClock(90);
    act(() => {
      second = result.current.build(draft());
    });

    expect(first).not.toBeNull();
    expect(second).toEqual(first);
  });

  it('보낼 값이 달라지면 **다른 본문**을 낸다 — 다른 쓰기다', () => {
    const { result } = renderHook(() => usePublishSubmission());

    let first: unknown = null;
    let second: unknown = null;

    act(() => {
      first = result.current.build(draft());
    });

    advanceClock(90);
    act(() => {
      second = result.current.build(draft({ lines: [line({ requestedQty: '50' })] }));
    });

    expect(second).not.toEqual(first);
  });

  it('사이에 **다른 값으로 한 번 보냈으면** 도장이 그쪽으로 옮겨 가 있다 — 아래층 한 칸 저장소의 경계(#528)', () => {
    const { result } = renderHook(() => usePublishSubmission());

    let first: unknown = null;
    let restored: unknown = null;

    act(() => {
      first = result.current.build(draft());
    });

    advanceClock(30);
    act(() => {
      result.current.build(draft({ remarks: '고친 비고' }));
    });

    advanceClock(90);
    act(() => {
      restored = result.current.build(draft());
    });

    expect(restored).not.toEqual(first);
  });

  it('채워지지 않은 초안에는 본문을 만들지 않는다', () => {
    const { result } = renderHook(() => usePublishSubmission());

    let body: unknown = 'not-null';

    act(() => {
      body = result.current.build(draft({ destinationLocationId: '' }));
    });

    expect(body).toBeNull();
  });
});
