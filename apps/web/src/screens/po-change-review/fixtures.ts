import { createStubFetch, jsonResponse, type StubFetch } from '../../test/api-harness';

export interface PoChangeStubOptions {
  acknowledgeResponse?: () => Response;
  omitEtag?: boolean;
  producedQty?: number | null;
  listStatus?: number;
  lastChange?: 'default' | 'absent' | 'empty';
}

let sent: Request[] = [];

export const requestsSent = (): Request[] => sent;
export const requestedPaths = (): string[] =>
  sent.map((request) => {
    const url = new URL(request.url);
    return `${url.pathname}${url.search}`;
  });

const productionOrderBase = {
  productionOrderId: 31,
  productionOrderNo: 'SYNTH-PO-0031',
  itemId: 5001,
  orderQty: 4000,
  uomId: 7001,
  dueDate: '2026-08-20',
  statusCode: 'CODE-A',
  versionNo: 3,
};

const lastChangeBody = (mode: NonNullable<PoChangeStubOptions['lastChange']>) =>
  mode === 'absent'
    ? {}
    : {
        lastChange: {
          receivedAt: '2026-08-05T09:12:00+09:00',
          changedFields:
            mode === 'empty'
              ? []
              : [
                  {
                    field: 'ORDER_QTY',
                    label: '수량',
                    beforeText: '5000',
                    afterText: '4000',
                    beforeQty: 5000,
                  },
                  {
                    field: 'DUE_DATE',
                    label: '납기',
                    beforeText: '2026-08-20',
                    afterText: '2026-08-20',
                    beforeQty: null,
                  },
                ],
        },
      };

export const poChangeStub = (options: PoChangeStubOptions = {}): StubFetch => {
  sent = [];
  const producedQty = options.producedQty === undefined ? 1200 : options.producedQty;
  const productionOrder = {
    ...productionOrderBase,
    ...lastChangeBody(options.lastChange ?? 'default'),
  };

  const workOrder = {
    workOrderId: 13,
    workOrderNo: 'SYNTH-WO-013',
    productionPlanId: 1,
    routingOperationId: 1,
    itemId: 5001,
    orderQty: 3000,
    uomId: 7001,
    workOrderTypeCode: 'CODE-C',
    statusCode: 'CODE-B',
    versionNo: 4,
    ...(producedQty === null ? {} : { progress: { goodQty: producedQty } }),
  };

  const routes = [
    {
      match: (request: Request) =>
        new URL(request.url).pathname === '/planning/production-orders' && request.method === 'GET',
      respond: () =>
        options.listStatus === undefined
          ? jsonResponse({ items: [productionOrder], page: { page: 1, size: 50, total: 1 } })
          : new Response('', { status: options.listStatus }),
    },
    {
      match: (request: Request) =>
        /^\/planning\/production-orders\/\d+$/.test(new URL(request.url).pathname),
      respond: () =>
        jsonResponse(productionOrder, {
          headers: options.omitEtag === true ? {} : { ETag: '"3"' },
        }),
    },
    {
      match: (request: Request) => new URL(request.url).pathname === '/production/work-orders',
      respond: () => jsonResponse({ items: [workOrder], page: { page: 1, size: 50, total: 1 } }),
    },
    {
      match: (request: Request) => new URL(request.url).pathname === '/mdm/uoms',
      respond: () =>
        jsonResponse({
          items: [{ uomId: 7001, uomCode: 'EA', isActive: true }],
          page: { page: 1, size: 50, total: 1 },
        }),
    },
    {
      match: (request: Request) => new URL(request.url).pathname === '/mdm/code-values',
      respond: () =>
        jsonResponse({
          items: [{ code: 'CODE-B', codeName: '합성 상태 B', isActive: true }],
          page: { page: 1, size: 100, total: 1 },
        }),
    },
    {
      match: (request: Request) => new URL(request.url).pathname.endsWith(':acknowledge'),
      respond: () => options.acknowledgeResponse?.() ?? jsonResponse({ productionOrderId: 31 }),
    },
  ];

  const stub = createStubFetch(routes);

  return async (request: Request) => {
    sent.push(request.clone());
    return stub(request);
  };
};

export const acknowledgeRequests = (): Request[] =>
  sent.filter((request) => request.method === 'POST' && request.url.endsWith(':acknowledge'));
