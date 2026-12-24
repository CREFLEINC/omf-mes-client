import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { PopStockInquiryScreen } from './screen';

const t = messages.popStockInquiry;
const history = messages.popWorkHistory;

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
    warehouseName: '원자재 창고',
    isActive: true,
  },
  {
    warehouseId: 22,
    plantId: 1,
    warehouseCode: 'SYN-WH22',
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
  balance({}),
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

const LOCATIONS = [
  {
    locationId: 61,
    warehouseId: 21,
    parentLocationId: null,
    locationCode: 'SYN-Z01-R001',
    locationName: '1열 1단',
    isActive: true,
  },
  {
    locationId: 62,
    warehouseId: 21,
    parentLocationId: null,
    locationCode: 'SYN-STAGING',
    locationName: '적치 대기',
    isActive: true,
  },
];

const pathOf = (request: Request): string => new URL(request.url).pathname;
const searchOf = (request: Request): URLSearchParams => new URL(request.url).searchParams;

interface Sent {
  path: string;
  search: URLSearchParams;
  body: unknown;
}

interface Options {
  balanceCalls?: URLSearchParams[];
  identity?: PopIdentity;
  sent?: Sent[];
}

const routes = (options: Options): StubRoute[] => [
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
          lotTypeCode: 'MATERIAL',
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
      }),
  },
  {
    match: (request) => pathOf(request) === '/inventory/balances',
    respond: (request) => {
      const search = searchOf(request);
      options.balanceCalls?.push(search);
      const page = (items: unknown[], summary = SUMMARY) =>
        jsonResponse({
          summary,
          items,
          page: { page: 1, size: 20, total: items.length },
          expiryUnknownCount: 0,
        });

      if (search.get('groupBy') === 'ITEM') {
        const itemId = search.get('itemId');
        return page(
          itemId === null ? ITEM_ROWS : ITEM_ROWS.filter((row) => String(row.itemId) === itemId),
        );
      }
      if (search.get('locationId') === '62') {
        return page([ITEM_A_LOTS[1]], { ...SUMMARY, lotCount: 1, itemCount: 1 });
      }
      return page(search.get('itemId') === '701' ? ITEM_A_LOTS : []);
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
    respond: (request) => {
      const lotNo = searchOf(request).get('lotNo');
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
      const items = ITEM_ROWS.filter((row) => row.itemCode === q).map((row) => ({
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
});

describe('P-06-02 재고 조회', () => {
  it('고른 LOT 의 라벨을 사유와 함께 한 장씩 다시 찍는다', async () => {
    const user = userEvent.setup();
    const printed = shellPrints();
    const sent: Sent[] = [];
    renderScreen({ sent });

    await user.click(await screen.findByRole('button', { name: 'SYN-ITEM-A' }));
    await user.click(await screen.findByRole('checkbox', { name: t.detail.selectAll }));
    await user.click(screen.getByRole('button', { name: t.bar.reprint(2) }));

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
      expect(screen.getByRole('button', { name: history.bar.reprint })).toBeDisabled();
    });
  });
});
