// @vitest-environment jsdom

import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../../test/api-harness';
import { useLocationSource } from './reference-sources';

const WAREHOUSES_PATH = '/mdm/warehouses';

const warehouse = (
  warehouseId: number,
  warehouseTypeCode: string,
  plantId = 501,
  isActive = true,
) => ({
  warehouseId,
  plantId,
  warehouseCode: `SYN-WH-${warehouseId}`,
  warehouseName: `Synthetic warehouse ${warehouseId}`,
  warehouseTypeCode,
  isActive,
});

const recordingFetch = (routes: StubRoute[]): { fetch: StubFetch; requests: URL[] } => {
  const requests: URL[] = [];
  const stub = createStubFetch(routes);

  return {
    requests,
    fetch: async (request) => {
      requests.push(new URL(request.url));
      return stub(request);
    },
  };
};

const warehousesRoute = (items: unknown[]): StubRoute => ({
  match: (request) => request.method === 'GET' && new URL(request.url).pathname === WAREHOUSES_PATH,
  respond: () => jsonResponse({ items, page: { page: 1, size: 200, total: items.length } }),
});

describe('useLocationSource', () => {
  it('창고 목록을 W/O 의 공장(plantId)으로 부른다', async () => {
    const { fetch, requests } = recordingFetch([
      warehousesRoute([warehouse(34, 'PRODUCT'), warehouse(35, 'GENERAL')]),
    ]);
    const { result } = renderHookWithProviders(() => useLocationSource(501, 'PRODUCT'), {
      fetch,
    });

    await waitFor(() => expect(result.current).not.toBeNull());

    expect(requests.map((url) => url.pathname)).toEqual([WAREHOUSES_PATH]);
    expect(requests[0]?.searchParams.get('plantId')).toBe('501');
    expect(result.current?.filter?.options).toEqual([
      { value: '34', label: 'Synthetic warehouse 34' },
    ]);
  });

  it('완제품은 ERP GENERAL 창고 안으로 제한하고 다른 창고 조회를 차단한다', async () => {
    const { fetch, requests } = recordingFetch([
      warehousesRoute([warehouse(34, 'PRODUCT'), warehouse(35, 'GENERAL')]),
      {
        match: (request) => new URL(request.url).pathname === '/mdm/locations',
        respond: () =>
          jsonResponse({
            items: [
              {
                locationId: 7,
                warehouseId: 35,
                locationCode: 'SYS-WHOLE',
                locationName: '창고 전체',
                isActive: true,
              },
              {
                locationId: 8,
                warehouseId: 34,
                locationCode: 'OTHER',
                locationName: '다른 창고',
                isActive: true,
              },
            ],
            page: { page: 1, size: 20, total: 2 },
          }),
      },
    ]);
    const { result } = renderHookWithProviders(
      () => useLocationSource(501, '', { erpCode: 'SYN-WH-35', warehouseId: 35 }),
      { fetch },
    );
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current?.filter?.options.map((option) => option.value)).toEqual(['35']);
    expect((await result.current!.search('', 1, '35')).items.map((row) => row.id)).toEqual([7]);
    const count = requests.length;
    expect(await result.current!.search('', 1, '34')).toEqual({ items: [], total: 0 });
    expect(requests).toHaveLength(count);
  });
  it('SL_CD 연결 실패는 다른 창고를 대신 선택하지 않는다', async () => {
    const { fetch } = recordingFetch([warehousesRoute([warehouse(34, 'PRODUCT')])]);
    const { result } = renderHookWithProviders(
      () => useLocationSource(501, '', { erpCode: 'UNMAPPED' }),
      { fetch },
    );
    await waitFor(() => expect(fetch).toBeDefined());
    expect(result.current).toBeNull();
  });
  it('공장을 모르면 창고를 부르지 않고 팝업도 열지 않는다', () => {
    const { fetch, requests } = recordingFetch([]);
    const { result } = renderHookWithProviders(() => useLocationSource(null, 'PRODUCT'), {
      fetch,
    });

    expect(result.current).toBeNull();
    expect(requests).toHaveLength(0);
  });
});
