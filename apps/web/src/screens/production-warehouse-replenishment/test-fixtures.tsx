import type { DemandWorkOrder } from '@omf-mes/api-client';
import type { ReactElement } from 'react';
import userEvent from '@testing-library/user-event';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import type {
  MaterialIssueRequest,
  MaterialIssueRequestDetail,
  ReplenishmentArrival,
  ReplenishmentItem,
  ReplenishmentRun,
  ReplenishmentSettings,
} from './api-types';
import { ProductionWarehouseReplenishmentScreen } from './screen';
import { SessionProvider } from '../../patterns/session';

export const PLANT = {
  plantId: 8401,
  businessUnitId: 8301,
  legalEntityId: 8201,
  plantCode: 'G1',
  plantName: '합성 1공장',
  timezoneCode: 'Asia/Ho_Chi_Minh',
  isActive: true,
};

const warehouse = (
  id: number,
  code: string,
  name: string,
  isDefect = false,
  warehouseTypeCode = 'MATERIAL',
) => ({
  warehouseId: id,
  plantId: 8401,
  businessUnitId: 8301,
  warehouseCode: code,
  warehouseName: name,
  warehouseTypeCode,
  isExternal: false,
  isDefect,
  isActive: true,
});

export const WAREHOUSES = [
  warehouse(7001, 'SYN-PW-A', '합성 생산창고 A', false, 'PRODUCTION'),
  warehouse(7002, 'SYN-PW-B', '합성 생산창고 B', false, 'PRODUCTION'),
  warehouse(7101, 'SYN-MW-1', '합성 자재창고 1'),
  warehouse(7102, 'SYN-MW-2', '합성 자재창고 2'),
  warehouse(7199, 'SYN-NG', '합성 불량창고', true),
];

export const SETTINGS: ReplenishmentSettings = {
  plantDefaultRunTime: '01:00',
  plantDefaultSource: 'POLICY',
  serverEnabled: true,
  warehouses: [
    {
      warehouseId: 7001,
      warehouseCode: 'SYN-PW-A',
      warehouseName: '합성 생산창고 A',
      runTime: '07:00',
      effectiveRunTime: '07:00',
      versionNo: 2,
      lastRun: null,
      autoEnabled: true,
      autoFrom: '2026-11-01',
      autoChangedAt: '2026-10-31T01:00:00Z',
      autoChangedByName: '관리자',
    },
    {
      warehouseId: 7002,
      warehouseCode: 'SYN-PW-B',
      warehouseName: '합성 생산창고 B',
      runTime: null,
      effectiveRunTime: '01:00',
      versionNo: 1,
      lastRun: {
        runDate: '2026-11-05',
        status: 'DONE',
        finishedAt: '2026-11-04T18:00:30Z',
        createdRequestCount: 0,
        triggerCode: 'SCHEDULED',
        triggeredByUserName: null,
      },
      autoEnabled: false,
      autoFrom: null,
      autoChangedAt: null,
      autoChangedByName: null,
    },
  ],
};

const item = (id: number, code: string, name: string, uomId: number) => ({
  itemId: id,
  itemCode: code,
  itemName: name,
  itemTypeCode: 'RAW_MATERIAL',
  baseUomId: uomId,
  lotControlled: true,
  serialControlTypeCode: 'NONE',
  inspectionRequired: false,
  fifoPolicyCode: 'FIFO',
  negativeStockAllowed: false,
  isActive: true,
});

export const ITEMS = [
  item(601, 'SYN-IT-1', '합성 동선', 1),
  item(602, 'SYN-IT-2', '합성 라벨지', 2),
  item(603, 'SYN-IT-3', '합성 테이프', 2),
];

