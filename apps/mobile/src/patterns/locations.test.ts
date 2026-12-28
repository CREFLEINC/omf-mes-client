import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../test/api-harness';
import { useLocationByCode, useLocationNameOf, useLocations } from './locations';

const page = { page: 0, size: 20, totalElements: 0, totalPages: 1 };

const capturing = (pathname: string, body: unknown, seen: URL[]): StubRoute => ({
  match: (request) => new URL(request.url).pathname === pathname,
  respond: (request) => {
    seen.push(new URL(request.url));
    return jsonResponse(body);
  },
});

const location = (locationId: number, locationCode: string) => ({
  locationId,
  warehouseId: 2,
  locationCode,
  locationName: '자리',
  aliasName: null,
  locationLevelCode: 'CELL',
  isLeaf: true,
  systemRoleCode: null,
  hasItemRestriction: false,
  isActive: true,
});

describe('위치 조회', () => {
  it('창고로 좁혀 묻는다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch([capturing('/mdm/locations', { items: [], page }, seen)]);

    const { result } = renderHookWithProviders(() => useLocations(2), { fetch });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(seen[0]?.searchParams.get('warehouseId')).toBe('2');
  });

  it('위치가 한 쪽을 넘는 창고는 다음 쪽까지 읽어 뒤쪽 위치도 찾는다', async () => {
    const PER_PAGE = 200;
    const TOTAL = 230;
    const askedPages: number[] = [];
    const fetch = createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/mdm/locations',
        respond: (request) => {
          const asked = Number(new URL(request.url).searchParams.get('page') ?? '1');
          const from = (asked - 1) * PER_PAGE;
          const count = Math.max(0, Math.min(PER_PAGE, TOTAL - from));

          askedPages.push(asked);

          return jsonResponse({
            items: Array.from({ length: count }, (_, index) =>
              location(from + index + 1, `LOC-${String(from + index + 1)}`),
            ),
            page: { page: asked, size: PER_PAGE, total: TOTAL },
          });
        },
      },
    ]);

    const { result } = renderHookWithProviders(() => useLocations(2), { fetch });

    await waitFor(() => {
      expect(result.current.data).toHaveLength(TOTAL);
    });
    expect(askedPages).toEqual([1, 2]);
    expect(result.current.data?.find((each) => each.locationId === TOTAL)?.locationCode).toBe(
      `LOC-${String(TOTAL)}`,
    );
  });

  it('스캔한 코드는 정확 일치 축으로 묻는다', async () => {
    const seen: URL[] = [];
    const fetch = createStubFetch([
      capturing('/mdm/locations', { items: [location(5, 'A-01-03')], page }, seen),
    ]);

    const { result } = renderHookWithProviders(() => useLocationByCode(2, 'A-01-03'), { fetch });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(seen[0]?.searchParams.get('locationCode')).toBe('A-01-03');
    expect(seen[0]?.searchParams.get('q')).toBeNull();
    expect(result.current.data?.locationId).toBe(5);
  });

  it('코드가 다른 줄이 와도 그것을 이 위치로 보지 않는다', async () => {
    const fetch = createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/mdm/locations',
        respond: () => jsonResponse({ items: [location(9, 'A-01-030')], page }),
      },
    ]);

    const { result } = renderHookWithProviders(() => useLocationByCode(2, 'A-01-03'), { fetch });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });
    expect(result.current.data).toBeNull();
  });

  it('지시를 고르고 스캔하기 전에는 묻지 않는다', () => {
    const fetch = createStubFetch([]);

    const { result } = renderHookWithProviders(() => useLocationByCode(null, 'A-01-03'), { fetch });

    expect(result.current.fetchStatus).toBe('idle');
  });

  it('위치명을 별칭으로 돌려주고, 조회하지 못한 위치는 받은 코드를 그대로 돌려준다', async () => {
    const fetch = createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === '/mdm/locations/7',
        respond: () => jsonResponse({ location: { ...location(7, 'WH-L01'), aliasName: 'A1.2' } }),
      },
      {
        match: (request) => new URL(request.url).pathname === '/mdm/locations/8',
        respond: () => jsonResponse({}, { status: 404 }),
      },
    ]);

    const { result } = renderHookWithProviders(() => useLocationNameOf([7, 8]), { fetch });

    await waitFor(() => {
      expect(result.current({ locationId: 7, locationCode: 'WH-L01' })).toBe('A1.2');
    });
    expect(result.current({ locationId: 8, locationCode: 'WH-L02' })).toBe('WH-L02');
  });
});
