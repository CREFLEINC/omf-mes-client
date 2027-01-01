import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { rememberPopViewMode } from '../../patterns/pop-view-mode';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { deferred } from '../../test/deferred';
import { PopStockInquiryScreen } from './screen';
import { calendarWeek } from '../pop-work-history/period';

const t = messages.popStockInquiry;
const history = messages.popWorkHistory;
const material = messages.stockStatus.material;
const nav = messages.screenPatterns.pageNav;
const { preview } = messages.popMaterialLotLabel;

const IDENTITY: PopIdentity = {
  terminalId: 101,
  processes: [],
  equipment: null,
  workerNo: '3391',
  plantId: 1,
  warehouseId: 21,
};

const WAREHOUSES = [
  {
    warehouseId: 21,
    plantId: 1,
    warehouseCode: 'SYN-WH21',
    warehouseTypeCode: 'MATERIAL',
    warehouseName: '원자재 창고',
    isActive: true,
  },
  {
    warehouseId: 22,
    plantId: 1,
    warehouseCode: 'SYN-WH22',
    warehouseTypeCode: 'PRODUCTION',
    warehouseName: '부자재 창고',
    isActive: true,
  },
];

const SUMMARY = {
  itemCount: 1,
  lotCount: 2,
  onHandQty: 3000,
  availableQty: 2000,
  blockedQty: 1000,
  asOf: '2026-12-02T00:00:00Z',
};

interface Row {
  itemId: number;
  itemCode: string;
  itemName: string;
  lotId?: number;
  lotNo: string | null;
  [key: string]: unknown;
}

const balance = (fields: Record<string, unknown>): Row => ({
  groupBy: 'ITEM',
  itemId: 701,
  itemCode: 'SYN-ITEM-A',
  itemName: '합성 품목 A',
  ownershipTypeCode: 'OWN',
  ownerPartnerId: null,
  onHandQty: 3000,
  reservedQty: 0,
  pickedQty: 0,
  blockedQty: 1000,
  availableQty: 2000,
  uomId: 5,
  heldLotCount: 0,
  lotNo: null,
  locationCode: null,
  ...fields,
});

const ITEM_ROWS = [
  balance({ itemSpec: 'SYN-SPEC-A', unpickedRequestQty: 2500 }),
  balance({
    itemId: 702,
    itemCode: 'SYN-ITEM-B',
    itemName: '합성 품목 B',
    onHandQty: 500,
    availableQty: 500,
    blockedQty: 0,
    inTransitQty: 120,
  }),
];

const ITEM_A_LOTS = [
  balance({
    groupBy: 'LOCATION',
    lotId: 9001,
    lotNo: 'SYN-ITEM-A|1000|261201|SYN-P|0001',
    locationId: 61,
    locationCode: 'SYN-Z01-R001',
    onHandQty: 2000,
    availableQty: 2000,
    blockedQty: 0,
    qualityStatusCode: 'NORMAL',
  }),
  balance({
    groupBy: 'LOCATION',
    lotId: 9002,
    lotNo: 'SYN-ITEM-A|1000|261201|SYN-P|0002',
    locationId: 62,
    locationCode: 'SYN-STAGING',
    onHandQty: 1000,
    availableQty: 0,
    blockedQty: 1000,
    qualityStatusCode: 'INSPECTION_PENDING',
  }),
];

const ITEM_A_LAST_LOT = balance({
  groupBy: 'LOCATION',
  lotId: 9004,
  lotNo: 'SYN-ITEM-A|1000|261201|SYN-P|0003',
  locationId: 61,
  locationCode: 'SYN-Z01-R001',
  onHandQty: 500,
  availableQty: 500,
  blockedQty: 0,
  qualityStatusCode: 'NORMAL',
});

const ITEM_B_ARRIVING_LOT = balance({
  groupBy: 'LOCATION',
  itemId: 702,
  itemCode: 'SYN-ITEM-B',
  itemName: '합성 품목 B',
  lotId: 9003,
  lotNo: 'SYN-ITEM-B|120|261224|SYN-P|0001',
  locationId: 62,
  locationCode: 'SYN-STAGING',
  onHandQty: 0,
  availableQty: 0,
  blockedQty: 0,
  inTransitQty: 120,
  qualityStatusCode: 'NORMAL',
});

const LOCATIONS = [
  {
    locationId: 61,
    warehouseId: 21,
    parentLocationId: null,
    locationCode: 'SYN-Z01-R001',
    locationName: '1열 1단',
    isActive: true,
    isLeaf: true,
  },
  {
    locationId: 62,
    warehouseId: 21,
    parentLocationId: null,
    locationCode: 'SYN-STAGING',
    locationName: '적치 대기',
    isActive: true,
    isLeaf: true,
  },
];

const placeOf = (locationId: number, locationCode: string, aliasName: string | null = null) => ({
  locationId,
  locationCode,
  locationName: locationCode,
  aliasName,
});

const ZONE = placeOf(50, 'SYN-Z01', 'A');
const RACK = placeOf(51, 'SYN-Z01-R01', 'A-01');

const LOCATION_STOCKS = [
  { location: placeOf(62, 'SYN-STAGING', '적치 대기'), zone: null, rack: null, level: null },
  { location: placeOf(61, 'SYN-Z01-R001', '1열 1단'), zone: ZONE, rack: RACK, level: '1' },
].map((row) => ({
  ...row,
  stock: ITEM_A_LOTS.find((lot) => lot['locationId'] === row.location.locationId) ?? null,
}));

const LOCATION_LAST_ROW = {
  location: placeOf(63, 'SYN-Z01-R002', '1열 2단'),
  zone: ZONE,
  rack: RACK,
  level: '2',
  stock: { ...ITEM_A_LAST_LOT, locationId: 63 },
};

const pathOf = (request: Request): string => new URL(request.url).pathname;
const searchOf = (request: Request): URLSearchParams => new URL(request.url).searchParams;

interface Sent {
  path: string;
  search: URLSearchParams;
  body: unknown;
}

interface Options {
  historyCalls?: URLSearchParams[];
  balanceCalls?: URLSearchParams[];
  locationCalls?: URLSearchParams[];
  locationTotal?: number;
  identity?: PopIdentity;
  sent?: Sent[];
  materialCalls?: URLSearchParams[];
  lotTypeCode?: string;
  hasNoBom?: boolean;
  itemTotal?: number;
  lotTotal?: number;
  beforeLotLookup?: (lotNo: string | null) => Promise<void>;
  movementCalls?: { path: string; search: URLSearchParams }[];
}