export const managedItem = (
  id: number,
  overrides: Partial<ReplenishmentItem> = {},
): ReplenishmentItem => ({
  replenishmentItemId: id,
  productionWarehouseId: 7001,
  productionWarehouseCode: 'SYN-PW-A',
  productionWarehouseName: '합성 생산창고 A',
  itemId: 601,
  itemCode: 'SYN-IT-1',
  itemName: '합성 동선',
  sourceWarehouseId: 7101,
  sourceWarehouseCode: 'SYN-MW-1',
  sourceWarehouseName: '합성 자재창고 1',
  reorderPointQty: 50,
  targetQty: 200,
  uomCode: 'KG',
  availableQty: 80,
  plannedQty: 40,
  usableQty: 40,
  inProgressQty: 0,
  belowPoint: true,
  versionNo: 3,
  ...overrides,
});

export const MANAGED: ReplenishmentItem[] = [
  managedItem(1, { belowPoint: false, availableQty: 260, plannedQty: 0, usableQty: 260 }),
  managedItem(2, {
    itemId: 602,
    itemCode: 'SYN-IT-2',
    itemName: '합성 라벨지',
    sourceWarehouseId: 7102,
    sourceWarehouseCode: 'SYN-MW-2',
    sourceWarehouseName: '합성 자재창고 2',
    reorderPointQty: 400,
    targetQty: 1000,
    uomCode: 'EA',
    availableQty: 160,
    plannedQty: 40,
    usableQty: 120,
    inProgressQty: 100,
  }),
];

export const PLANNED_STOCK = {
  items: [
    { sourceWarehouseId: 7001, itemId: 601, availableQty: 80, plannedQty: 40, freeQty: 40 },
    { sourceWarehouseId: 7001, itemId: 603, availableQty: 10, plannedQty: 0, freeQty: 10 },
    { sourceWarehouseId: 7101, itemId: 601, availableQty: 300, plannedQty: 40, freeQty: 260 },
    { sourceWarehouseId: 7102, itemId: 602, availableQty: 300, plannedQty: 0, freeQty: 300 },
    { sourceWarehouseId: 7102, itemId: 603, availableQty: 50, plannedQty: 50, freeQty: 0 },
  ].map((row) => ({
    ...row,
    itemCode: `SYN-IT-${String(row.itemId - 600)}`,
    itemName: '합성',
    shortageQty: 0,
    requests: [],
  })),
};

export const CLOSE_REASONS = [
  {
    codeValueId: 1,
    codeGroupId: 90,
    code: 'STOCK_OUT',
    codeName: '합성 자재 창고 결품',
    displayOrder: 1,
    isActive: true,
  },
  {
    codeValueId: 2,
    codeGroupId: 90,
    code: 'OTHER',
    codeName: '합성 기타',
    displayOrder: 9,
    isActive: true,
  },
  {
    codeValueId: 3,
    codeGroupId: 90,
    code: 'SYN_CUSTOM',
    codeName: '합성 고객 사유',
    displayOrder: 5,
    isActive: true,
  },
  {
    codeValueId: 4,
    codeGroupId: 90,
    code: 'SYN_OLD',
    codeName: '합성 지난 사유',
    displayOrder: 2,
    isActive: false,
  },
];

export const VARIANCE_REASONS = [
  {
    codeValueId: 11,
    codeGroupId: 91,
    code: 'SHORT_DELIVERY',
    codeName: '합성 덜 옴',
    displayOrder: 1,
    isActive: true,
  },
  {
    codeValueId: 12,
    codeGroupId: 91,
    code: 'DAMAGED',
    codeName: '합성 파손',
    displayOrder: 2,
    isActive: true,
  },
];

const arrivalLine = (goodsIssueLineId: number, itemId: number, qty: number, uomCode = 'KG') => ({
  goodsIssueLineId,
  itemId,
  itemCode: `SYN-IT-${String(itemId - 600)}`,
  itemName: itemId === 601 ? '합성 동선' : '합성 라벨지',
  lotId: goodsIssueLineId + 100,
  lotNo: `SYN-L-${String(goodsIssueLineId)}`,
  issueQty: qty,
  uomId: uomCode === 'KG' ? 1 : 2,
  uomCode,
});

