// @vitest-environment jsdom

import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import {
  useShipmentRequestCandidates,
  useShipmentRequestDetail,
  type ShipmentProcessingCandidateFilters,
} from './queries';

const LIST_PATH = '/logistics/shipment-requests';

const filters = (
  overrides: Partial<ShipmentProcessingCandidateFilters> = {},
): ShipmentProcessingCandidateFilters => ({
  shipDateFrom: '2026-08-24',
  shipDateTo: '2026-08-31',
  pickingCompleteOnly: true,
  page: 1,
  ...overrides,
});

const request = (overrides: Record<string, unknown> = {}) => ({
  shipmentRequestId: 501,
  shipmentRequestNo: 'SYN-SR-501',
  customerId: 601,
  shipToPartnerId: 602,
  requestedShipDate: '2026-08-28',
  statusCode: 'SYN-STATUS',
  shipmentProgressCode: 'PICKED',
  shippingInspectionStatusCode: 'PASSED',
  ...overrides,
});

describe('useShipmentRequestCandidates', () => {
  it('shipDateFrom이 없으면 조회하지 않는다(L-3)', () => {
    const fetch = createStubFetch([]);
    const { result } = renderHookWithProviders(
      () => useShipmentRequestCandidates(filters({ shipDateFrom: null })),
      { fetch },
    );

    expect(result.current.fetchStatus).toBe('idle');
  });

  it('shipDateFrom이 있으면 목록을 옮긴다', async () => {
    let sent: URL | null = null;
    const fetch = createStubFetch([
      {
        match: (req) => req.method === 'GET' && new URL(req.url).pathname === LIST_PATH,
        respond: (req) => {
          sent = new URL(req.url);
          return jsonResponse({
            items: [request()],
            page: { page: 1, size: 20, total: 1 },
          });
        },
      },
    ]);
    const { result } = renderHookWithProviders(() => useShipmentRequestCandidates(filters()), {
      fetch,
    });

    await waitFor(() => {
      expect(result.current.data).toBeDefined();
    });

    expect(result.current.data?.items).toHaveLength(1);
    expect(result.current.data?.items[0]?.shipmentRequestId).toBe(501);
    expect(result.current.data?.items[0]?.lines).toBeNull();
    expect(sent).not.toBeNull();
    expect((sent as URL | null)?.searchParams.get('pickingCompleteOnly')).toBe('true');
    expect((sent as URL | null)?.searchParams.get('shippableRemainderOnly')).toBe('true');
  });
});

describe('useShipmentRequestDetail', () => {
  it('shipmentRequestId가 없으면 조회하지 않는다', () => {
    const fetch = createStubFetch([]);
    const { result } = renderHookWithProviders(() => useShipmentRequestDetail(null), { fetch });

    expect(result.current.fetchStatus).toBe('idle');
  });
});
