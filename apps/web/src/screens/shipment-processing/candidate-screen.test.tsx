import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import {
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { pickDate } from '../../test/date-picker';
import { ShipmentProcessingCandidateScreen } from './candidate-screen';
import { SessionProvider } from '../../patterns/session';

const t = {
  submit: '출하 처리',
  processedToast: '출하가 미확정 상태로 생성되었습니다.',
};

const shipmentRequest = (overrides: Record<string, unknown> = {}) => ({
  shipmentRequestId: 501,
  shipmentRequestNo: 'SYN-SR-501',
  customerId: 601,
  shipToPartnerId: 602,
  requestedShipDate: '2026-08-28',
  statusCode: 'SYN-PENDING-SHIPMENT',
  shipmentProgressCode: 'PICKED',
  shippingInspectionStatusCode: 'PASSED',
  ...overrides,
});

const line = (overrides: Record<string, unknown> = {}) => ({
  shipmentRequestLineId: 701,
  lineNo: 1,
  itemId: 910001,
  requestedQty: 100,
  allocatedQty: 100,
  pickedQty: 100,
  shippedQty: 0,
  uomId: 920001,
  shippingInspectionRequired: false,
  picks: [
    {
      lotId: 1001,
      lotNo: 'SYN-LOT-1001',
      pickedQty: 60,
      uomId: 920001,
      pickedAt: '2026-09-01T00:00:00Z',
    },
    {
      lotId: 1002,
      lotNo: 'SYN-LOT-1002',
      pickedQty: 40,
      uomId: 920001,
      pickedAt: '2026-09-01T00:00:00Z',
    },
  ],
  ...overrides,
});

const jsonRoute = (
  method: string,
  pathname: string,
  body: unknown,
  status = 200,
  matchExtra?: (url: URL) => boolean,
): StubRoute => ({
  match: (request) => {
    const url = new URL(request.url);
    return request.method === method && url.pathname === pathname && (matchExtra?.(url) ?? true);
  },
  respond: () => jsonResponse(body, { status }),
});

const baseRoutes = (): StubRoute[] => [
  jsonRoute('GET', '/mdm/partners', {
    items: [
      { partnerId: 601, partnerCode: 'CUS-01', partnerName: 'Synthetic Customer', isActive: true },
    ],
    page: { page: 1, size: 200, total: 1 },
  }),
  jsonRoute('GET', '/mdm/workers', {
    items: [{ workerId: 801, workerNo: 'W-801', workerName: 'Synthetic Worker', isActive: true }],
    page: { page: 1, size: 200, total: 1 },
  }),
  jsonRoute('GET', '/mdm/warehouses', {
    items: [
      {
        warehouseId: 1001,
        plantId: 1,
        businessUnitId: 1,
        warehouseCode: 'WH-01',
        warehouseName: 'Synthetic Warehouse',
        warehouseTypeCode: 'PRODUCT',
        isExternal: false,
        isDefect: false,
        isActive: true,
      },
    ],
    page: { page: 1, size: 200, total: 1 },
  }),
  jsonRoute('GET', '/logistics/shipment-requests', {
    items: [shipmentRequest({ lines: [line()] })],
    page: { page: 1, size: 20, total: 1 },
  }),
  jsonRoute('GET', '/logistics/shipment-requests/501', shipmentRequest({ lines: [line()] })),
  ...[
    { lotId: 1001, lotNo: 'SYN-LOT-1001', itemId: 910001, held: false, expiryDate: null },
    { lotId: 1002, lotNo: 'SYN-LOT-1002', itemId: 910001, held: true, expiryDate: null },
  ].map((lot) =>
    jsonRoute(
      'GET',
      '/trace/lots',
      { items: [lot], page: { page: 1, size: 1, total: 1 } },
      200,
      (url) => url.searchParams.get('lotNo') === lot.lotNo,
    ),
  ),
];

const recordingFetch = (
  routes: StubRoute[],
): { fetch: StubFetch; posts: { url: URL; headers: Headers; body: unknown }[] } => {
  const posts: { url: URL; headers: Headers; body: unknown }[] = [];
  const withPostCapture: StubFetch = async (request) => {
    if (request.method === 'POST') {
      posts.push({
        url: new URL(request.url),
        headers: request.headers,
        body: await request.clone().json(),
      });
    }
    const route = routes.find((candidate) => candidate.match(request));
    if (route === undefined)
      throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
    return route.respond(request);
  };
  return { fetch: withPostCapture, posts };
};

const searchAndSelect = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await pickDate(user, screen.getByLabelText('출하일 시작'), '2026-08-24');
  await user.click(screen.getByRole('button', { name: '조회' }));
  await user.click(await screen.findByRole('button', { name: 'SYN-SR-501 선택' }));
};

describe('ShipmentProcessingCandidateScreen', () => {
  it('전 관문을 채우고 확정하면 Idempotency-Key만 싣고 전송하고, 성공 시 미확정 토스트를 낸다(C-5)', async () => {
    const user = userEvent.setup();
    const routes = [
      ...baseRoutes(),
      jsonRoute(
        'POST',
        '/logistics/shipments',
        {
          shipmentId: 9001,
          shipmentNo: 'SYN-SH-9001',
          shipmentRequestId: 501,
          warehouseId: 1001,
          statusCode: 'UNCONFIRMED',
          lines: [],
        },
        201,
      ),
    ];
    const { fetch, posts } = recordingFetch(routes);
    renderWithProviders(
      <SessionProvider>
        <ShipmentProcessingCandidateScreen />
      </SessionProvider>,
      { session: null, fetch },
    );

    await searchAndSelect(user);
    await user.click(await screen.findByRole('button', { name: 'LOT 추가' }));
    await user.click(screen.getByRole('combobox', { name: /LOT/ }));
    await user.click(screen.getByRole('option', { name: 'SYN-LOT-1001' }));
    await user.type(screen.getByLabelText('출하수량'), '100');
    await user.type(screen.getByLabelText(/수량 · 라인 1/), '100');

    await waitFor(() => expect(screen.getByRole('button', { name: t.submit })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: t.submit }));

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: t.submit }));

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.url.pathname).toBe('/logistics/shipments');
    expect(posts[0]?.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/i);
    expect(posts[0]?.headers.has('If-Match')).toBe(false);
    expect(posts[0]?.headers.has('X-Worker-No')).toBe(false);
    expect(posts[0]?.body).toMatchObject({
      shipmentRequestId: 501,
      warehouseId: 1001,
      expedited: false,
      lines: [
        {
          shipmentRequestLineId: 701,
          shippedQty: 100,
          allocations: [{ lotId: 1001, allocatedQty: 100 }],
        },
      ],
    });

    expect(await screen.findByText(t.processedToast)).toBeVisible();
    expect(screen.getByText('출하작업지시를 선택하세요.')).toBeInTheDocument();
  });
});