export const arrival = (
  goodsIssueId: number,
  overrides: Partial<ReplenishmentArrival> = {},
): ReplenishmentArrival => ({
  goodsIssueId,
  goodsIssueNo: `SYN-GI-${String(goodsIssueId)}`,
  issuedAt: '2026-11-05T01:10:00Z',
  elapsedDays: 0,
  materialIssueRequestId: 2,
  issueRequestNo: 'SYN-MIR-02',
  replenishmentOriginCode: 'DIRECT',
  productionWarehouseId: 7001,
  productionWarehouseName: '합성 생산창고 A',
  destinationLocationId: 501,
  destinationLocationCode: 'SYN-STAGING',
  lines: [arrivalLine(goodsIssueId * 10, 601, 30)],
  ...overrides,
});

export const ARRIVALS: ReplenishmentArrival[] = [
  arrival(91),
  arrival(92, {
    elapsedDays: 4,
    issuedAt: '2026-11-01T09:30:00Z',
    lines: [arrivalLine(921, 601, 20), arrivalLine(922, 601, 10)],
  }),
  arrival(93, {
    replenishmentOriginCode: 'AUTO',
    destinationLocationId: 502,
    destinationLocationCode: 'SYN-A-01',
    lines: [arrivalLine(931, 601, 20), arrivalLine(932, 602, 50, 'EA')],
  }),
];

const runLine = (
  itemId: number,
  resultCode: ReplenishmentRun['lines'][number]['resultCode'],
  usableQty: number,
  requestedQty = 0,
  shortageQty = 0,
  issueRequestNo: string | null = null,
  basisCode: ReplenishmentRun['lines'][number]['basisCode'] = 'MANAGED',
  demandQty = 0,
): ReplenishmentRun['lines'][number] => ({
  itemId,
  itemCode: `SYN-IT-${String(itemId - 600)}`,
  itemName: `합성 품목 ${String(itemId - 600)}`,
  resultCode,
  usableQty,
  requestedQty,
  shortageQty,
  issueRequestNo,
  basisCode,
  demandQty,
});

export const RUNS: ReplenishmentRun[] = [
  {
    replenishmentRunId: 3,
    productionWarehouseId: 7001,
    productionWarehouseCode: 'SYN-PW-A',
    productionWarehouseName: '합성 생산창고 A',
    runDate: '2026-11-04',
    status: 'DONE',
    startedAt: '2026-11-04T00:00:10Z',
    finishedAt: '2026-11-04T00:00:30Z',
    checkedItemCount: 12,
    createdRequestCount: 2,
    triggerCode: 'SCHEDULED',
    triggeredByUserName: null,
    errorText: null,
    lines: [
      runLine(601, 'CREATED', 40, 160, 0, 'SYN-MIR-31'),
      runLine(602, 'SHORTAGE', 40, 100, 60, 'SYN-MIR-32', 'BOTH', 140),
      runLine(603, 'IN_PROGRESS', 60),
      runLine(604, 'NO_SOURCE_STOCK', 12),
    ],
  },
  {
    replenishmentRunId: 5,
    productionWarehouseId: 7001,
    productionWarehouseCode: 'SYN-PW-A',
    productionWarehouseName: '합성 생산창고 A',
    runDate: '2026-11-05',
    status: 'FAILED',
    startedAt: '2026-11-05T00:00:10Z',
    finishedAt: '2026-11-05T00:00:12Z',
    checkedItemCount: 0,
    createdRequestCount: 0,
    triggerCode: 'SCHEDULED',
    triggeredByUserName: null,
    errorText: '출고 자재 창고를 쓰지 않습니다',
    lines: [],
  },
  {
    replenishmentRunId: 6,
    productionWarehouseId: 7002,
    productionWarehouseCode: 'SYN-PW-B',
    productionWarehouseName: '합성 생산창고 B',
    runDate: '2026-11-05',
    status: 'DONE',
    startedAt: '2026-11-04T18:00:10Z',
    finishedAt: '2026-11-04T18:00:30Z',
    checkedItemCount: 5,
    createdRequestCount: 0,
    triggerCode: 'SCHEDULED',
    triggeredByUserName: null,
    errorText: null,
    lines: [],
  },
];

