import { messages } from '@omf-mes/i18n';
import { screen } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import type { SplitMaterialLot } from '../goods-issue-qr/split-lots';
import type { MaterialReturnLotLookup } from './lines';
import type { MaterialReturn } from './outbox';
import type { ReturnWorkOrder, ReturnWorkOrderLot } from './queries';
import { PopMaterialReturnScreen } from './screen';

export const WORKER = '900028';
export const TERMINAL_WAREHOUSE = { warehouseId: 31, warehouseName: 'G 생산창고' };

export const lookupOf = (
  overrides: Partial<MaterialReturnLotLookup> = {},
): MaterialReturnLotLookup => ({
  lotId: 501,
  lotNo: 'SYN-M00000220261120000031',
  item: { itemId: 11, itemCode: 'SYN-A100', itemName: '합성 볼트 M4×10' },
  uom: { uomId: 1, uomCode: 'EA' },
  returnableQty: 100,
  fieldReturnPendingQty: 0,
  suggestedQty: 100,
  workOrder: { workOrderId: 610, workOrderNo: 'WO-SYN-0010', finalized: false },
  issueWarehouse: { ...TERMINAL_WAREHOUSE },
  labelUnprinted: false,
  ...overrides,
});

export const workOrderOf = (overrides: Partial<ReturnWorkOrder> = {}): ReturnWorkOrder => ({
  workOrderId: 635,
  workOrderNo: 'WO-SYN-0011',
  item: { itemId: 90, itemCode: 'SYN-P900', itemName: '합성 완제품' },
  processName: '공정 20 조립',
  lineName: 'L2',
  lastIssuedAt: '2026-11-27T02:40:00Z',
  finalized: false,
  returnableLotCount: 3,
  unprintedLotCount: 1,
  returnableMaterial: {
    item: { itemId: 21, itemCode: 'SYN-B220', itemName: '합성 하우징 커버' },
    otherItemCount: 2,
  },
  ...overrides,
});

export const woLotOf = (overrides: Partial<ReturnWorkOrderLot> = {}): ReturnWorkOrderLot => ({
  lotId: 541,
  lotNo: 'SYN-M00000220261127000041',
  item: { itemId: 21, itemCode: 'SYN-B220', itemName: '합성 하우징 커버' },
  uom: { uomId: 1, uomCode: 'EA' },
  goodsIssueLineId: 9001,
  issuedAt: '2026-11-27T02:40:00Z',
  issueQty: 300,
  returnableQty: 300,
  fieldReturnPendingQty: 0,
  suggestedQty: 300,
  labelUnprinted: true,
  ...overrides,
});

export const splitLotOf = (lotId: number, lotNo: string): SplitMaterialLot => ({
  rowKind: 'SPLIT',
  lotId,
  lotNo,
  statusCode: 'NORMAL',
  lifecycleStatusCode: 'ACTIVE',
  item: { itemId: 21, itemCode: 'SYN-B220', itemName: '합성 하우징 커버' },
  uomId: 1,
  uomCode: 'EA',
  qty: 300,
  labelQtyChanged: false,
  supplier: null,
  parentLot: { lotId: 540, lotNo: 'SYN-M00000220261127000040' },
  splitAt: '2026-11-27T02:40:00Z',
  goodsIssue: { goodsIssueId: 81, goodsIssueNo: 'GI-SYN-0081', goodsIssueLineId: 9001, lineNo: 1 },
  destination: null,
  labelIssue: null,
  sourceWarehouse: { warehouseId: 31, warehouseCode: 'WH31', warehouseName: '자재 창고' },
  pickingOrder: null,
  location: null,
});

export interface Sent {
  method: string;
  path: string;
  search: URLSearchParams;
  headers: Headers;
  body: unknown;
}

export interface KitOptions {
  lookup?: (lotNo: string) => Response;
  receive?: (body: { lines: { lotId: number; returnQty: number }[] }) => Response;
  workOrders?: (query: string | null) => ReturnWorkOrder[];
  workOrderLots?: (workOrderId: number) => ReturnWorkOrderLot[];
  splitLots?: SplitMaterialLot[];
  terminalWarehouseId?: number | null;
  screenCodes?: string[];
  forbidden?: boolean;
}

const FORBIDDEN = () =>
  jsonResponse(
    { errors: [{ scope: 'screen', code: 'FORBIDDEN', message: '권한이 없습니다.' }] },
    { status: 403 },
  );

export const receivedOf = (
  body: { lines: { lotId: number; returnQty: number }[] },
  unprinted: readonly number[] = [],
  whole: readonly number[] = [],
): MaterialReturn => ({
  materialReturnId: 77,
  materialReturnNo: 'MR-SYN-0001',
  destinationWarehouseId: 31,
  statusCode: 'RECEIVED',
  requestedAt: '2026-11-28T02:10:00Z',
  lines: body.lines.map((line, index) => ({
    materialReturnLineId: 700 + index,
    itemId: 11,
    lotId: line.lotId,
    returnQty: line.returnQty,
    uomId: 1,
    labelUnprinted: unprinted.includes(line.lotId),
    ...(whole.includes(line.lotId) ? {} : { putawayTaskId: 900 + index }),
  })),
});

