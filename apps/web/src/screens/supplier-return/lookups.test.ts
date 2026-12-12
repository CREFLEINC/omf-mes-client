import { messages } from '@omf-mes/i18n';
import { act, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { locationFixtures, PARTNER_LABEL, partnerFixtures } from './fixtures';
import {
  describeReference,
  isLotHeld,
  lookupNote,
  toReference,
  useLocationOptions,
  usePartnerOptions,
  type LotReferenceSource,
  type ReferenceSource,
} from './lookups';

const t = messages.supplierReturn;

const source = (overrides: Partial<ReferenceSource> = {}): ReferenceSource => ({
  entries: [{ value: '9701', label: 'SAMPLE-WH-01 · 합성 창고 가', isActive: true }],
  isError: false,
  isLoading: false,
  truncated: false,
  ...overrides,
});

const lotSource = (overrides: Partial<LotReferenceSource> = {}): LotReferenceSource => ({
  entries: [
    { value: '9601', label: 'LOT-2026-900010', isActive: true, held: false },
    { value: '9602', label: 'LOT-2026-900011', isActive: true, held: true },
  ],
  isError: false,
  isLoading: false,
  truncated: false,
  ...overrides,
});

describe('toReference', () => {
  it('목록에 있으면 이름으로 푼다', () => {
    expect(toReference(source(), 9701)).toEqual({
      kind: 'named',
      label: 'SAMPLE-WH-01 · 합성 창고 가',
    });
  });

  it('아직 오지 않은 것과 목록에 없는 것을 가른다', () => {
    expect(toReference(source({ entries: [], isLoading: true }), 9701)).toEqual({
      kind: 'loading',
    });
    expect(toReference(source({ entries: [] }), 9701)).toEqual({ kind: 'unknown' });
  });

  it('실패가 미도착·목록에 없음보다 앞선다', () => {
    expect(toReference(source({ isError: true, isLoading: true, entries: [] }), 9701)).toEqual({
      kind: 'failed',
    });
  });

  it('가리키는 번호가 없으면 알 수 없음이다', () => {
    expect(toReference(source(), null)).toEqual({ kind: 'unknown' });
    expect(toReference(source(), undefined)).toEqual({ kind: 'unknown' });
  });

  it.each([
    ['named', source(), 9701],
    ['unknown', source({ entries: [] }), 9701],
    ['loading', source({ entries: [], isLoading: true }), 9701],
    ['failed', source({ isError: true }), 9701],
  ] as const)('%s 갈래가 번호를 담지 않는다', (_kind, given, id) => {
    expect(JSON.stringify(toReference(given, id))).not.toContain('9701');
  });
});

describe('describeReference', () => {
  it('네 갈래의 문구가 서로 다르다', () => {
    const labels = [
      describeReference({ kind: 'named', label: '합성 창고 가' }),
      describeReference({ kind: 'unknown' }),
      describeReference({ kind: 'loading' }),
      describeReference({ kind: 'failed' }),
    ];

    expect(new Set(labels).size).toBe(4);
    expect(labels[1]).toBe(t.values.unknown);
    expect(labels[2]).toBe(t.values.referenceLoading);
    expect(labels[3]).toBe(t.values.referenceFailed);
  });
});

describe('lookupNote', () => {
  it('정상이면 안내가 없다', () => {
    expect(lookupNote(source())).toBeUndefined();
  });

  it('잘리면 그 사실을 밝힌다', () => {
    expect(lookupNote(source({ truncated: true }))).toBe(t.filters.lookupTruncated);
  });

  it('실패가 잘림보다 앞선다', () => {
    expect(lookupNote(source({ truncated: true, isError: true }))).toBe(t.filters.lookupFailed);
  });
});

describe('isLotHeld', () => {
  it('보류 중인 LOT을 가려낸다', () => {
    expect(isLotHeld(lotSource(), 9602)).toBe(true);
    expect(isLotHeld(lotSource(), 9601)).toBe(false);
  });

  it.each([
    ['목록에 없음', lotSource({ entries: [] })],
    ['일부만 도착', lotSource({ isLoading: true })],
    ['일부가 실패', lotSource({ isError: true })],
  ])('%s이면 표식을 내지 않는다', (_case, given) => {
    expect(given.entries.some((entry) => entry.value === '9602' && entry.held)).toBe(
      given.entries.length > 0,
    );
    expect(isLotHeld(given, 9602)).toBe(false);
  });
});

const LOCATIONS_PATH = '/mdm/locations';

const locationsRoute = {
  match: (request: Request): boolean =>
    request.method === 'GET' && new URL(request.url).pathname === LOCATIONS_PATH,
  respond: (): Response =>
    jsonResponse({
      items: locationFixtures,
      page: { page: 1, size: 50, total: locationFixtures.length },
    }),
};

const recordingFetch = (): { fetch: ReturnType<typeof createStubFetch>; paths: string[] } => {
  const paths: string[] = [];
  const stub = createStubFetch([locationsRoute]);

  return {
    paths,
    fetch: async (request) => {
      paths.push(new URL(request.url).pathname);

      return stub(request);
    },
  };
};

const settle = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
};