export const request = (
  id: number,
  overrides: Partial<MaterialIssueRequest> = {},
): MaterialIssueRequest => ({
  materialIssueRequestId: id,
  issueRequestNo: `SYN-MIR-${String(id).padStart(2, '0')}`,
  workOrderId: null,
  destinationLocationId: 501,
  destinationLocationName: '합성 적치 대기',
  statusCode: 'REGISTERED',
  displayStatus: 'RELEASED',
  requestTypeCode: 'REPLENISHMENT',
  replenishmentOriginCode: 'DIRECT',
  destinationWarehouseId: 7001,
  destinationWarehouseName: '합성 생산창고 A',
  sourceWarehouseId: 7101,
  sourceWarehouseName: '합성 자재창고 1',
  releasedAt: '2026-11-05T09:12:00+07:00',
  lineCount: 1,
  shortageQtyTotal: 0,
  dynamicShortageQtyTotal: 0,
  receiptSummary: { issuedCount: 0, receivedCount: 0 },
  replenishmentStatus: 'DISPATCHED',
  qtySummary: { requestedQty: 120, issuedQty: 0, closedQty: 0, uomCode: 'KG' },
  versionNo: 4,
  ...overrides,
});

export const REQUESTS: MaterialIssueRequest[] = [
  request(1, { replenishmentOriginCode: 'AUTO', urgent: true }),
  request(2, {
    displayStatus: 'IN_PROGRESS',
    replenishmentStatus: 'IN_PROGRESS',
    qtySummary: { requestedQty: 160, issuedQty: 100, closedQty: 0, uomCode: 'KG' },
    receiptSummary: { issuedCount: 2, receivedCount: 1 },
  }),
  request(3, {
    displayStatus: 'IN_PROGRESS',
    replenishmentStatus: 'IN_PROGRESS',
    lineCount: 2,
    qtySummary: null,
    destinationWarehouseId: 7002,
    destinationWarehouseName: '합성 생산창고 B',
    shortageQtyTotal: 200,
  }),
  request(4, {
    displayStatus: 'DONE',
    replenishmentStatus: 'REMAINDER_CLOSED',
    qtySummary: { requestedQty: 160, issuedQty: 100, closedQty: 60, uomCode: 'KG' },
    closeReasonCode: 'REMAINDER_CLOSED',
    closeReasonDetailCode: 'STOCK_OUT',
    closeRemark: '합성 납기 지연',
    closedAt: '2026-11-05T10:00:00+07:00',
    receiptSummary: { issuedCount: 1, receivedCount: 1 },
  }),
  request(5, { displayStatus: 'DONE', replenishmentStatus: 'COMPLETED', urgent: true }),
  request(6, {
    displayStatus: 'CANCELLED',
    statusCode: 'CANCELLED',
    replenishmentStatus: 'CANCELLED',
  }),
];

const line = (requestId: number, requested: number, picked: number, issued: number) => ({
  materialIssueRequestLineId: requestId * 10,
  materialIssueRequestId: requestId,
  lineNo: 1,
  itemId: 601,
  itemCode: 'SYN-IT-1',
  itemName: '합성 동선',
  uomId: 1,
  uomCode: 'KG',
  requestedQty: requested,
  pickedQty: picked,
  issuedQty: issued,
});

