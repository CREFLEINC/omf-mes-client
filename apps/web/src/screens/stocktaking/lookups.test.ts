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
  useLocationLookup,
} from './lookups';

const t = messages.stocktaking;

const source = (overrides: Partial<ReferenceSource> = {}): ReferenceSource => ({
  entries: [{ value: '9101', label: 'SAMPLE-WH-01 · 합성 창고 가', isActive: true }],
  isError: false,
  isLoading: false,
  truncated: false,
  ...overrides,
});

const lookup = (overrides: Partial<LookupResult> = {}): LookupResult => ({
  ...source(),
  entries: [...source().entries],
  refetch: () => {
  },
  ...overrides,
});

describe('toReference', () => {
  it('목록에 있으면 이름을 준다', () => {
    expect(toReference(source(), 9101)).toEqual({
      kind: 'named',
      label: 'SAMPLE-WH-01 · 합성 창고 가',
    });
  });

  it('아직 오지 않았으면 목록에 없음과 갈라 낸다', () => {
    expect(toReference(source({ isLoading: true, entries: [] }), 9101)).toEqual({
      kind: 'loading',
    });
  });

  it('실패는 미도착·목록에 없음보다 앞선다', () => {
    expect(toReference(source({ isError: true, isLoading: true, entries: [] }), 9101)).toEqual({
      kind: 'failed',
    });
  });

  it('목록은 왔는데 그 안에 없으면 목록에 없음으로 본다', () => {
    expect(toReference(source(), 9102)).toEqual({ kind: 'unknown' });
  });

  it('가리키는 번호가 없으면 목록에 없음으로 본다', () => {
    expect(toReference(source(), null)).toEqual({ kind: 'unknown' });
    expect(toReference(source(), undefined)).toEqual({ kind: 'unknown' });
  });

  it('어느 갈래에도 내부 번호를 담지 않는다', () => {
    const states = [
      toReference(source(), 9101),
      toReference(source(), 9102),
      toReference(source({ isLoading: true, entries: [] }), 9102),
      toReference(source({ isError: true, entries: [] }), 9102),
    ];

    for (const state of states) {
      expect(JSON.stringify(state)).not.toContain('9102');
    }
    expect(JSON.stringify(states[0])).toContain('합성 창고 가');
  });
});

describe('describeReference', () => {
  it('네 갈래를 서로 다른 문구로 낸다', () => {
    const labels = [
      describeReference({ kind: 'named', label: '이름' }),
      describeReference({ kind: 'unknown' }),
      describeReference({ kind: 'loading' }),
      describeReference({ kind: 'failed' }),
    ];

    expect(labels).toEqual([
      '이름',
      t.values.unknown,
      t.values.referenceLoading,
      t.values.referenceFailed,
    ]);
    expect(new Set(labels).size).toBe(4);
  });
});

describe('lookupNote', () => {
  it('잘리면 그 사실을 밝힌다', () => {
    expect(lookupNote(lookup({ truncated: true }))).toBe(t.filters.lookupTruncated);
  });

  it('실패가 잘림보다 앞선다', () => {
    expect(lookupNote(lookup({ truncated: true, isError: true }))).toBe(t.filters.lookupFailed);
  });

  it('정상이면 안내를 붙이지 않는다', () => {
    expect(lookupNote(lookup())).toBeUndefined();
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

describe('useLocationLookup — 위치 이름', () => {
  it('US2-4 별칭이 있으면 위치를 「코드 · 별칭」으로 보인다', async () => {
    const { result } = renderHookWithProviders(() => useLocationLookup(9101), {
      fetch: aliasedLocationFetch(),
    });

    await waitFor(() => {
      expect(result.current.entries[0]?.label).toBe('SAMPLE-LOC-91 · 합성 별칭');
    });
  });
});