const MOVEMENT_ITEM = {
  itemId: 701,
  itemCode: 'SYN-ITEM-A',
  itemName: '합성 품목 A',
  uomCode: 'EA',
  issuedQty: 1200,
  receivedQty: 1000,
  issueInTransitQty: 0,
  differenceQty: 200,
  returnedQty: 0,
  returnReceivedQty: 0,
  resultCode: 'QTY_DIFFERENCE',
};

const MOVEMENT_DOCUMENT = {
  documentTypeCode: 'GOODS_ISSUE',
  documentNo: 'SYN-GI-0001',
  businessDate: '2026-12-02',
  directionCode: 'ISSUE',
  statusCode: 'DIFFERENCE',
  lateDays: 0,
  sentQty: 1200,
  receivedQty: 1000,
};

const movementBody = (path: string): Record<string, unknown> => {
  const page = { page: 1, size: 50, total: 1 };

  if (path === '/logistics/warehouse-movements') {
    return {
      items: [MOVEMENT_ITEM],
      page,
      resultCounts: {
        QTY_DIFFERENCE: 1,
        RECEIPT_LATE: 0,
        RETURN_LATE: 0,
        IN_TRANSIT: 0,
        MATCHED: 0,
      },
    };
  }
  if (path === '/logistics/warehouse-movement-documents') {
    return {
      items: [
        {
          ...MOVEMENT_DOCUMENT,
          itemId: 701,
          itemCode: 'SYN-ITEM-A',
          itemName: '합성 품목 A',
          uomCode: 'EA',
          fromWarehouseId: 21,
          fromWarehouseCode: 'SYN-WH21',
          fromWarehouseName: '원자재 창고',
          toWarehouseId: 22,
          toWarehouseCode: 'SYN-WH22',
          toWarehouseName: '부자재 창고',
          inTransitQty: 0,
          differenceQty: 200,
        },
      ],
      page,
      statusCounts: { DIFFERENCE: 1, LATE: 0, IN_TRANSIT: 0, RECEIVED: 0 },
    };
  }
  return {
    item: MOVEMENT_ITEM,
    stock: {
      openingQty: 0,
      receivedQty: 1000,
      productionIssuedQty: 0,
      returnedQty: 0,
      otherQty: 0,
      calculatedQty: 1000,
      systemQty: 1000,
      differenceQty: 0,
      inTransitQty: 0,
    },
    documents: [
      {
        ...MOVEMENT_DOCUMENT,
        documentLineId: 1,
        carryUnitName: null,
        carryUnitCount: null,
        openDifferenceQty: 200,
        differenceReasonName: '파손',
        approvalPending: false,
        versionNo: 1,
        shopfloorReceiptId: null,
        shopfloorReceiptVersionNo: null,
      },
    ],
  };
};

const historyEnd = (warehouseId: number, inventoryStatusCode: string) => ({
  warehouseId,
  warehouseCode: `SYN-WH${String(warehouseId)}`,
  warehouseName: '합성 창고',
  locationId: 61,
  locationCode: 'SYN-Z01-R001',
  locationAliasName: null,
  qualityStatusCode: 'NORMAL',
  inventoryStatusCode,
  qtyAfterTransaction: null,
});

const historyLine = (inventoryTransactionLineId: number, fields: Record<string, unknown>) => ({
  inventoryTransactionLineId,
  inventoryTransactionId: inventoryTransactionLineId,
  businessDate: '2026-12-02',
  lineNo: 1,
  transactionNo: `SYN-TX-${String(inventoryTransactionLineId)}`,
  sourceDocumentTypeCode: 'GOODS_ISSUE',
  sourceDocumentId: 1,
  statusCode: 'POSTED',
  occurredAt: '2026-12-02T01:00:00Z',
  reversalOfTransactionId: null,
  itemId: 701,
  itemCode: 'SYN-ITEM-A',
  itemName: '합성 품목 A',
  lotId: 9001,
  lotNo: 'SYN-ITEM-A|1000|261201|SYN-P|0001',
  uomCode: 'EA',
  from: null,
  to: null,
  ...fields,
});

const HISTORY_LINES = [
  historyLine(4, {
    transactionTypeCode: 'GOODS_ISSUE',
    directionCode: 'MOVE',
    qty: 700,
    from: historyEnd(22, 'AVAILABLE'),
    to: historyEnd(21, 'IN_TRANSIT'),
  }),
  historyLine(3, {
    transactionTypeCode: 'LOT_SPLIT',
    directionCode: 'OUT',
    qty: 600,
    from: historyEnd(21, 'AVAILABLE'),
  }),
  historyLine(2, {
    transactionTypeCode: 'SHOPFLOOR_RECEIPT',
    directionCode: 'OUT',
    qty: 500,
    reversalOfTransactionId: 1,
    from: historyEnd(21, 'AVAILABLE'),
  }),
  historyLine(1, {
    transactionTypeCode: 'SHOPFLOOR_RECEIPT',
    directionCode: 'IN',
    qty: 500,
    to: historyEnd(21, 'AVAILABLE'),
  }),
];