export const demandWorkOrder = (
  id: number,
  lineCode: string | null,
  overrides: Partial<DemandWorkOrder> = {},
): DemandWorkOrder => ({
  workOrderId: id,
  workOrderNo: `SYN-WO-${String(id)}`,
  planDate: '2026-11-06',
  plannedStartAt: null,
  productionLine:
    lineCode === null
      ? null
      : { productionLineId: id, lineCode, lineName: `합성 ${lineCode}`, nameVi: null },
  item: {
    itemId: 900 + id,
    itemCode: `SYN-FG-${String(id)}`,
    itemName: '합성 완제품',
    nameVi: null,
  },
  ...overrides,
});

export const detailOf = (id: number): MaterialIssueRequestDetail => {
  const base = REQUESTS.find((row) => row.materialIssueRequestId === id) ?? request(id);
  const lines =
    id === 2
      ? [line(2, 160, 100, 100)]
      : id === 3
        ? [{ ...line(3, 300, 120, 0), requiredQty: 250, packageQty: 100 }]
        : id === 4
          ? [line(4, 160, 100, 100)]
          : [line(id, 120, 0, 0)];
  const goodsIssues =
    id === 2
      ? [
          {
            goodsIssueId: 90,
            goodsIssueNo: 'SYN-GI-90',
            issuedAt: '2026-11-03T07:20:00Z',
            received: true,
            shopfloorReceiptId: 81,
          },
          {
            goodsIssueId: 91,
            goodsIssueNo: 'SYN-GI-91',
            issuedAt: '2026-11-05T01:10:00Z',
            received: false,
            shopfloorReceiptId: null,
          },
        ]
      : [];
  return { materialIssueRequest: { ...base, goodsIssues }, lines };
};

export interface Recorded {
  method: string;
  url: URL;
  body: unknown;
  key: string | null;
}

export interface SetupOptions {
  route?: string;
  settings?: ReplenishmentSettings;
  managed?: ReplenishmentItem[];
  respondWrite?: (
    method: string,
    path: string,
    body: unknown,
  ) => Response | Promise<Response> | undefined;
  history?: unknown[];
  warehouseHistory?: unknown[];
  runs?: ReplenishmentRun[];
  arrivals?: ReplenishmentArrival[];
  partialArrivals?: ReplenishmentArrival[];
  goodsIssues?: unknown[];
  incomingQty?: Record<number, number> | Response;
  returnPendingQty?: Record<number, number>;
  demand?: { request: DemandWorkOrder[]; line: DemandWorkOrder[] };
  screen?: ReactElement;
  dataRouter?: boolean;
}

const pathOf = (req: Request) => new URL(req.url).pathname;
const isGet = (req: Request, path: string | RegExp) =>
  req.method === 'GET' &&
  (typeof path === 'string' ? pathOf(req) === path : path.test(pathOf(req)));
const page = (items: unknown[]) => ({ items, page: { page: 1, size: 50, total: items.length } });