export const renderReturn = (options: KitOptions = {}) => {
  const sent: Sent[] = [];
  const record = async (request: Request): Promise<unknown> => {
    const url = new URL(request.url);
    const text = request.method === 'GET' ? '' : await request.clone().text();
    const body = text === '' ? null : (JSON.parse(text) as unknown);
    sent.push({
      method: request.method,
      path: url.pathname,
      search: url.searchParams,
      headers: request.headers,
      body,
    });
    return body;
  };
  const pathIs = (path: string) => (request: Request) => new URL(request.url).pathname === path;
  let issueSeq = 0;
  const lotIds = new Map<string, number>();
  const lotIdOf = (lotNo: string): number => {
    if (!lotIds.has(lotNo)) lotIds.set(lotNo, 501 + lotIds.size);
    return lotIds.get(lotNo) ?? 0;
  };

  const fetch = createStubFetch([
    ...(options.screenCodes === undefined
      ? []
      : [
          {
            match: pathIs('/mdm/terminals/7/accessible-screens'),
            respond: () => jsonResponse({ terminalId: 7, screenCodes: options.screenCodes }),
          },
        ]),
    ...(options.forbidden === true
      ? [
          {
            match: (request: Request) =>
              new URL(request.url).pathname.startsWith('/production/material-returns'),
            respond: FORBIDDEN,
          },
        ]
      : []),
    {
      match: pathIs('/production/material-returns/lot-lookup'),
      respond: async (request) => {
        await record(request);
        const lotNo = new URL(request.url).searchParams.get('lotNo') ?? '';
        return options.lookup?.(lotNo) ?? jsonResponse(lookupOf({ lotId: lotIdOf(lotNo), lotNo }));
      },
    },
    {
      match: (request) =>
        pathIs('/production/material-returns')(request) && request.method === 'POST',
      respond: async (request) => {
        const body = (await record(request)) as { lines: { lotId: number; returnQty: number }[] };
        return options.receive?.(body) ?? jsonResponse(receivedOf(body), { status: 201 });
      },
    },
    {
      match: pathIs('/production/material-returns/work-orders'),
      respond: async (request) => {
        await record(request);
        const query = new URL(request.url).searchParams.get('q');
        const items = options.workOrders?.(query) ?? [workOrderOf()];
        return jsonResponse({ items, page: { page: 1, size: 50, total: items.length } });
      },
    },
    {
      match: (request) =>
        /^\/production\/material-returns\/work-orders\/\d+\/lots$/u.test(
          new URL(request.url).pathname,
        ),
      respond: async (request) => {
        await record(request);
        const id = Number(new URL(request.url).pathname.split('/')[4]);
        return jsonResponse({ items: options.workOrderLots?.(id) ?? [woLotOf()] });
      },
    },
    {
      match: pathIs('/mdm/terminals/7'),
      respond: () =>
        jsonResponse({
          terminalId: 7,
          terminalCode: 'POP-SYN-G',
          plantId: 7701,
          warehouseId:
            options.terminalWarehouseId === undefined
              ? TERMINAL_WAREHOUSE.warehouseId
              : options.terminalWarehouseId,
          warehouseName:
            options.terminalWarehouseId === null ? null : TERMINAL_WAREHOUSE.warehouseName,
        }),
    },
    {
      match: pathIs('/logistics/split-material-lots'),
      respond: async (request) => {
        await record(request);
        const items = options.splitLots ?? [];
        return jsonResponse({
          items,
          page: { page: 1, size: 50, total: items.length },
          unprintedCount: items.length,
        });
      },
    },
    {
      match: (request) => pathIs('/app/document-issues')(request) && request.method === 'POST',
      respond: async (request) => {
        await record(request);
        issueSeq += 1;
        return jsonResponse(
          {
            items: [
              {
                documentIssueLogId: 8000 + issueSeq,
                issueSeq: 1,
                lotId: null,
                printOutcome: 'PENDING',
              },
            ],
          },
          { status: 201 },
        );
      },
    },
    {
      match: (request) => /:report-print$/u.test(new URL(request.url).pathname),
      respond: async (request) => {
        await record(request);
        return jsonResponse({});
      },
    },
    {
      match: pathIs('/app/printers'),
      respond: () =>
        jsonResponse({
          items: [
            {
              printerName: 'syn-label-printer',
              displayName: '합성 라벨 프린터',
              status: 'READY',
              statusMessage: '대기 중',
              isDefault: true,
            },
          ],
        }),
    },
  ]);
  const identity: PopIdentity = {
    terminalId: 7,
    processes: [],
    equipment: null,
    workerNo: WORKER,
    plantId: 7701,
  };

  renderWithProviders(
    <PopIdentityProvider value={identity}>
      <PopMaterialReturnScreen />
      <PuToastHost />
    </PopIdentityProvider>,
    { fetch },
  );

  return { sent };
};

const t = messages.materialReturn;

export const scanLot = async (user: ReturnType<typeof userEvent.setup>, lotNo: string) => {
  const field = screen.getByRole('textbox', { name: t.pop.scanLabel });
  await user.type(field, `${lotNo}{Enter}`);
  await screen.findByText(lotNo);
};

export const pressKeys = async (user: ReturnType<typeof userEvent.setup>, digits: string) => {
  for (const digit of digits) {
    const keys = screen.getAllByRole('button', { name: digit });
    const key = keys.at(-1);
    if (key === undefined) throw new Error(`키 ${digit} 가 없다`);
    await user.click(key);
  }
};
