import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';
import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { waitFor } from '@testing-library/react';

import {
  describeReference,
  lookupNote,
  toReference,
  type LookupResult,
  type ReferenceSource,
  useLocationOptions,
} from './lookups';
import type { LookupEntry } from './types';

const t = messages.stockStatus;

const ENTRIES: LookupEntry[] = [
  { value: '9101', label: 'SAMPLE-WH-01 · 합성 창고 가', isActive: true },
];

const source = (overrides: Partial<ReferenceSource> = {}): ReferenceSource => ({
  entries: ENTRIES,
  isError: false,
  isLoading: false,
  ...overrides,
});

const lookup = (overrides: Partial<LookupResult> = {}): LookupResult => ({
  entries: ENTRIES,
  truncated: false,
  isError: false,
  isLoading: false,
  refetch: () => undefined,
  ...overrides,
});

describe('toReference — 참조 하나의 표기 상태', () => {
  it('목록에 있으면 이름을 낸다', () => {
    expect(toReference(source(), 9101)).toEqual({
      kind: 'named',
      label: 'SAMPLE-WH-01 · 합성 창고 가',
    });
  });

  it('아직 오지 않았으면 「목록에 없음」이 아니라 미도착이다', () => {
    expect(toReference(source({ isLoading: true, entries: [] }), 9101)).toEqual({
      kind: 'loading',
    });
  });

  it('실패가 미도착보다 앞선다', () => {
    expect(toReference(source({ isError: true, isLoading: true }), 9101)).toEqual({
      kind: 'failed',
    });
  });

  it('목록은 왔는데 그 안에 없으면 알 수 없음이다', () => {
    expect(toReference(source(), 9199)).toEqual({ kind: 'unknown' });
  });

  it('번호가 없으면 알 수 없음이다', () => {
    expect(toReference(source(), null)).toEqual({ kind: 'unknown' });
    expect(toReference(source(), undefined)).toEqual({ kind: 'unknown' });
  });

  it('어느 갈래에도 내부 번호가 담기지 않는다', () => {
    const states = [
      toReference(source(), 9101),
      toReference(source(), 9199),
      toReference(source({ isLoading: true }), 9101),
      toReference(source({ isError: true }), 9101),
    ];

    for (const state of states) {
      expect(JSON.stringify(state)).not.toContain('9101');
      expect(JSON.stringify(state)).not.toContain('9199');
    }
  });
});

describe('describeReference — 네 갈래의 문구가 서로 다르다', () => {
  it('갈래마다 다른 문구를 낸다', () => {
    const texts = [
      describeReference({ kind: 'named', label: '합성 창고 가' }),
      describeReference({ kind: 'unknown' }),
      describeReference({ kind: 'loading' }),
      describeReference({ kind: 'failed' }),
    ];

    expect(texts[0]).toBe('합성 창고 가');
    expect(texts[1]).toBe(t.values.unknown);
    expect(texts[2]).toBe(t.values.referenceLoading);
    expect(texts[3]).toBe(t.values.referenceFailed);
    expect(new Set(texts).size).toBe(4);
  });
});

describe('lookupNote — 선택지의 한계 안내', () => {
  it('정상이면 안내를 내지 않는다', () => {
    expect(lookupNote(lookup())).toBeUndefined();
  });

  it('잘렸으면 밝힌다', () => {
    expect(lookupNote(lookup({ truncated: true }))).toBe(t.filters.lookupTruncated);
  });

  it('실패와 잘림이 겹치면 실패가 앞선다', () => {
    expect(lookupNote(lookup({ truncated: true, isError: true }))).toBe(t.filters.lookupFailed);
  });
});

const aliasedLocationFetch = () =>
  createStubFetch([
    {
      match: (request) =>
        request.method === 'GET' && new URL(request.url).pathname === '/mdm/locations',
      respond: () =>
        jsonResponse({
          items: [
            {
              locationId: 9291,
              warehouseId: 9101,
              locationCode: 'SAMPLE-LOC-91',
              locationName: '합성 위치 별',
              aliasName: '합성 별칭',
              isActive: true,
            },
          ],
          page: { page: 1, size: 50, total: 1 },
        }),
    },
  ]);

describe('useLocationOptions — 위치 이름', () => {
  it('US2-4 별칭이 있으면 위치를 「코드 · 별칭」으로 보인다', async () => {
    const { result } = renderHookWithProviders(() => useLocationOptions(9101), {
      fetch: aliasedLocationFetch(),
    });

    await waitFor(() => {
      expect(result.current.entries[0]?.label).toBe('SAMPLE-LOC-91 · 합성 별칭');
    });
  });
});