export const setupScreen = (options: SetupOptions = {}) => {
  const writes: Recorded[] = [];
  const gets: URL[] = [];
  const managed = options.managed ?? MANAGED;

  const routes: StubRoute[] = [
    {
      match: (req) => {
        if (req.method === 'GET') gets.push(new URL(req.url));
        return false;
      },
      respond: () => jsonResponse({}),
    },
    { match: (req) => isGet(req, '/mdm/plants'), respond: () => jsonResponse(page([PLANT])) },
    {
      match: (req) => isGet(req, '/logistics/replenishment-settings'),
      respond: () => jsonResponse(options.settings ?? SETTINGS),
    },
    {
      match: (req) => isGet(req, /^\/logistics\/replenishment-settings\/warehouses\/\d+\/history$/),
      respond: () => jsonResponse(page(options.warehouseHistory ?? [])),
    },
    {
      match: (req) => isGet(req, '/mdm/warehouses'),
      respond: () => jsonResponse(page(WAREHOUSES)),
    },
    {
      match: (req) => isGet(req, '/mdm/uoms'),
      respond: () =>
        jsonResponse(
          page([
            { uomId: 1, uomCode: 'KG', uomName: '킬로그램', isActive: true },
            { uomId: 2, uomCode: 'EA', uomName: '개', isActive: true },
          ]),
        ),
    },
    {
      match: (req) => isGet(req, /^\/mdm\/items\/\d+$/),
      respond: (req) => {
        const id = Number(pathOf(req).split('/').at(-1));
        return jsonResponse({ item: ITEMS.find((row) => row.itemId === id) ?? ITEMS[0] });
      },
    },
    { match: (req) => isGet(req, '/mdm/items'), respond: () => jsonResponse(page(ITEMS)) },
    {
      match: (req) => isGet(req, '/logistics/material-issue-requests/planned-stock'),
      respond: (req) => {
        const warehouseId = new URL(req.url).searchParams.get('sourceWarehouseId');
        return jsonResponse({
          items: PLANNED_STOCK.items.filter(
            (row) => warehouseId === null || String(row.sourceWarehouseId) === warehouseId,
          ),
        });
      },
    },
    {
      match: (req) => isGet(req, '/mdm/code-values'),
      respond: (req) =>
        jsonResponse(
          page(
            new URL(req.url).searchParams.get('codeGroupCode') === 'VARIANCE_REASON'
              ? VARIANCE_REASONS
              : CLOSE_REASONS,
          ),
        ),
    },
    {
      match: (req) => isGet(req, /^\/mdm\/locations\/\d+$/),
      respond: (req) => {
        const id = Number(pathOf(req).split('/').at(-1));
        return jsonResponse({
          location: {
            locationId: id,
            warehouseId: 7001,
            locationCode: id === 501 ? 'SYS-STAGING' : 'SYN-A-01',
            locationName: id === 501 ? 'SYS-STAGING' : '합성 A열 1칸',
            systemRoleCode: id === 501 ? 'PUTAWAY_STAGING' : null,
            isActive: true,
          },
          editability: {},
        });
      },
    },
    {
      match: (req) => isGet(req, '/logistics/replenishment-runs'),
      respond: () => jsonResponse(page(options.runs ?? RUNS)),
    },
    {
      match: (req) => isGet(req, '/logistics/replenishment-requests/arrivals'),
      respond: (req) => {
        const state = new URL(req.url).searchParams.get('receiptState');
        return jsonResponse(
          page(
            state === 'PARTIAL' ? (options.partialArrivals ?? []) : (options.arrivals ?? ARRIVALS),
          ),
        );
      },
    },
    {
      match: (req) => isGet(req, '/logistics/replenishment-requests/incoming'),
      respond: (req) => {
        const incoming = options.incomingQty ?? {};
        if (incoming instanceof Response) return incoming;

        return jsonResponse({
          items: (new URL(req.url).searchParams.get('itemIds') ?? '').split(',').map((id) => ({
            itemId: Number(id),
            notIssuedQty: incoming[Number(id)] ?? 0,
            onTheWayQty: 0,
            incomingQty: incoming[Number(id)] ?? 0,
            returnPendingQty: options.returnPendingQty?.[Number(id)] ?? 0,
          })),
        });
      },
    },
    {
      match: (req) => isGet(req, '/logistics/replenishment-items'),
      respond: (req) => {
        const query = new URL(req.url).searchParams;
        const warehouseId = query.get('productionWarehouseId');
        const rows = managed.filter(
          (row) =>
            (warehouseId === null || String(row.productionWarehouseId) === warehouseId) &&
            (query.get('belowPointOnly') !== 'true' || row.belowPoint),
        );
        return jsonResponse(page(rows));
      },
    },
    {
      match: (req) => isGet(req, /^\/logistics\/material-issue-requests\/\d+\/history$/),
      respond: () => jsonResponse({ items: options.history ?? [] }),
    },
    {
      match: (req) => isGet(req, /^\/logistics\/material-issue-requests\/\d+$/),
      respond: (req) => {
        const found = detailOf(Number(pathOf(req).split('/').at(-1)));
        const withIssues =
          options.goodsIssues === undefined
            ? found
            : {
                ...found,
                materialIssueRequest: {
                  ...found.materialIssueRequest,
                  goodsIssues: options.goodsIssues,
                },
              };
        const { demand } = options;
        return jsonResponse(
          demand === undefined
            ? withIssues
            : {
                materialIssueRequest: {
                  ...withIssues.materialIssueRequest,
                  demandWorkOrders: demand.request,
                },
                lines: withIssues.lines.map((each) => ({
                  ...each,
                  demandWorkOrders: demand.line,
                })),
              },
        );
      },
    },
    {
      match: (req) => isGet(req, '/logistics/material-issue-requests'),
      respond: (req) => {
        const query = new URL(req.url).searchParams;
        if (query.get('hasUnreceivedIssue') === 'true') {
          return jsonResponse(page(REQUESTS.filter((row) => row.materialIssueRequestId === 2)));
        }
        const { demand } = options;
        return jsonResponse(
          page(
            demand === undefined
              ? REQUESTS
              : REQUESTS.map((row) => ({ ...row, demandWorkOrders: demand.request })),
          ),
        );
      },
    },
    {
      match: (req) => isGet(req, '/app/operation-policies'),
      respond: () => jsonResponse(page([])),
    },
    {
      match: (req) => req.method !== 'GET',
      respond: async (req) => {
        const text = await req.clone().text();
        const body: unknown = text === '' ? null : JSON.parse(text);
        const path = pathOf(req);
        writes.push({
          method: req.method,
          url: new URL(req.url),
          body,
          key: req.headers.get('Idempotency-Key'),
        });
        const custom = options.respondWrite?.(req.method, path, body);
        if (custom !== undefined) return custom;
        if (path === '/logistics/replenishment-requests') {
          return jsonResponse({ requests: [request(11)], skippedLines: [] }, { status: 201 });
        }
        if (path.endsWith(':close-remaining')) return jsonResponse(request(2));
        if (path.endsWith(':cancel')) return jsonResponse(detailOf(1));
        if (req.method === 'DELETE') return jsonResponse({ inProgressRequestCount: 0 });
        if (path.endsWith(':run')) return jsonResponse(RUNS[0]);
        if (path.endsWith('/auto')) {
          const sent = body as { enabled: boolean; start?: string };
          const id = Number(path.split('/').at(-2));
          const base = SETTINGS.warehouses.find((row) => row.warehouseId === id);
          return jsonResponse({
            warehouse: {
              ...base,
              autoEnabled: sent.enabled,
              autoFrom: sent.enabled
                ? sent.start === 'TODAY'
                  ? '2026-11-06'
                  : '2026-11-07'
                : null,
            },
            run: sent.start === 'NOW' ? RUNS[0] : null,
          });
        }
        if (path.startsWith('/logistics/replenishment-settings')) {
          return jsonResponse(SETTINGS.warehouses[0]);
        }
        if (path.startsWith('/app/operation-policies')) {
          return jsonResponse({ operationPolicyId: 1 }, { status: 201 });
        }
        return jsonResponse(managedItem(9), { status: req.method === 'POST' ? 201 : 200 });
      },
    },
  ];

  const { router } = renderWithProviders(
    <SessionProvider>
      {options.screen ?? <ProductionWarehouseReplenishmentScreen />}
    </SessionProvider>,
    {
      session: null,
      fetch: createStubFetch(routes),
      route: options.route ?? '/production/warehouse-replenishment',
      dataRouter: options.dataRouter,
    },
  );
  return { user: userEvent.setup(), writes, gets, router };
};

export const writesTo = (writes: readonly Recorded[], method: string, suffix: string) =>
  writes.filter((write) => write.method === method && write.url.pathname.endsWith(suffix));
