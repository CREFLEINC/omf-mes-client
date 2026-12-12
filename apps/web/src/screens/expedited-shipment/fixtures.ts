import { createStubFetch, jsonResponse, type StubFetch } from '../../test/api-harness';

export interface ExpeditedStubOptions {
  lotStatusCode?: string;
  lotHeld?: boolean | undefined;
  omitHeld?: boolean;
  manyWarehouses?: boolean;
  dividedWarehouse?: boolean;
  dividedWarehousesFail?: boolean;
  lineItemId?: number;
  allocatedQty?: number;
  shippedQty?: number;
  createResponse?: () => Response;
}

let sent: Request[] = [];

export const requestsSent = (): Request[] => sent;
export const requestedPaths = (): string[] =>
  sent.map((request) => {
    const url = new URL(request.url);
    return `${url.pathname}${url.search}`;
  });

const page = (total: number) => ({ page: 1, size: 100, total });

export const expeditedStub = (options: ExpeditedStubOptions = {}): StubFetch => {
  sent = [];

  const lot: Record<string, unknown> = {
    lotId: 9001,
    lotNo: 'SYNTH-LOT-0311',
    itemId: 5001,
    lotTypeCode: 'PRODUCTION',
    plantId: 1001,
    initialQty: 500,
    uomId: 7001,
    sourceTypeCode: 'PRODUCTION_ORDER',
    sourceId: 6001,
    statusCode: options.lotStatusCode ?? 'NORMAL',
    ...(options.omitHeld === true ? {} : { held: options.lotHeld ?? false }),
  };

  const shipmentRequest = {
    shipmentRequestId: 3001,
    shipmentRequestNo: 'SYNTH-SR-0470',
    customerId: 2101,
    shipToPartnerId: 2102,
    requestedShipDate: '2026-09-01',
    statusCode: 'CODE-A',
    shippingInspectionStatusCode: 'CODE-B',
    lines: [
      {
        shipmentRequestLineId: 4001,
        lineNo: 1,
        shipmentRequestId: 3001,
        itemId: options.lineItemId ?? 5001,
        requestedQty: 500,
        allocatedQty: options.allocatedQty ?? 500,
        pickedQty: 0,
        shippedQty: options.shippedQty ?? 200,
        uomId: 7001,
        shippingInspectionRequired: false,
      },
    ],
  };

  const dividedWarehouses =
    options.dividedWarehouse === true
      ? [
          {
            warehouseId: 2099,
            plantId: 1001,
            businessUnitId: 1,
            warehouseCode: 'SYNTH-WH-DIV',
            warehouseName: '합성 위치 나눈 창고',
            isActive: true,
          },
        ]
      : [];

  const warehouses = [
    ...(options.manyWarehouses === true
      ? [
          {
            warehouseId: 2001,
            plantId: 1001,
            businessUnitId: 1,
            warehouseCode: 'SYNTH-WH-1',
            warehouseName: '합성 창고 1',
            isActive: true,
          },
          {
            warehouseId: 2002,
            plantId: 1001,
            businessUnitId: 1,
            warehouseCode: 'SYNTH-WH-2',
            warehouseName: '합성 창고 2',
            isActive: true,
          },
        ]
      : [
          {
            warehouseId: 2001,
            plantId: 1001,
            businessUnitId: 1,
            warehouseCode: 'SYNTH-WH-1',
            warehouseName: '합성 창고 1',
            isActive: true,
          },
        ]),
    ...dividedWarehouses,
  ];

  const routes = [
    {
      match: (request: Request) => new URL(request.url).pathname === '/trace/lots',
      respond: () => jsonResponse({ items: [lot], page: page(1) }),
    },
    {
      match: (request: Request) =>
        new URL(request.url).pathname === '/logistics/shipment-requests' &&
        request.method === 'GET',
      respond: () => jsonResponse({ items: [shipmentRequest], page: page(1) }),
    },
    {
      match: (request: Request) =>
        new URL(request.url).pathname === '/logistics/shipment-requests/3001',
      respond: () => jsonResponse(shipmentRequest),
    },
    {
      match: (request: Request) => new URL(request.url).pathname === '/mdm/items/5001',
      respond: () =>
        jsonResponse({
          item: {
            itemId: 5001,
            itemCode: 'SYNTH-FG-0311',
            itemName: '합성 완제품',
            isActive: true,
          },
          editability: {},
        }),
    },
    {
      match: (request: Request) => new URL(request.url).pathname === '/mdm/uoms',
      respond: () =>
        jsonResponse({
          items: [{ uomId: 7001, uomCode: 'EA', isActive: true }],
          page: page(1),
        }),
    },
    {
      match: (request: Request) => new URL(request.url).pathname === '/mdm/warehouses',
      respond: (request: Request) => {
        if (new URL(request.url).searchParams.get('dividedOnly') !== 'true') {
          return jsonResponse({ items: warehouses, page: page(warehouses.length) });
        }
        if (options.dividedWarehousesFail === true) {
          return jsonResponse({ code: 'INTERNAL', message: '합성 오류' }, { status: 500 });
        }
        return jsonResponse({ items: dividedWarehouses, page: page(dividedWarehouses.length) });
      },
    },
    {
      match: (request: Request) =>
        new URL(request.url).pathname === '/logistics/shipments' && request.method === 'POST',
      respond: () =>
        options.createResponse?.() ??
        jsonResponse({ shipmentId: 8001, shipmentNo: 'SYNTH-SH-0001' }, { status: 201 }),
    },
  ];

  const stub = createStubFetch(routes);

  return async (request: Request) => {
    sent.push(request.clone());
    return stub(request);
  };
};