const routes = (options: Options): StubRoute[] => [
  {
    match: (request) => pathOf(request) === '/inventory/transaction-lines',
    respond: (request) => {
      options.historyCalls?.push(searchOf(request));
      return jsonResponse({
        items: HISTORY_LINES,
        page: { page: 1, size: 50, total: HISTORY_LINES.length },
      });
    },
  },
  {
    match: (request) => pathOf(request).startsWith('/logistics/warehouse-movement'),
    respond: (request) => {
      options.movementCalls?.push({ path: pathOf(request), search: searchOf(request) });
      return jsonResponse(movementBody(pathOf(request)));
    },
  },
  {
    match: (request) => pathOf(request) === '/mdm/warehouses',
    respond: () => jsonResponse({ items: WAREHOUSES, page: { total: 2 } }),
  },
  {
    match: (request) => pathOf(request) === '/mdm/uoms',
    respond: () => jsonResponse({ items: [{ uomId: 5, uomCode: 'EA', uomName: '개' }] }),
  },
  {
    match: (request) =>
      pathOf(request) === '/mdm/code-values' &&
      searchOf(request).get('codeGroupCode') === 'REISSUE_REASON',
    respond: () =>
      jsonResponse({
        items: [
          { codeValueId: 9, code: 'DAMAGED', codeName: '훼손', displayOrder: 1, isActive: true },
        ],
        page: { page: 1, size: 50, total: 1 },
      }),
  },
  {
    match: (request) => pathOf(request) === '/app/printers',
    respond: () =>
      jsonResponse({
        items: [
          {
            printerName: 'syn-label-printer',
            displayName: '합성 라벨 프린터',
            status: 'READY',
            statusMessage: '대기 중',
            isDefault: true,
            supportedDocumentTypeCodes: ['MATERIAL_LOT_LABEL', 'PRODUCTION_LOT_LABEL'],
          },
        ],
      }),
  },
  {
    match: (request) => /^\/trace\/lots\/\d+$/u.test(pathOf(request)),
    respond: (request) => {
      const lotId = Number(pathOf(request).split('/').at(-1));
      const row = ITEM_A_LOTS.find((each) => each.lotId === lotId);
      options.sent?.push({ path: pathOf(request), search: searchOf(request), body: null });
      return jsonResponse({
        lot: {
          lotId,
          lotNo: row?.lotNo,
          lotTypeCode: options.lotTypeCode ?? 'MATERIAL',
          itemId: 701,
          initialQty: 1000,
          uomId: 5,
        },
        externalIdentifiers: [
          { identifierTypeCode: 'SUPPLIER_LOT', externalIdentifier: `SYN-SUP-LOT-${lotId}` },
        ],
      });
    },
  },
  {
    match: (request) => pathOf(request) === '/logistics/material-lots/lookup',
    respond: (request) => {
      options.sent?.push({ path: pathOf(request), search: searchOf(request), body: null });
      return jsonResponse({ message: '없는 LOT' }, { status: 404 });
    },
  },
  {
    match: (request) => pathOf(request) === '/app/document-issues' && request.method === 'POST',
    respond: async (request) => {
      const body = (await request.json()) as {
        documentTypeCode: string;
        targets: { targetId: number }[];
      };
      const targetId = body.targets[0]?.targetId ?? 0;
      options.sent?.push({ path: pathOf(request), search: searchOf(request), body });
      return jsonResponse(
        {
          items: [
            {
              documentIssueLogId: 7000 + targetId,
              documentTypeCode: body.documentTypeCode,
              issueSeq: 2,
              target: { targetTypeCode: 'LOT', targetId, displayName: 'SYN' },
              printOutcome: 'PENDING',
            },
          ],
        },
        { status: 201 },
      );
    },
  },
  {
    match: (request) => /:report-print$/u.test(pathOf(request)),
    respond: async (request) => {
      options.sent?.push({ path: 'report', search: searchOf(request), body: await request.json() });
      return jsonResponse({});
    },
  },
  {
    match: (request) => pathOf(request) === '/mdm/code-values',
    respond: () =>
      jsonResponse({
        items: [
          { codeValueId: 1, code: 'NORMAL', codeName: '정상', displayOrder: 1, isActive: true },
          {
            codeValueId: 2,
            code: 'INSPECTION_PENDING',
            codeName: '검사 대기',
            displayOrder: 2,
            isActive: true,
          },
        ],
        page: { page: 1, size: 200, total: 2 },
      }),
  },
  {
    match: (request) => pathOf(request) === '/inventory/balances',
    respond: (request) => {
      const search = searchOf(request);
      options.balanceCalls?.push(search);
      const page = (items: unknown[], summary = SUMMARY, total = items.length) =>
        jsonResponse({
          summary,
          items,
          page: { page: 1, size: 20, total },
          expiryUnknownCount: 0,
        });

      const blockedOnly = search.get('blockedOnly') === 'true';

      if (search.get('groupBy') === 'ITEM') {
        const itemId = search.get('itemId');
        const q = search.get('q') ?? '';
        return page(
          ITEM_ROWS.filter(
            (row) =>
              (itemId === null || String(row.itemId) === itemId) &&
              `${row.itemCode} ${row.itemName}`.includes(q) &&
              (!blockedOnly || Number(row.blockedQty) > 0),
          ),
          SUMMARY,
          options.itemTotal,
        );
      }
      if (options.lotTotal !== undefined && search.get('page') === '2') {
        return page([ITEM_A_LAST_LOT], SUMMARY, options.lotTotal);
      }
      if (search.get('locationId') === '62') {
        return page([ITEM_A_LOTS[1]], { ...SUMMARY, lotCount: 1, itemCount: 1 });
      }
      if (search.get('itemId') === '702') return page([ITEM_B_ARRIVING_LOT]);
      if (blockedOnly && search.get('itemId') === '701') {
        const blocked = ITEM_A_LOTS.filter((row) => Number(row.blockedQty) > 0);
        return page(blocked, { ...SUMMARY, lotCount: blocked.length });
      }
      return page(search.get('itemId') === '701' ? ITEM_A_LOTS : [], SUMMARY, options.lotTotal);
    },
  },
  {
    match: (request) => pathOf(request) === '/inventory/location-stocks',
    respond: (request) => {
      const search = searchOf(request);
      options.locationCalls?.push(search);
      const items =
        search.get('page') === '2'
          ? [LOCATION_LAST_ROW]
          : LOCATION_STOCKS.filter(({ location }) =>
              location.aliasName?.includes(search.get('q') ?? ''),
            );
      return jsonResponse({
        items,
        page: { page: 1, size: 100, total: options.locationTotal ?? items.length },
        summary: { locationCount: items.length, lotCount: items.length },
      });
    },
  },
  {
    match: (request) => pathOf(request) === '/inventory/location-stock-zones',
    respond: (request) => {
      const isFound = '1열 1단'.includes(searchOf(request).get('q') ?? '');
      return jsonResponse({
        locationCount: isFound ? 2 : 0,
        unzonedCount: isFound ? 1 : 0,
        items: isFound
          ? [{ zone: ZONE, locationCount: 1, racks: [{ rack: RACK, locationCount: 1 }] }]
          : [],
      });
    },
  },
  {
    match: (request) => pathOf(request) === '/inventory/material-stocks',
    respond: (request) => {
      options.materialCalls?.push(searchOf(request));
      if (options.hasNoBom === true) {
        return jsonResponse(
          { errors: [{ scope: 'field', field: 'finishedItemId', code: 'INVALID', message: '-' }] },
          { status: 400 },
        );
      }
      return jsonResponse({
        items: [
          {
            itemId: 701,
            itemCode: 'SYN-ITEM-A',
            itemName: '합성 품목 A',
            itemSpec: null,
            uomId: 5,
            uomCode: 'EA',
            onHandQty: 3000,
            availableQty: 2000,
            inTransitQty: 750,
            openPurchaseQty: 0,
            status: 'SHORT',
            unitRequiredQty: 3,
            requiredQty: 3000,
            shortageQty: 1000,
          },
        ],
        page: { page: 1, size: 50, total: 1 },
        counts: { all: 1, none: 0, short: 1, enough: 0, notRequired: 0 },
        producibleQty: 666,
      });
    },
  },
  {
    match: (request) => pathOf(request) === '/mdm/locations',
    respond: (request) => {
      const code = searchOf(request).get('locationCode');
      const items =
        code === null ? LOCATIONS : LOCATIONS.filter((row) => row.locationCode === code);
      return jsonResponse({ items, page: { total: items.length } });
    },
  },
  {
    match: (request) => pathOf(request) === '/trace/lots',
    respond: async (request) => {
      const lotNo = searchOf(request).get('lotNo');
      await options.beforeLotLookup?.(lotNo);
      const lot = ITEM_A_LOTS.find((row) => row.lotNo === lotNo);
      return jsonResponse({
        items: lot === undefined ? [] : [{ lotId: lot.lotId, lotNo: lot.lotNo, itemId: 701 }],
        page: { total: lot === undefined ? 0 : 1 },
      });
    },
  },
  {
    match: (request) => pathOf(request) === '/mdm/items',
    respond: (request) => {
      const q = searchOf(request).get('q');
      if (searchOf(request).getAll('itemTypeCode').length > 0) {
        return jsonResponse({
          items: [{ itemId: 801, itemCode: 'SYN-FIN-1', itemName: '합성 완제품' }],
          page: { total: 1 },
        });
      }
      const items = ITEM_ROWS.filter(
        (row) => q !== null && `${row.itemCode} ${row.itemName}`.includes(q),
      ).map((row) => ({
        itemId: row.itemId,
        itemCode: row.itemCode,
        itemName: row.itemName,
      }));
      return jsonResponse({ items, page: { total: items.length } });
    },
  },
];