describe('useLocationOptions', () => {
  it('창고가 없으면 조회가 서지 않는다', async () => {
    const { fetch, paths } = recordingFetch();
    const { result } = renderHookWithProviders(() => useLocationOptions(null), { fetch });

    await settle();

    expect(paths).toEqual([]);
    expect(result.current.isError).toBe(false);
    expect(result.current.isLoading).toBe(false);
  });

  it('창고가 있으면 그 창고로 조회한다', async () => {
    const { fetch, paths } = recordingFetch();
    const { result } = renderHookWithProviders(() => useLocationOptions(9701), { fetch });

    await waitFor(() => {
      expect(result.current.entries.length).toBe(locationFixtures.length);
    });

    expect(paths).toEqual([LOCATIONS_PATH]);
  });
});

const PARTNERS_PATH = '/mdm/partners';

const partnersFetch = (
  page: Partial<{ page: number; size: number; total: number }> = {},
): { fetch: ReturnType<typeof createStubFetch>; urls: URL[] } => {
  const urls: URL[] = [];
  const stub = createStubFetch([
    {
      match: (request: Request): boolean =>
        request.method === 'GET' && new URL(request.url).pathname === PARTNERS_PATH,
      respond: (): Response =>
        jsonResponse({
          items: partnerFixtures,
          page: { page: 1, size: 50, total: partnerFixtures.length, ...page },
        }),
    },
  ]);

  return {
    urls,
    fetch: async (request) => {
      urls.push(new URL(request.url));

      return stub(request);
    },
  };
};

describe('usePartnerOptions', () => {
  it('전표를 고르기 전에는 조회가 서지 않는다', async () => {
    const { fetch, urls } = partnersFetch();
    const { result } = renderHookWithProviders(() => usePartnerOptions(false), { fetch });

    await settle();

    expect(urls).toEqual([]);
    expect(result.current.isLoading).toBe(false);
  });

  it('고른 뒤에는 코드와 이름을 함께 낸다', async () => {
    const { fetch, urls } = partnersFetch();
    const { result } = renderHookWithProviders(() => usePartnerOptions(true), { fetch });

    await waitFor(() => {
      expect(result.current.entries.length).toBe(partnerFixtures.length);
    });

    expect(urls.map((url) => url.pathname)).toEqual([PARTNERS_PATH]);
    expect(result.current.entries[0]?.label).toBe(PARTNER_LABEL);
  });

  it('미사용 포함 조건을 싣지 않는다', async () => {
    const { fetch, urls } = partnersFetch();

    renderHookWithProviders(() => usePartnerOptions(true), { fetch });

    await waitFor(() => {
      expect(urls.length).toBe(1);
    });

    expect(urls[0]?.searchParams.has('includeInactive')).toBe(false);
  });

  it('전체 건수가 받은 건수보다 많으면 잘린 것으로 낸다', async () => {
    const { fetch } = partnersFetch({ total: partnerFixtures.length + 1 });
    const { result } = renderHookWithProviders(() => usePartnerOptions(true), { fetch });

    await waitFor(() => {
      expect(result.current.truncated).toBe(true);
    });
  });

  it('잘리지 않았으면 그렇게 낸다', async () => {
    const { fetch } = partnersFetch();
    const { result } = renderHookWithProviders(() => usePartnerOptions(true), { fetch });

    await waitFor(() => {
      expect(result.current.entries.length).toBe(partnerFixtures.length);
    });

    expect(result.current.truncated).toBe(false);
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
