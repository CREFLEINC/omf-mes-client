// @vitest-environment jsdom

import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import {
  productionOrderReferenceKeys,
  useBusinessUnitReferenceLookup,
  usePlantReferenceLookup,
  useUomReferenceLookup,
} from './reference-lookups';

const PLANTS_PATH = '/mdm/plants';
const BUSINESS_UNITS_PATH = '/mdm/business-units';
const UOMS_PATH = '/mdm/uoms';

const isExactly = (request: Request, pathname: string): boolean =>
  new URL(request.url).pathname === pathname;

const recordingFetch = (routes: StubRoute[]): { fetch: StubFetch; urls: URL[] } => {
  const urls: URL[] = [];
  const stub = createStubFetch(routes);

  return {
    urls,
    fetch: async (request) => {
      urls.push(new URL(request.url));
      return stub(request);
    },
  };
};

describe('production-order reference lookups', () => {
  it('사업부, 공장, 단위를 읽으며 공장은 공장명으로 표시한다', async () => {
    const { fetch, urls } = recordingFetch([
      {
        match: (request) => isExactly(request, BUSINESS_UNITS_PATH),
        respond: () =>
          jsonResponse({
            items: [
              {
                businessUnitId: 2101,
                legalEntityId: 1101,
                businessUnitCode: 'BU-SYN-01',
                businessUnitName: 'Synthetic Unit',
                isActive: true,
              },
            ],
            page: { page: 1, size: 25, total: 1 },
          }),
      },
      {
        match: (request) => isExactly(request, PLANTS_PATH),
        respond: () =>
          jsonResponse({
            items: [
              {
                plantId: 3101,
                legalEntityId: 1101,
                businessUnitId: 2101,
                plantCode: 'PLANT-SYN-01',
                plantName: 'Synthetic Plant One',
                timezoneCode: 'Asia/Seoul',
                isActive: true,
              },
            ],
            page: { page: 1, size: 25, total: 1 },
          }),
      },
      {
        match: (request) => isExactly(request, UOMS_PATH),
        respond: () =>
          jsonResponse({
            items: [
              {
                uomId: 8101,
                uomCode: 'SYN-EA',
                uomName: 'Synthetic Each',
                decimalScale: 0,
                isActive: true,
              },
            ],
            page: { page: 1, size: 25, total: 2 },
          }),
      },
    ]);
    const { result } = renderHookWithProviders(
      () => ({
        businessUnits: useBusinessUnitReferenceLookup(),
        plants: usePlantReferenceLookup(),
        uoms: useUomReferenceLookup(),
      }),
      { fetch },
    );

    await waitFor(() => expect(result.current.businessUnits.entries).toHaveLength(1));
    await waitFor(() => expect(result.current.plants.entries).toHaveLength(1));
    await waitFor(() => expect(result.current.uoms.entries).toHaveLength(1));

    expect(result.current.businessUnits.entries).toEqual([
      { value: '2101', label: 'Synthetic Unit (BU-SYN-01)' },
    ]);
    expect(result.current.plants).toMatchObject({
      entries: [{ value: '3101', label: 'Synthetic Plant One' }],
      isLoading: false,
      isError: false,
      truncated: false,
    });
    expect(result.current.uoms).toMatchObject({
      entries: [{ value: '8101', label: 'SYN-EA' }],
      isLoading: false,
      isError: false,
      truncated: true,
    });
    expect(typeof result.current.plants.refetch).toBe('function');
    expect(typeof result.current.uoms.refetch).toBe('function');
    for (const url of urls) {
      expect(url.searchParams.get('includeInactive')).toBe('true');
    }
    const paged = urls.filter((url) => url.searchParams.has('size'));
    expect(urls.length - paged.length).toBe(2);
    expect(paged.map((url) => `${url.pathname} ${url.searchParams.get('page')}`)).toEqual([
      `${UOMS_PATH} 1`,
      `${UOMS_PATH} 2`,
    ]);
    expect(productionOrderReferenceKeys.plants).not.toEqual(productionOrderReferenceKeys.uoms);
    expect(productionOrderReferenceKeys.businessUnits).not.toEqual(
      productionOrderReferenceKeys.plants,
    );
  });
});