const renderScreen = (options: Options = {}) =>
  renderWithProviders(
    <PopIdentityProvider value={options.identity ?? IDENTITY}>
      <PopStockInquiryScreen />
      <PuToastHost />
    </PopIdentityProvider>,
    { fetch: createStubFetch(routes(options)), route: '/pop/stock' },
  );

const shellPrints = (): string[] => {
  const printed: string[] = [];

  window.pop = {
    rendition: {
      save: (bytes: Uint8Array) => {
        printed.push(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));

        return Promise.resolve('/tmp/x.tspl');
      },
    },
  } as unknown as typeof window.pop;

  return printed;
};

afterEach(() => {
  vi.restoreAllMocks();
  delete (window as { pop?: unknown }).pop;
  window.localStorage.removeItem('omf-mes.pop.view-mode');
});

describe('P-06-02 재고 조회', () => {
  it('고른 LOT 의 라벨을 사유와 함께 한 장씩 다시 찍는다', async () => {
    const user = userEvent.setup();
    const printed = shellPrints();
    const sent: Sent[] = [];
    renderScreen({ sent });

    await user.click(await screen.findByRole('cell', { name: 'SYN-ITEM-A' }));
    await screen.findByRole('cell', { name: 'SYN-ITEM-A|1000|261201|SYN-P|0002' });
    await user.click(screen.getByRole('checkbox', { name: t.detail.selectAll }));
    await user.keyboard('{F9}');

    const dialog = await screen.findByRole('dialog');

    expect(within(dialog).getByText(t.bar.target(2))).toBeInTheDocument();
    await user.click(await within(dialog).findByText('훼손'));
    await user.click(within(dialog).getByRole('button', { name: history.bar.reprint }));

    expect(await screen.findByText(history.result.printed(2))).toBeInTheDocument();
    expect(
      sent.filter((each) => each.path === '/app/document-issues').map((each) => each.body),
    ).toEqual([
      {
        documentTypeCode: 'MATERIAL_LOT_LABEL',
        targets: [{ targetTypeCode: 'LOT', targetId: 9001, lotId: 9001 }],
        reissueReasonCode: 'DAMAGED',
        printerName: 'syn-label-printer',
      },
      {
        documentTypeCode: 'MATERIAL_LOT_LABEL',
        targets: [{ targetTypeCode: 'LOT', targetId: 9002, lotId: 9002 }],
        reissueReasonCode: 'DAMAGED',
        printerName: 'syn-label-printer',
      },
    ]);
    const lookup = sent.find((each) => each.path === '/logistics/material-lots/lookup');
    expect(lookup?.search.get('plantId')).toBe('1');
    expect(lookup?.search.get('lotNo')).toBe('SYN-ITEM-A|1000|261201|SYN-P|0001');
    expect(sent.filter((each) => each.path === 'report').map((each) => each.body)).toEqual([
      { outcome: 'SUCCEEDED' },
      { outcome: 'SUCCEEDED' },
    ]);
    expect(printed).toHaveLength(2);
    expect(printed[0]).toContain('SYN-SUP-LOT-9001');
    expect(printed[1]).toContain('SYN-SUP-LOT-9002');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /F9/u })).toBeDisabled();
    });
  });

  it.each([
    ['pc', 'MATERIAL'],
    ['pop', 'PRODUCTION'],
  ] as const)(
    '%s 모드에서 고른 %s LOT 의 라벨을 발행 기록 없이 보인다',
    async (mode, lotTypeCode) => {
      rememberPopViewMode(mode);
      const user = userEvent.setup();
      const sent: Sent[] = [];
      renderScreen({ sent, lotTypeCode, identity: { ...IDENTITY, workerNo: null } });
      const [first, second] = ITEM_A_LOTS.map((lot) => lot.lotNo ?? '');
      const previewButton = () => screen.getByRole('button', { name: preview.title });

      await user.click(await screen.findByText('SYN-ITEM-A'));
      await user.click(await screen.findByRole('checkbox', { name: t.detail.select(first ?? '') }));
      await user.click(previewButton());

      const dialog = await screen.findByRole('dialog', { name: preview.title });
      expect(await within(dialog).findByRole('img', { name: first })).toBeInTheDocument();
      expect(sent.some((each) => each.path === '/app/document-issues')).toBe(false);

      await user.click(within(dialog).getByRole('button', { name: preview.close }));
      await user.click(screen.getByRole('checkbox', { name: t.detail.select(second ?? '') }));
      expect(previewButton()).toBeDisabled();
    },
  );

  it('완제품으로 그 완제품의 자재 재고를 조회하고 고른 자재의 LOT 을 보인다', async () => {
    const user = userEvent.setup();
    const materialCalls: URLSearchParams[] = [];
    const balanceCalls: URLSearchParams[] = [];
    renderScreen({ materialCalls, balanceCalls });

    await user.type(await screen.findByRole('combobox', { name: t.finished.label }), 'FIN');
    await user.click(await screen.findByRole('option', { name: /SYN-FIN-1/u }));
    const grid = await screen.findByRole('table', { name: t.materialTable });

    expect(await within(grid).findByRole('cell', { name: material.status.inStock })).toBeVisible();
    expect(within(grid).getByRole('cell', { name: '750' })).toBeInTheDocument();

    expect(Object.fromEntries(materialCalls.at(-1) ?? [])).toMatchObject({
      plantId: '1',
      warehouseId: '21',
      finishedItemId: '801',
    });
    expect(materialCalls.at(-1)?.has('productionQty')).toBe(false);

    await user.click(
      screen.getByRole('button', { name: new RegExp(material.status.inStock, 'u') }),
    );
    await waitFor(() => {
      expect(materialCalls.at(-1)?.get('status')).toBe('SHORT,ENOUGH');
    });

    await user.click(await within(grid).findByRole('cell', { name: 'SYN-ITEM-A' }));
    await screen.findByRole('cell', { name: 'SYN-ITEM-A|1000|261201|SYN-P|0001' });
    expect(balanceCalls.at(-1)?.get('itemId')).toBe('701');
    expect(balanceCalls.at(-1)?.get('sort')).toBe('lotCreatedAt');
  });

  it('기본 BOM 이 없는 완제품은 그 사유를 보인다', async () => {
    const user = userEvent.setup();
    renderScreen({ hasNoBom: true });

    await user.type(await screen.findByRole('combobox', { name: t.finished.label }), 'FIN');
    await user.click(await screen.findByRole('option', { name: /SYN-FIN-1/u }));

    expect(await screen.findByText(t.empty.noBom)).toBeInTheDocument();
  });

  it('LOT 번호를 스캔하면 그 품목을 열고 그 LOT 을 고른다', async () => {
    const user = userEvent.setup();
    renderScreen();

    await user.type(
      await screen.findByRole('textbox', { name: t.search.label }),
      'SYN-ITEM-A|1000|261201|SYN-P|0001{Enter}',
    );

    await waitFor(() => {
      expect(
        screen.getByRole('checkbox', {
          name: t.detail.select('SYN-ITEM-A|1000|261201|SYN-P|0001'),
        }),
      ).toBeChecked();
    });
    expect(screen.getByRole('textbox', { name: t.search.label })).toHaveValue('');
  });

  it('코드가 맞지 않는 검색어는 품목명까지 찾도록 서버에 보낸다', async () => {
    const user = userEvent.setup();
    const balanceCalls: URLSearchParams[] = [];
    renderScreen({ balanceCalls });

    await user.type(await screen.findByRole('textbox', { name: t.search.label }), '합성');
    await user.keyboard('{F8}');

    await waitFor(() => {
      expect(balanceCalls.at(-1)?.get('q')).toBe('합성');
    });
  });

  it('품목별 재고의 열을 관리웹과 같은 순서로 둔다', async () => {
    renderScreen();

    const grid = await screen.findByRole('table', { name: t.itemTable.label });
    const headers = within(grid)
      .getAllByRole('columnheader')
      .map((each) => each.textContent);

    expect(headers).toEqual([
      t.columns.no,
      t.columns.itemCode,
      t.columns.itemName,
      messages.common.itemSpec,
      t.columns.uom,
      t.itemTable.available,
      t.columns.unpickedRequest,
      messages.stockStatus.material.table.afterRequestQty,
      messages.stockStatus.material.table.shortageQty,
      t.itemTable.onHand,
      t.itemTable.blocked,
      t.itemTable.inTransit,
      messages.stockStatus.material.table.status,
      t.columns.lastTransactionAt,
    ]);
  });

  it('품목별 재고에 규격과 출고 요청 수량, 요청보다 모자란 수량을 보인다', async () => {
    renderScreen();

    const row = (await screen.findByRole('cell', { name: 'SYN-SPEC-A' })).closest('tr');
    expect(within(row as HTMLElement).getByText('2,500')).toBeInTheDocument();
    expect(within(row as HTMLElement).getByText('-500')).toBeInTheDocument();
    expect(within(row as HTMLElement).getByText('500')).toHaveClass('psi-bad');
  });

  it('머리글을 누르면 그 열로 정렬하고 다시 누르면 순서를 뒤집으며 초기화하면 처음 순서로 돌아간다', async () => {
    const user = userEvent.setup();
    const balanceCalls: URLSearchParams[] = [];
    renderScreen({ balanceCalls });
    const lastSort = () => balanceCalls.at(-1)?.get('sort') ?? null;

    const grid = await screen.findByRole('table', { name: t.itemTable.label });
    const onHand = within(grid).getByRole('columnheader', { name: t.itemTable.onHand });
    await user.click(within(onHand).getByRole('button'));
    await waitFor(() => {
      expect(lastSort()).toBe('onHandQty,desc');
    });
    await user.click(within(onHand).getByRole('button'));
    await waitFor(() => {
      expect(lastSort()).toBe('onHandQty,asc');
    });
    expect(onHand).toHaveAttribute('aria-sort', 'ascending');

    await user.click(screen.getByRole('button', { name: t.search.reset }));
    expect(onHand).toHaveAttribute('aria-sort', 'none');
  });

  it('LOT 순서를 바꿔도 라벨을 출력하려고 고른 LOT 은 그대로다', async () => {
    const user = userEvent.setup();
    const balanceCalls: URLSearchParams[] = [];
    renderScreen({ balanceCalls });
    const lot = { name: t.detail.select('SYN-ITEM-A|1000|261201|SYN-P|0002') };

    await user.click(await screen.findByRole('cell', { name: 'SYN-ITEM-A' }));
    await user.click(await screen.findByRole('checkbox', lot));
    const grid = screen.getByRole('table', { name: t.detail.label });
    await user.click(within(grid).getByRole('button', { name: t.detail.onHand }));

    await waitFor(() => {
      expect(balanceCalls.at(-1)?.get('sort')).toBe('onHandQty,desc');
    });
    expect(balanceCalls.at(-1)?.get('itemId')).toBe('701');
    expect(await screen.findByRole('checkbox', lot)).toBeChecked();
  });

  describe('PC 모드 쪽 이동', () => {
    const navOf = (label: string) => {
      const section = screen.getByRole('table', { name: label }).closest('section');
      if (section === null) throw new Error('목록 구역이 없습니다.');

      return within(within(section).getByRole('navigation', { name: nav.label }));
    };

    it('100건씩 받고 다음 쪽 번호를 이어서 매기며 정렬이나 건수를 바꾸면 첫 쪽으로 돌아간다', async () => {
      const user = userEvent.setup();
      const balanceCalls: URLSearchParams[] = [];
      renderScreen({ balanceCalls, itemTotal: 250 });
      const lastPage = () => {
        const search = balanceCalls.at(-1);

        return [search?.get('page'), search?.get('size')];
      };

      await screen.findByRole('cell', { name: 'SYN-ITEM-A' });
      const items = navOf(t.itemTable.label);
      expect(lastPage()).toEqual(['1', '100']);
      expect(items.getByText(nav.position(1, 3))).toBeInTheDocument();
      expect(items.getByRole('button', { name: nav.prev })).toBeDisabled();

      await user.click(items.getByRole('button', { name: nav.last }));
      await waitFor(() => {
        expect(lastPage()).toEqual(['3', '100']);
      });
      expect(await screen.findByRole('cell', { name: '201' })).toBeInTheDocument();
      expect(navOf(t.itemTable.label).getByRole('button', { name: nav.next })).toBeDisabled();

      await user.click(
        within(screen.getByRole('table', { name: t.itemTable.label })).getByRole('button', {
          name: t.itemTable.onHand,
        }),
      );
      await waitFor(() => {
        expect(lastPage()).toEqual(['1', '100']);
      });

      await user.click(navOf(t.itemTable.label).getByRole('button', { name: nav.next }));
      await user.selectOptions(
        navOf(t.itemTable.label).getByRole('combobox', { name: nav.pageSize }),
        '200',
      );
      await waitFor(() => {
        expect(lastPage()).toEqual(['1', '200']);
      });
    });

    it('최근 입출고 기간을 서버에 보내고 보고 있는 쪽만 받는다', async () => {
      const user = userEvent.setup();
      const balanceCalls: URLSearchParams[] = [];
      renderScreen({ balanceCalls, itemTotal: 250 });
      const { from, to } = calendarWeek();
      const calls = () =>
        balanceCalls.map((search) => [
          search.get('page'),
          search.get('size'),
          search.get('lastTransactionDateFrom'),
          search.get('lastTransactionDateTo'),
        ]);

      await screen.findByRole('cell', { name: 'SYN-ITEM-A' });
      await user.click(navOf(t.itemTable.label).getByRole('button', { name: nav.next }));
      await waitFor(() => {
        expect(calls()).toHaveLength(2);
      });
      const [field] = screen.getAllByRole('group', { name: history.period.by.moved });
      await user.click(
        within(field as HTMLElement).getByRole('button', { name: history.period.units.week }),
      );
      await waitFor(() => {
        expect(calls()).toHaveLength(3);
      });
      await user.click(navOf(t.itemTable.label).getByRole('button', { name: nav.next }));
      await waitFor(() => {
        expect(calls()).toEqual([
          ['1', '100', null, null],
          ['2', '100', null, null],
          ['1', '100', from, to],
          ['2', '100', from, to],
        ]);
      });
    });

    it('위치별 보기는 고른 조건을 서버에 보내고 조건을 바꾸면 첫 쪽으로 돌아간다', async () => {
      const user = userEvent.setup();
      const locationCalls: URLSearchParams[] = [];
      renderScreen({ locationCalls, locationTotal: 250 });
      const expectSent = async (expected: Record<string, string>) => {
        await waitFor(() => {
          expect(Object.fromEntries(locationCalls.at(-1) ?? [])).toEqual({
            warehouseId: '21',
            size: '100',
            ...expected,
          });
        });
      };
      const zones = messages.popLocationLabel.zone;

      await user.click(await screen.findByRole('button', { name: t.views.location }));
      await expectSent({ stock: 'ALL', page: '1' });

      await screen.findByRole('cell', { name: '1열 1단' });
      const headers = within(screen.getByRole('table', { name: t.locationTable.stockTitle }))
        .getAllByRole('columnheader')
        .map((each) => each.textContent);
      expect(headers[headers.indexOf(t.detail.quality) + 1]).toBe(t.detail.lotNo);
      await user.click(navOf(t.locationTable.stockTitle).getByRole('button', { name: nav.next }));
      await expectSent({ stock: 'ALL', page: '2' });
      expect(await screen.findByRole('cell', { name: '101' })).toBeInTheDocument();

      const tree = within(screen.getByRole('list', { name: zones.heading }));
      await user.click(tree.getByRole('button', { name: new RegExp(zones.none, 'u') }));
      await expectSent({ stock: 'ALL', unzoned: 'true', page: '1' });

      await user.click(tree.getByRole('button', { name: new RegExp(zones.name('A'), 'u') }));
      await expectSent({ stock: 'ALL', scopeLocationId: '50', page: '1' });
      await user.click(tree.getByRole('button', { name: /A-01/u }));
      await expectSent({ stock: 'ALL', scopeLocationId: '51', page: '1' });

      await user.selectOptions(
        screen.getByRole('combobox', { name: t.locationTable.stock }),
        t.locationTable.stocks.stocked,
      );
      await user.selectOptions(
        screen.getByRole('combobox', { name: t.lotStatus.label }),
        await screen.findByRole('option', { name: '검사 대기' }),
      );
      await expectSent({
        stock: 'STOCKED',
        scopeLocationId: '51',
        qualityStatusCode: 'INSPECTION_PENDING',
        page: '1',
      });
    });

    it('위치별 보기의 전체 선택은 보고 있는 쪽의 LOT 만 고르고 쪽을 넘겨도 유지한다', async () => {
      const user = userEvent.setup();
      renderScreen({ locationTotal: 101 });

      await user.click(await screen.findByRole('button', { name: t.views.location }));
      await user.click(await screen.findByRole('button', { name: /A-01|A 구역/u }));
      await screen.findByRole('cell', { name: '1열 1단' });
      await user.click(screen.getByRole('checkbox', { name: t.detail.selectAll }));
      expect(screen.getByText(t.counts.picked(2))).toBeInTheDocument();

      await user.click(navOf(t.locationTable.stockTitle).getByRole('button', { name: nav.next }));
      expect(await screen.findByRole('cell', { name: '101' })).toBeInTheDocument();
      expect(screen.getByText(t.counts.picked(2))).toBeInTheDocument();
      expect(screen.getByRole('checkbox', { name: t.detail.selectAll })).not.toBeChecked();

      await user.click(screen.getByRole('checkbox', { name: t.detail.selectAll }));
      expect(screen.getByText(t.counts.picked(3))).toBeInTheDocument();
    });

    it('LOT 상세에서 쪽을 넘겨도 라벨을 출력하려고 고른 LOT 을 유지한다', async () => {
      const user = userEvent.setup();
      renderScreen({ lotTotal: 101 });

      await user.click(await screen.findByRole('cell', { name: 'SYN-ITEM-A' }));
      await screen.findByRole('cell', { name: 'SYN-ITEM-A|1000|261201|SYN-P|0002' });
      await user.click(screen.getByRole('checkbox', { name: t.detail.selectAll }));
      expect(screen.getByText(t.counts.picked(2))).toBeInTheDocument();

      await user.click(navOf(t.detail.label).getByRole('button', { name: nav.next }));
      expect(await screen.findByRole('cell', { name: '101' })).toBeInTheDocument();
      expect(screen.getByText(t.counts.picked(2))).toBeInTheDocument();

      await user.click(
        screen.getByRole('checkbox', {
          name: t.detail.select('SYN-ITEM-A|1000|261201|SYN-P|0003'),
        }),
      );
      expect(screen.getByText(t.counts.picked(3))).toBeInTheDocument();
    });
  });

  it('방향키로 품목 줄을 옮기면 그 품목의 LOT 을 조회한다', async () => {
    const user = userEvent.setup();
    const balanceCalls: URLSearchParams[] = [];
    renderScreen({ balanceCalls });

    await screen.findByRole('cell', { name: 'SYN-ITEM-B' });
    await user.click(screen.getByRole('textbox', { name: t.search.label }));
    await user.keyboard('{ArrowDown}{ArrowDown}');

    await waitFor(() => {
      expect(balanceCalls.at(-1)?.get('itemId')).toBe('702');
    });
  });

  it('창고 단말은 PC 화면, 그 밖의 단말은 터치 화면으로 열고 설정한 보기 방식이 먼저다', async () => {
    const first = renderScreen();
    expect(await screen.findByRole('textbox', { name: t.search.label })).toBeInTheDocument();
    first.unmount();

    const second = renderScreen({ identity: { ...IDENTITY, warehouseId: null } });
    expect(await screen.findByRole('textbox', { name: t.scan.label })).toBeInTheDocument();
    second.unmount();

    rememberPopViewMode('pop');
    renderScreen();
    expect(await screen.findByRole('textbox', { name: t.scan.label })).toBeInTheDocument();
  });

  it('PC 위치별 보기는 일부만 입력한 위치 이름으로 찾는다', async () => {
    rememberPopViewMode('pc');
    const user = userEvent.setup();
    const locationCalls: URLSearchParams[] = [];
    renderScreen({ locationCalls });

    await user.click(await screen.findByRole('button', { name: t.views.location }));
    const table = await screen.findByRole('table', { name: t.locationTable.stockTitle });
    expect(await within(table).findByText('적치 대기')).toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: t.search.label }), '1열{Enter}');
    await waitFor(() => {
      expect(screen.queryByText('적치 대기')).not.toBeInTheDocument();
    });
    expect(
      within(screen.getByRole('table', { name: t.locationTable.stockTitle })).getByText('1열 1단'),
    ).toBeInTheDocument();
    expect(locationCalls.at(-1)?.get('q')).toBe('1열');
  });

  it.each(['pc', 'pop'] as const)(
    '%s 모드의 LOT별 재고에서 이동 중인 LOT 의 수량을 보인다',
    async (mode) => {
      rememberPopViewMode(mode);
      const user = userEvent.setup();
      renderScreen();

      await user.click(await screen.findByText('SYN-ITEM-B'));
      await waitFor(() => {
        const lots = within(screen.getByRole('table', { name: t.detail.label }));

        expect(lots.getByRole('columnheader', { name: t.itemTable.inTransit })).toBeInTheDocument();
        expect(lots.getByRole('cell', { name: '120' })).toBeInTheDocument();
      });
    },
  );

  it('창고가 없는 단말은 PC 모드에서도 완제품 조건을 보이지 않는다', async () => {
    rememberPopViewMode('pc');
    renderScreen({ identity: { ...IDENTITY, warehouseId: null } });

    expect(await screen.findByRole('textbox', { name: t.search.label })).toBeInTheDocument();
    expect(screen.queryByText(t.finished.label)).not.toBeInTheDocument();
  });

  it('POP 모드에서도 고른 품목의 LOT 을 등록한 순서로 보인다', async () => {
    rememberPopViewMode('pop');
    const user = userEvent.setup();
    const balanceCalls: URLSearchParams[] = [];
    renderScreen({ balanceCalls });

    await user.click(await screen.findByRole('button', { name: 'SYN-ITEM-A' }));
    expect(await screen.findByRole('table', { name: t.detail.label })).toBeInTheDocument();
    expect(balanceCalls.at(-1)?.get('itemId')).toBe('701');
    expect(balanceCalls.at(-1)?.get('sort')).toBe('lotCreatedAt');
  });

  it('POP 모드에서 품목명 일부로 찾으면 그 글자로 재고를 거르고 하나뿐이면 바로 연다', async () => {
    const user = userEvent.setup();
    const balanceCalls: URLSearchParams[] = [];
    rememberPopViewMode('pop');
    renderScreen({ balanceCalls });

    await user.type(await screen.findByLabelText(t.scan.label), '품목 B{Enter}');

    await waitFor(() => {
      expect(balanceCalls.some((search) => search.get('q') === '품목 B')).toBe(true);
      expect(balanceCalls.at(-1)?.get('itemId')).toBe('702');
    });
    expect(screen.queryByRole('button', { name: 'SYN-ITEM-A' })).not.toBeInTheDocument();
  });

  it.each(['pop', 'pc'] as const)(
    '%s 모드에서 늦게 온 앞 LOT 의 응답이 마지막에 스캔한 LOT 을 덮지 않는다',
    async (mode) => {
      const user = userEvent.setup();
      const first = deferred<undefined>();
      const asked: (string | null)[] = [];
      const [firstLot, lastLot] = ITEM_A_LOTS.map((row) => String(row.lotNo));
      rememberPopViewMode(mode);
      renderScreen({
        beforeLotLookup: async (lotNo) => {
          asked.push(lotNo);
          if (lotNo === firstLot) await first.promise;
        },
      });

      const label = mode === 'pc' ? t.search.label : t.scan.label;
      await user.type(
        await screen.findByRole('textbox', { name: label }),
        `${String(firstLot)}{Enter}${String(lastLot)}{Enter}`,
      );
      expect(await screen.findByText(t.filter.lot(String(lastLot)))).toBeInTheDocument();
      first.resolve(undefined);
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(asked).toEqual([firstLot, lastLot]);
      expect(screen.getByText(t.filter.lot(String(lastLot)))).toBeInTheDocument();
    },
  );

  it('POP 모드에서 맞는 품목이 하나도 없으면 목록은 두고 없다고 알린다', async () => {
    const user = userEvent.setup();
    const balanceCalls: URLSearchParams[] = [];
    rememberPopViewMode('pop');
    renderScreen({ balanceCalls });

    await user.type(await screen.findByLabelText(t.scan.label), 'UNKNOWN{Enter}');

    expect(await screen.findByText(t.scan.notFound('UNKNOWN'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'SYN-ITEM-A' })).toBeInTheDocument();
    expect(balanceCalls.every((search) => search.get('q') === null)).toBe(true);
  });

  it('POP 모드에서 보류만 보기를 켜면 보류 재고가 있는 품목과 보류 LOT 만 서버에 묻는다', async () => {
    const user = userEvent.setup();
    const balanceCalls: URLSearchParams[] = [];
    rememberPopViewMode('pop');
    renderScreen({ balanceCalls });

    await screen.findByRole('button', { name: 'SYN-ITEM-B' });
    await user.click(screen.getByRole('checkbox', { name: t.blockedOnly }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'SYN-ITEM-B' })).not.toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'SYN-ITEM-A' }));

    const grid = await screen.findByRole('table', { name: t.detail.label });
    expect(within(grid).getByText('검사 대기')).toBeInTheDocument();
    expect(within(grid).queryByText('정상')).not.toBeInTheDocument();
    expect(screen.getByText(t.summary.lots(1))).toBeInTheDocument();

    const blockedCalls = balanceCalls.filter((search) => search.get('blockedOnly') === 'true');
    expect(blockedCalls.map((search) => [search.get('groupBy'), search.get('page')])).toEqual([
      ['ITEM', '1'],
      ['LOCATION', '1'],
    ]);
    expect(blockedCalls.every((search) => search.get('includeZero') !== 'true')).toBe(true);
    expect(
      balanceCalls.filter(
        (search) => search.get('groupBy') === 'LOCATION' && search.get('blockedOnly') === null,
      ),
    ).toHaveLength(1);
  });

  it('보류만 보기를 켠 채 LOT 을 스캔하면 보류가 아니어도 그 LOT 을 보인다', async () => {
    const user = userEvent.setup();
    rememberPopViewMode('pop');
    renderScreen();

    await user.click(await screen.findByRole('checkbox', { name: t.blockedOnly }));
    await user.type(
      screen.getByLabelText(t.scan.label),
      'SYN-ITEM-A|1000|261201|SYN-P|0001{Enter}',
    );

    expect(
      await screen.findByRole('checkbox', {
        name: t.detail.select('SYN-ITEM-A|1000|261201|SYN-P|0001'),
      }),
    ).toBeChecked();
    expect(screen.getByRole('checkbox', { name: t.blockedOnly })).not.toBeChecked();
  });

  it.each(['pop', 'pc'] as const)(
    '%s 모드에서 LOT 번호를 누르면 라벨 선택은 그대로 두고 선택한 창고의 입출고 내역을 연다',
    async (mode) => {
      const user = userEvent.setup();
      const historyCalls: URLSearchParams[] = [];
      const lotNo = 'SYN-ITEM-A|1000|261201|SYN-P|0001';
      const { codeNames, reversalOf } = messages.stockStatus.history;
      const types = codeNames.transactionType;
      rememberPopViewMode(mode);
      renderScreen({ historyCalls });

      await user.click(
        mode === 'pop'
          ? await screen.findByRole('button', { name: 'SYN-ITEM-A' })
          : await screen.findByRole('cell', { name: 'SYN-ITEM-A' }),
      );
      await user.click(await screen.findByRole('button', { name: lotNo }));

      const dialog = await screen.findByRole('dialog', { name: t.lotHistory.title });
      await waitFor(() => {
        expect(within(dialog).getAllByRole('row')).toHaveLength(HISTORY_LINES.length + 1);
      });
      const [, moving, split, canceled, received] = within(dialog).getAllByRole('row');
      const receipt = types.SHOPFLOOR_RECEIPT ?? '';
      expect(moving).toHaveTextContent(`${types.GOODS_ISSUE ?? ''}${t.itemTable.inTransit}700`);
      expect(split).toHaveTextContent(`${types.LOT_SPLIT ?? ''}−600`);
      expect(canceled).toHaveTextContent(`${reversalOf(receipt)}−500`);
      expect(received).toHaveTextContent(`${receipt}+500`);
      expect(historyCalls[0]?.get('lotId')).toBe('9001');
      expect(historyCalls[0]?.get('warehouseId')).toBe('21');
      expect(historyCalls[0]?.has('excludeLotRestructure')).toBe(false);

      await user.click(
        within(dialog).getByRole('button', { name: messages.popUniform.dialog.close }),
      );
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByRole('checkbox', { name: t.detail.select(lotNo) })).not.toBeChecked();
    },
  );

  describe('창고 간 수불', () => {
    const openMovement = async (warehouseId: number | null) => {
      const user = userEvent.setup();
      const movementCalls: NonNullable<Options['movementCalls']> = [];
      window.localStorage.setItem('omf-mes.pop.view-mode', 'pc');
      renderScreen({ identity: { ...IDENTITY, warehouseId }, movementCalls });
      await user.click(await screen.findByRole('button', { name: t.views.movement }));
      return { user, movementCalls };
    };

    it('자재 창고 단말은 그 창고에서 오간 품목과 고른 품목의 상세를 조회한다', async () => {
      const { user, movementCalls } = await openMovement(21);

      await user.click(await screen.findByText('SYN-ITEM-A'));

      await waitFor(() => {
        expect(movementCalls.map((each) => each.path)).toEqual([
          '/logistics/warehouse-movements',
          '/logistics/warehouse-movements/701',
        ]);
      });
      for (const { search } of movementCalls) {
        expect(search.get('plantId')).toBe('1');
        expect(search.get('materialWarehouseId')).toBe('21');
        expect(search.get('productionWarehouseId')).toBeNull();
      }
    });

    it('생산 창고 단말은 생산 창고 조건과 고른 상태로 전표별 수불을 조회한다', async () => {
      const { user, movementCalls } = await openMovement(22);
      const movement = messages.warehouseMovement;

      await screen.findByText('SYN-ITEM-A');
      await user.click(screen.getByRole('button', { name: movement.view.DOCUMENT }));
      await screen.findByText('SYN-GI-0001');
      await user.click(
        screen.getByRole('button', { name: `${movement.documentStatus.DIFFERENCE} 1` }),
      );

      await waitFor(() => {
        const last = movementCalls.at(-1);

        expect(last?.path).toBe('/logistics/warehouse-movement-documents');
        expect(last?.search.get('productionWarehouseId')).toBe('22');
        expect(last?.search.get('materialWarehouseId')).toBeNull();
        expect(last?.search.get('statusCode')).toBe('DIFFERENCE');
      });
    });

    it('창고를 고르기 전에는 조회하지 않는다', async () => {
      const { movementCalls } = await openMovement(null);

      await screen.findByText(t.movement.awaitingWarehouse);
      expect(movementCalls).toEqual([]);
    });
  });
});
