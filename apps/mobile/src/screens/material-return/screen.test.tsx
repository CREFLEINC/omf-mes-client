import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { resultTitle } from '../../test/result-title';
import { useWorkerSession } from '../../patterns/worker-session';
import type { MaterialReturnLotLookup, ReturnWorkOrder, ReturnWorkOrderLot } from './queries';
import { MaterialReturnScreen } from './screen';

const t = messages.materialReturn;
const wr = messages.workResult;
const store = vi.hoisted(() => new Map<string, string>());

vi.mock('../../patterns/local-store', () => ({
  readLocal: (key: string) => Promise.resolve(store.get(key) ?? null),
  writeLocal: (key: string, value: string) => {
    store.set(key, value);
    return Promise.resolve();
  },
  removeLocal: (key: string) => {
    store.delete(key);
    return Promise.resolve();
  },
}));

const TERMINAL_ID = 55;

vi.mock('../../patterns/device-token', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/device-token')>()),
  currentDeviceToken: () =>
    `x.${btoa(JSON.stringify({ sub: String(TERMINAL_ID) })).replaceAll('=', '')}.y`,
}));

const LOT_NO = 'SYN-M00000220261120000031';
const B_S1 = 'SYN-M00000220261127000041';

const lookupOf = (overrides: Partial<MaterialReturnLotLookup> = {}): MaterialReturnLotLookup => ({
  lotId: 501,
  lotNo: LOT_NO,
  item: { itemId: 11, itemCode: 'SYN-A100', itemName: '합성 볼트 M4×10' },
  uom: { uomId: 1, uomCode: 'EA' },
  returnableQty: 100,
  fieldReturnPendingQty: 0,
  suggestedQty: 80,
  workOrder: { workOrderId: 610, workOrderNo: 'WO-SYN-0010', finalized: false },
  issueWarehouse: { warehouseId: 31, warehouseName: 'G 생산창고' },
  labelUnprinted: false,
  ...overrides,
});

const WORK_ORDER: ReturnWorkOrder = {
  workOrderId: 635,
  workOrderNo: 'WO-SYN-0011',
  item: { itemId: 90, itemCode: 'SYN-P900', itemName: '합성 완제품' },
  processName: '공정 20 조립',
  lineName: 'L2',
  lastIssuedAt: '2026-11-27T02:40:00Z',
  finalized: false,
  returnableLotCount: 1,
  unprintedLotCount: 1,
  returnableMaterial: {
    item: { itemId: 21, itemCode: 'SYN-B220', itemName: '합성 하우징 커버' },
    otherItemCount: 2,
  },
};

const WORK_ORDER_ONE: ReturnWorkOrder = {
  ...WORK_ORDER,
  workOrderId: 601,
  workOrderNo: 'WO-SYN-0002',
  processName: '공정 10 사출',
  finalized: true,
  unprintedLotCount: 0,
  lastIssuedAt: '2026-11-25T01:10:00Z',
  returnableMaterial: {
    item: { itemId: 23, itemCode: 'SYN-A100', itemName: '합성 볼트 M4×10' },
    otherItemCount: 0,
  },
};

const WO_LOT: ReturnWorkOrderLot = {
  lotId: 541,
  lotNo: B_S1,
  item: { itemId: 21, itemCode: 'SYN-B220', itemName: '합성 하우징 커버' },
  uom: { uomId: 1, uomCode: 'EA' },
  goodsIssueLineId: 9001,
  issuedAt: '2026-11-27T02:40:00Z',
  issueQty: 300,
  returnableQty: 300,
  fieldReturnPendingQty: 0,
  suggestedQty: 280,
  labelUnprinted: true,
};

interface Sent {
  method: string;
  path: string;
  headers: Headers;
  body: unknown;
}

const G = { warehouseId: 31, warehouseCode: 'SYN-WH-G', warehouseName: 'G 생산창고' };
const H = { warehouseId: 32, warehouseCode: 'SYN-WH-H', warehouseName: 'H 생산창고' };
const R = { warehouseId: 11, warehouseCode: 'SYN-WH-R', warehouseName: '합성 자재창고' };
const LOCATIONS: Record<string, { locationId: number; warehouse: typeof G }> = {
  'G-S-01-03': { locationId: 812, warehouse: G },
  'G-S-05-02': { locationId: 813, warehouse: G },
  'G-S-02-01': { locationId: 814, warehouse: G },
  'H-S-01-01': { locationId: 821, warehouse: H },
  'R-A-01-01': { locationId: 701, warehouse: R },
  'G-STAGE': { locationId: 899, warehouse: G },
};

const SignedIn = ({ children }: { children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();

  useEffect(() => {
    if (worker === null) signIn({ workerNo: '900028', workerName: '합성 작업자' });
  }, [signIn, worker]);

  return worker === null ? null : children;
};

const mount = (
  options: {
    lookup?: (lotNo: string) => Response;
    receive?: (body: { lines: Record<string, unknown>[] }) => Response;
    workOrderLot?: Partial<ReturnWorkOrderLot>;
    locations?: (query: URLSearchParams) => Response | undefined;
    workOrders?: (query: URLSearchParams) => Response;
    terminal?: () => Response;
    dividedWarehouseIds?: number[];
    zones?: () => Response;
  } = {},
) => {
  const sent: Sent[] = [];
  const locationQueries: URLSearchParams[] = [];
  const listQueries: string[] = [];
  const pathIs = (path: string) => (request: Request) => new URL(request.url).pathname === path;
  const divided = options.dividedWarehouseIds ?? [G.warehouseId, H.warehouseId];
  const fetch = createStubFetch([
    {
      match: (request) =>
        pathIs('/mdm/locations')(request) &&
        new URL(request.url).searchParams.get('locationCode') === 'G-S-01-03',
      respond: () =>
        jsonResponse({
          items: [{ locationId: 812, locationCode: 'G-S-01-03', aliasName: 'S1.3' }],
          page: { page: 1, size: 20, total: 1 },
        }),
    },
    {
      match: pathIs('/mdm/locations'),
      respond: (request) => {
        const warehouseId = Number(new URL(request.url).searchParams.get('warehouseId'));
        const zone = { warehouseId, isActive: true, isLeaf: true, locationLevelCode: 'ZONE' };
        return (
          options.zones?.() ??
          jsonResponse({
            items: [
              { ...zone, locationId: 1, locationCode: 'STG', systemRoleCode: 'PUTAWAY_STAGING' },
              { ...zone, locationId: 2, locationCode: 'ALL', systemRoleCode: 'WAREHOUSE_WHOLE' },
              ...(divided.includes(warehouseId)
                ? [{ ...zone, locationId: 3, locationCode: 'Z01', systemRoleCode: null }]
                : []),
            ],
            page: { page: 1, size: 200, total: 3 },
          })
        );
      },
    },
    {
      match: pathIs(`/mdm/terminals/${String(TERMINAL_ID)}`),
      respond: () =>
        options.terminal?.() ??
        jsonResponse({ terminalId: TERMINAL_ID, terminalCode: 'PDA-55', ...G }),
    },
    {
      match: pathIs('/production/material-returns/lot-lookup'),
      respond: (request) => {
        const lotNo = new URL(request.url).searchParams.get('lotNo') ?? '';
        return options.lookup?.(lotNo) ?? jsonResponse(lookupOf({ lotNo }));
      },
    },
    {
      match: pathIs('/production/material-returns/location-lookup'),
      respond: (request) => {
        const query = new URL(request.url).searchParams;
        locationQueries.push(query);
        const answered = options.locations?.(query);
        if (answered !== undefined) return answered;
        const code = query.get('locationCode') ?? '';
        const found = LOCATIONS[code];
        if (found === undefined) {
          return jsonResponse(
            {
              errors: [{ scope: 'screen', code: 'NOT_FOUND', message: '위치를 찾을 수 없습니다.' }],
            },
            { status: 404 },
          );
        }
        if (code === 'G-STAGE') {
          return jsonResponse(
            {
              errors: [
                {
                  scope: 'field',
                  field: 'locationCode',
                  code: 'STAGING',
                  message: '적치 대기 자리에는 둘 수 없습니다.',
                },
              ],
            },
            { status: 400 },
          );
        }
        if (found.warehouse === R) {
          return jsonResponse(
            {
              errors: [
                {
                  scope: 'field',
                  field: 'locationCode',
                  code: 'NOT_PRODUCTION_WAREHOUSE',
                  message: '생산창고 위치만 받을 수 있습니다.',
                },
              ],
            },
            { status: 400 },
          );
        }
        return jsonResponse({
          locationId: found.locationId,
          locationCode: code,
          locationName: code,
          warehouse: found.warehouse,
        });
      },
    },
    {
      match: (request) =>
        pathIs('/production/material-returns')(request) && request.method === 'POST',
      respond: async (request) => {
        const body = (await request.clone().json()) as { lines: Record<string, unknown>[] };
        sent.push({
          method: 'POST',
          path: '/production/material-returns',
          headers: request.headers,
          body,
        });
        return (
          options.receive?.(body) ??
          jsonResponse(
            {
              materialReturnId: 77,
              materialReturnNo: 'MR-SYN-0001',
              destinationWarehouseId: 31,
              statusCode: 'RECEIVED',
              requestedAt: '2026-11-28T02:10:00Z',
              lines: [],
            },
            { status: 201 },
          )
        );
      },
    },
    {
      match: pathIs('/production/material-returns/work-orders'),
      respond: (request) => {
        listQueries.push(new URL(request.url).search);
        return (
          options.workOrders?.(new URL(request.url).searchParams) ??
          jsonResponse({
            items: [WORK_ORDER, WORK_ORDER_ONE].map((workOrder) => ({
              ...workOrder,
              lots: workOrder.workOrderId === 635 ? [{ ...WO_LOT, ...options.workOrderLot }] : [],
            })),
            page: { page: 1, size: 50, total: 2 },
          })
        );
      },
    },
    {
      match: pathIs('/production/material-returns/work-orders/635/lots'),
      respond: () => jsonResponse({ items: [{ ...WO_LOT, ...options.workOrderLot }] }),
    },
  ]);

  renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <MaterialReturnScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch },
  );

  return { sent, locationQueries, listQueries };
};

type User = ReturnType<typeof userEvent.setup>;

const scan = async (user: User, label: string, value: string) => {
  const field = await screen.findByLabelText(label);
  await user.clear(field);
  await user.type(field, `${value}{Enter}`);
};

const scanLot = (user: User, value = LOT_NO) => scan(user, t.pda.scan, value);
const scanLocation = (user: User, value: string) => scan(user, t.pda.location, value);

const typeQty = async (user: User, digits: string) => {
  const field = await screen.findByLabelText(t.pda.qty);
  await user.clear(field);
  await user.type(field, digits);
};

const setOnline = (value: boolean): void => {
  Object.defineProperty(globalThis.navigator, 'onLine', { value, configurable: true });
};

beforeEach(() => {
  store.clear();
  setOnline(true);
});

afterEach(() => {
  setOnline(true);
});

describe('M-01-15 반납 입고', () => {
  it('US2-1 LOT → 수량 → 위치 스캔으로 바로 보내고 「반납 입고 · 적치 완료 → 위치」를 보인다. W/O 는 보이지 않는다', async () => {
    const user = userEvent.setup();
    const { sent, locationQueries } = mount();

    await scanLot(user);
    const qty = (await screen.findByLabelText(t.pda.qty)) as HTMLInputElement;
    expect(qty.value).toBe('80');
    const qtyHeader = screen.getByRole('group', { name: messages.taskFlow.header.label });
    expect(within(qtyHeader).getByText(t.pda.left)).toBeTruthy();
    expect(within(qtyHeader).getByText('80 EA')).toBeTruthy();
    expect(screen.queryByText(t.pda.returnable)).toBeNull();
    expect(screen.queryByText('100 EA')).toBeNull();
    expect(screen.getByRole('button', { name: t.pda.next })).toBeEnabled();
    expect(screen.queryByText('WO-SYN-0010')).toBeNull();

    await typeQty(user, '20');
    await user.click(screen.getByRole('button', { name: t.pda.next }));
    expect(await screen.findByLabelText(t.pda.location)).toBeTruthy();
    expect(screen.getByText(t.pda.locationGuide)).toBeTruthy();
    const header = screen.getByRole('group', { name: messages.taskFlow.header.label });
    expect(within(header).getByText('SYN-A100')).toBeTruthy();
    expect(within(header).getByText(LOT_NO)).toBeTruthy();
    expect(within(header).getByText('20 EA')).toBeTruthy();
    expect(screen.getByRole('button', { name: t.pda.stepCard(t.pda.steps.lot) })).toBeTruthy();

    await scanLocation(user, 'G-S-01-03');

    expect(await screen.findByText(resultTitle(wr.stored('SYN-A100 20 EA')))).toBeTruthy();
    expect(screen.getByText(wr.atWarehouse('S1.3', 'G 생산창고'))).toBeTruthy();
    expect(locationQueries.map((query) => Object.fromEntries(query))).toEqual([
      { locationCode: 'G-S-01-03' },
    ]);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toMatchObject({
      lines: [{ lotId: 501, returnQty: 20, destinationLocationId: 812 }],
    });
    expect((sent[0]?.body as { lines: Record<string, unknown>[] }).lines[0]).not.toHaveProperty(
      'workOrderId',
    );
    expect(sent[0]?.headers.get('X-Worker-No')).toBe('900028');
    expect(sent[0]?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(screen.queryByText('WO-SYN-0010')).toBeNull();

    await scanLot(user);
    expect(await screen.findByLabelText(t.pda.qty)).toBeTruthy();
    expect(screen.queryByText(resultTitle(wr.stored('SYN-A100 20 EA')))).toBeNull();
  });

  it('스캔하면 수량 칸에 남은 양이 들어 있고, 숫자판 첫 키가 그 값을 덮어쓴다', async () => {
    const user = userEvent.setup();
    mount();

    await scanLot(user);
    const qty = (await screen.findByLabelText(t.pda.qty)) as HTMLInputElement;
    expect(qty.value).toBe('80');

    await user.click(screen.getByRole('button', { name: '3' }));
    await user.click(screen.getByRole('button', { name: '0' }));

    expect(qty.value).toBe('30');
  });

  it('생산 POP 에서 반납한 수량이 있으면 그 수량을 채우고, 카드에도 잔량 대신 그 수량만 보인다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({
      lookup: (lotNo) => jsonResponse(lookupOf({ lotNo, fieldReturnPendingQty: 35 })),
    });

    await scanLot(user);
    const qty = (await screen.findByLabelText(t.pda.qty)) as HTMLInputElement;
    expect(qty.value).toBe('35');
    const header = screen.getByRole('group', { name: messages.taskFlow.header.label });
    expect(within(header).getByText(t.pda.fieldReturn)).toBeTruthy();
    expect(within(header).getByText('35 EA')).toBeTruthy();
    expect(within(header).queryByText(t.pda.left)).toBeNull();

    await user.click(screen.getByRole('button', { name: t.pda.next }));
    await user.click(await screen.findByRole('button', { name: t.pda.skip }));

    expect(await screen.findByText(/^적치 대기로 입고$/)).toBeTruthy();
    expect((sent[0]?.body as { lines: unknown[] }).lines).toEqual([{ lotId: 501, returnQty: 35 }]);
  });

  it('W/O 로 고른 LOT 은 여러 W/O 의 합이 아니라 그 W/O 에서 반납한 수량을 채운다', async () => {
    const user = userEvent.setup();
    mount({
      lookup: (lotNo) =>
        jsonResponse(
          lookupOf({ lotId: 541, lotNo, returnableQty: 300, fieldReturnPendingQty: 90 }),
        ),
      workOrderLot: { fieldReturnPendingQty: 55 },
    });

    await user.click(await screen.findByRole('button', { name: t.findByWo.title }));
    const list = await screen.findByRole('list', { name: t.findByWo.recent });
    await user.click(await within(list).findByText('WO-SYN-0011'));
    const lots = await screen.findByRole('list', { name: t.findByWo.lotTable.label });
    expect(await within(lots).findByText(t.pda.fieldReturnOf('55 EA'))).toBeTruthy();
    expect(within(lots).queryByText(t.pda.leftOf('280 EA'))).toBeNull();
    await user.click(screen.getByRole('button', { name: t.findByWo.next }));

    expect(((await screen.findByLabelText(t.pda.qty)) as HTMLInputElement).value).toBe('55');
  });

  it('생산 POP 반납 자재 목록에서 고르면 그 W/O 의 반납 수량으로 입고하고, 끝나면 목록을 다시 받는다', async () => {
    const user = userEvent.setup();
    const { sent, listQueries } = mount({
      lookup: (lotNo) =>
        jsonResponse(
          lookupOf({ lotId: 541, lotNo, returnableQty: 300, fieldReturnPendingQty: 90 }),
        ),
      workOrderLot: { fieldReturnPendingQty: 55 },
    });

    await user.click(await screen.findByRole('button', { name: /SYN-B220/ }));
    expect(((await screen.findByLabelText(t.pda.qty)) as HTMLInputElement).value).toBe('55');
    expect(listQueries).toEqual([
      '?scope=fieldReturn&issueWarehouseId=31&withLots=true&page=1&size=100',
    ]);

    await user.click(screen.getByRole('button', { name: t.pda.next }));
    await user.click(await screen.findByRole('button', { name: t.pda.skip }));

    expect((sent[0]?.body as { lines: unknown[] }).lines).toEqual([
      { lotId: 541, returnQty: 55, workOrderId: 635 },
    ]);
    await waitFor(() => {
      expect(listQueries).toHaveLength(2);
    });
  });

  it('창고를 지정하지 않은 PDA 는 공장 전체의 생산 POP 반납 자재를 보인다', async () => {
    const { listQueries } = mount({
      terminal: () => jsonResponse({ terminalId: TERMINAL_ID, warehouseId: null }),
      workOrderLot: { fieldReturnPendingQty: 55 },
    });

    await screen.findByRole('button', { name: /SYN-B220/ });
    expect(listQueries).toEqual(['?scope=fieldReturn&withLots=true&page=1&size=100']);
  });

  it('이 PDA 의 창고를 확인하지 못하면 다른 창고 자재를 보이지 않고 불러오지 못했다고 알린다', async () => {
    const { listQueries } = mount({
      terminal: () => jsonResponse({ message: 'x' }, { status: 500 }),
    });

    expect(await screen.findByText(t.pda.waiting.loadFailed)).toBeTruthy();
    expect(listQueries).toEqual([]);
  });

  it('전송 대기인 반납 자재는 생산 POP 반납 자재 목록에서 뺀다', async () => {
    const user = userEvent.setup();
    mount({
      lookup: (lotNo) =>
        jsonResponse(
          lookupOf({ lotId: 541, lotNo, returnableQty: 300, fieldReturnPendingQty: 90 }),
        ),
      workOrderLot: { fieldReturnPendingQty: 55 },
      receive: () => {
        throw new TypeError('Failed to fetch');
      },
    });

    await user.click(await screen.findByRole('button', { name: /SYN-B220/ }));
    await user.click(await screen.findByRole('button', { name: t.pda.next }));
    await user.click(await screen.findByRole('button', { name: t.pda.skip }));

    expect(await screen.findByText(/전송 대기$/, { selector: '.work-result span' })).toBeTruthy();
    expect(await screen.findByText(t.pda.waiting.empty)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /SYN-B220/ })).toBeNull();
  });

  it('생산 POP 반납 자재 목록을 못 받아도 LOT 스캔으로 입고할 수 있다', async () => {
    const user = userEvent.setup();
    mount({ workOrders: () => jsonResponse({ message: 'x' }, { status: 500 }) });

    await scanLot(user);

    expect(((await screen.findByLabelText(t.pda.qty)) as HTMLInputElement).value).toBe('80');
  });

  it('서버가 남은 양을 아직 보내지 않으면(#1361 전) 안내 없이 수량 단계를 그대로 보인다', async () => {
    const user = userEvent.setup();
    const { suggestedQty: _omit, ...old } = lookupOf();
    mount({ lookup: () => jsonResponse(old) });

    await scanLot(user);

    const qty = (await screen.findByLabelText(t.pda.qty)) as HTMLInputElement;
    expect(qty.value).toBe('');
    expect(screen.queryByText(t.pda.left)).toBeNull();
    const header = screen.getByRole('group', { name: messages.taskFlow.header.label });
    expect(within(header).getByText(t.pda.returnable)).toBeTruthy();
    expect(within(header).getByText('100 EA')).toBeTruthy();
  });

  it('US2-2 「적치 대기로 받기」는 위치 없이 보내고 첫 화면에 적치 대기로 입고했다고 보인다', async () => {
    const user = userEvent.setup();
    const { sent } = mount();

    await scanLot(user);
    await typeQty(user, '20');
    await user.click(screen.getByRole('button', { name: t.pda.next }));
    await user.click(await screen.findByRole('button', { name: t.pda.skip }));

    expect(await screen.findByText(resultTitle(wr.staged('SYN-A100 20 EA')))).toBeTruthy();
    expect((sent[0]?.body as { lines: unknown[] }).lines).toEqual([{ lotId: 501, returnQty: 20 }]);
  });

  it('US2-2 경계 — 위치 없이 받았는데 적치 지시가 없으면(창고 전체) 적치 안내 없이 받은 창고만 보인다', async () => {
    const user = userEvent.setup();
    mount({
      receive: () =>
        jsonResponse(
          {
            materialReturnId: 78,
            materialReturnNo: 'MR-SYN-0002',
            destinationWarehouseId: 31,
            statusCode: 'RECEIVED',
            requestedAt: '2026-11-28T02:10:00Z',
            lines: [{ itemId: 11, lotId: 501, returnQty: 20, uomId: 1 }],
          },
          { status: 201 },
        ),
    });

    await scanLot(user);
    await typeQty(user, '20');
    await user.click(screen.getByRole('button', { name: t.pda.next }));
    await user.click(await screen.findByRole('button', { name: t.pda.skip }));

    expect(await screen.findByText(resultTitle(wr.received('SYN-A100 20 EA')))).toBeTruthy();
    expect(screen.getByText('G 생산창고')).toBeTruthy();
    expect(screen.queryByText(/^적치 대기로 입고$/)).toBeNull();
  });

  describe('위치를 등록하지 않은 창고', () => {
    const openQty = async (options: Parameters<typeof mount>[0] = {}) => {
      const user = userEvent.setup();
      const { sent } = mount({ dividedWarehouseIds: [], ...options });
      await scanLot(user);
      await typeQty(user, '20');

      return { user, sent };
    };

    it('위치 스캔 없이 수량 단계에서 바로 입고를 확정한다', async () => {
      const { user, sent } = await openQty({
        receive: () =>
          jsonResponse(
            { materialReturnId: 78, lines: [{ itemId: 11, lotId: 501, returnQty: 20, uomId: 1 }] },
            { status: 201 },
          ),
      });

      await user.click(await screen.findByRole('button', { name: t.pda.submit }));

      expect(await screen.findByText(resultTitle(wr.received('SYN-A100 20 EA')))).toBeTruthy();
      expect((sent[0]?.body as { lines: unknown[] }).lines).toEqual([
        { lotId: 501, returnQty: 20 },
      ]);
    });

    it('입고가 거절되면 수량 단계에 머물며 까닭을 보이고 다시 보낼 수 있다', async () => {
      const { user, sent } = await openQty({
        receive: () =>
          jsonResponse(
            {
              errors: [{ scope: 'field', field: 'x', code: 'SOMETHING_NEW', message: '새 거절' }],
            },
            { status: 400 },
          ),
      });

      await user.click(await screen.findByRole('button', { name: t.pda.submit }));

      expect(await screen.findByText('새 거절')).toBeTruthy();
      expect(screen.getByLabelText(t.pda.qty)).toHaveValue('20');
      await user.click(screen.getByRole('button', { name: t.pda.submit }));
      await waitFor(() => {
        expect(sent).toHaveLength(2);
      });
    });

    it('연결이 끊기면 위치 없이 대기열에 넣는다', async () => {
      const { user, sent } = await openQty();
      const submit = await screen.findByRole('button', { name: t.pda.submit });
      setOnline(false);

      await user.click(submit);

      expect(await screen.findByText(resultTitle(wr.waiting('SYN-A100 20 EA')))).toBeTruthy();
      expect(sent).toHaveLength(0);
    });

    it('창고를 지정하지 않은 PDA도 출고했던 창고에 위치가 없으면 바로 입고를 확정한다', async () => {
      await openQty({
        terminal: () => jsonResponse({ terminalId: TERMINAL_ID, terminalCode: 'PDA-55' }),
      });

      expect(await screen.findByRole('button', { name: t.pda.submit })).toBeEnabled();
    });

    it.each([
      ['출고했던 창고에 위치가 있으면', { dividedWarehouseIds: [G.warehouseId] }],
      [
        '이 PDA의 창고에 위치가 있으면',
        {
          dividedWarehouseIds: [H.warehouseId],
          terminal: () => jsonResponse({ terminalId: TERMINAL_ID, terminalCode: 'PDA-55', ...H }),
        },
      ],
      [
        '이 PDA의 창고를 확인하지 못하면',
        { terminal: () => jsonResponse({ message: '오류' }, { status: 500 }) },
      ],
      [
        '위치가 있는지 확인하지 못하면',
        { zones: () => jsonResponse({ message: '오류' }, { status: 500 }) },
      ],
    ])('%s 위치 스캔 단계를 보인다', async (_, options) => {
      const { user } = await openQty(options);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: t.pda.next })).toBeEnabled();
      });

      await user.click(screen.getByRole('button', { name: t.pda.next }));

      expect(await screen.findByLabelText(t.pda.location)).toBeTruthy();
      expect(screen.queryByRole('button', { name: t.pda.submit })).toBeNull();
    });
  });

  it('US2-1 · US2-3 미지정 위치는 확인 카드 뒤 확인 표시를 싣고, 지정 품목 위치 거절은 판정 코드의 문구로 보인다', async () => {
    const user = userEvent.setup();
    const { sent, locationQueries } = mount({
      receive: (body) => {
        const line = body.lines[0] ?? {};
        if (line.destinationLocationId === 814) {
          return jsonResponse(
            {
              errors: [
                {
                  scope: 'field',
                  field: 'lines[0].destinationLocationId',
                  code: 'RESTRICTED_LOCATION',
                  message: '이 위치는 지정 품목만 받습니다.',
                },
              ],
            },
            { status: 400 },
          );
        }
        if (line.destinationLocationId === 813 && line.confirmUndesignated !== true) {
          return jsonResponse(
            {
              errors: [
                {
                  scope: 'field',
                  field: 'lines[0].destinationLocationId',
                  code: 'UNDESIGNATED_NEEDS_CONFIRM',
                  message: '지정되지 않은 위치입니다',
                },
              ],
            },
            { status: 409 },
          );
        }
        return jsonResponse(
          {
            materialReturnId: 78,
            materialReturnNo: 'MR-SYN-0002',
            destinationWarehouseId: 31,
            statusCode: 'RECEIVED',
            requestedAt: '2026-11-28T02:10:00Z',
            lines: [],
          },
          { status: 201 },
        );
      },
    });

    await scanLot(user);
    await typeQty(user, '20');
    await user.click(screen.getByRole('button', { name: t.pda.next }));

    await scanLocation(user, 'G-S-02-01');
    expect(await screen.findByText(t.pda.blockedTitle('G-S-02-01'))).toBeTruthy();
    expect(screen.getByText(messages.putaway.direct.verdict.RESTRICTED_LOCATION)).toBeTruthy();

    await scanLocation(user, 'G-S-05-02');
    expect(
      await screen.findByText(
        t.pda.undesignatedTitle(t.pda.locationAt('G-S-05-02', 'G 생산창고'), 'SYN-A100'),
      ),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: t.pda.confirm }));

    expect(await screen.findByText(/입고 및 적치 완료$/)).toBeTruthy();
    expect(sent.at(-1)?.body).toMatchObject({
      lines: [{ destinationLocationId: 813, confirmUndesignated: true }],
    });
    expect(locationQueries.map((query) => query.get('warehouseId'))).toEqual([null, null]);
  });

  it('US2-1 같은 공장의 다른 생산창고 위치도 받고, 위치 카드 · 결과 띠에 그 창고 이름을 보인다', async () => {
    const user = userEvent.setup();
    let confirmed = false;
    const { sent } = mount({
      receive: (body) => {
        const line = body.lines[0] ?? {};
        if (line.confirmUndesignated !== true) {
          return jsonResponse(
            {
              errors: [
                {
                  scope: 'field',
                  field: 'lines[0].destinationLocationId',
                  code: 'UNDESIGNATED_NEEDS_CONFIRM',
                  message: '지정되지 않은 위치입니다',
                },
              ],
            },
            { status: 409 },
          );
        }
        confirmed = true;
        return jsonResponse(
          {
            materialReturnId: 79,
            materialReturnNo: 'MR-SYN-0003',
            destinationWarehouseId: 32,
            statusCode: 'RECEIVED',
            requestedAt: '2026-11-28T02:10:00Z',
            lines: [],
          },
          { status: 201 },
        );
      },
    });

    await scanLot(user);
    await typeQty(user, '20');
    await user.click(screen.getByRole('button', { name: t.pda.next }));

    await scanLocation(user, 'H-S-01-01');
    expect(
      await screen.findByText(
        t.pda.undesignatedTitle(t.pda.locationAt('H-S-01-01', 'H 생산창고'), 'SYN-A100'),
      ),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: t.pda.confirm }));

    expect(await screen.findByText(/입고 및 적치 완료$/)).toBeTruthy();
    expect(confirmed).toBe(true);
    expect(screen.getByText(wr.atWarehouse('H-S-01-01', 'H 생산창고'))).toBeTruthy();
    expect(sent.at(-1)?.body).toMatchObject({
      lines: [{ lotId: 501, destinationLocationId: 821, confirmUndesignated: true }],
    });
  });

  it('US2-3 없는 위치는 「찾을 수 없습니다」(창고 이름 없이), 자재창고 위치는 「생산창고 위치만」, 적치 대기 자리는 STAGING 문구, 서버가 답한 조회 실패는 연결 문구가 아니다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({
      locations: (query) =>
        query.get('locationCode') === 'G-BROKEN'
          ? jsonResponse({ errors: [] }, { status: 500 })
          : undefined,
    });

    await scanLot(user);
    await typeQty(user, '20');
    await user.click(screen.getByRole('button', { name: t.pda.next }));

    await scanLocation(user, 'X-NONE-01');
    expect(await screen.findByText(t.pda.locationNotFound('X-NONE-01'))).toBeTruthy();
    expect(screen.queryByText(/G 생산창고/u)).toBeNull();

    await scanLocation(user, 'R-A-01-01');
    expect(await screen.findByText(t.pda.locationNotProduction('R-A-01-01'))).toBeTruthy();

    await scanLocation(user, 'G-STAGE');
    expect(await screen.findByText(t.reason.STAGING)).toBeTruthy();

    await scanLocation(user, 'G-BROKEN');
    expect(
      await screen.findByText(`${messages.httpError.loadServer} ${t.pda.locationLookupCaution}`),
    ).toBeTruthy();
    expect(screen.queryByText(t.pda.locationLookupFailed)).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it('US1-3 반납 가능 초과는 다음으로 가지 못하고, 반납 대상 아닌 LOT 은 오류 코드의 문구를 보인다', async () => {
    const user = userEvent.setup();
    mount({
      lookup: (lotNo) =>
        lotNo === 'SYN-NOT'
          ? jsonResponse(
              {
                errors: [
                  {
                    scope: 'field',
                    field: 'lotNo',
                    code: 'NOT_RETURNABLE',
                    message: '반납할 수 있는 자재 LOT 이 아닙니다',
                  },
                ],
              },
              { status: 400 },
            )
          : jsonResponse(lookupOf({ lotNo })),
    });

    await scanLot(user, 'SYN-NOT');
    expect(await screen.findByText(t.reason.NOT_RETURNABLE)).toBeTruthy();

    await scanLot(user);
    await typeQty(user, '120');
    expect(screen.getByText(t.pda.qtyMax('100 EA'))).toBeTruthy();
    expect(screen.getByRole('button', { name: t.pda.next })).toBeDisabled();
  });

  it('오프라인이면 확인 뒤 대기열에 넣고 다음 LOT 으로 간다', async () => {
    const user = userEvent.setup();
    const { sent } = mount();

    await scanLot(user);
    await typeQty(user, '20');
    await user.click(screen.getByRole('button', { name: t.pda.next }));
    setOnline(false);
    await user.click(await screen.findByRole('button', { name: t.pda.skip }));

    expect(await screen.findByText(resultTitle(wr.waiting('SYN-A100 20 EA')))).toBeTruthy();
    expect(sent).toHaveLength(0);
    await waitFor(() => {
      expect(store.get('outbox') ?? '').toContain('/production/material-returns');
    });
  });

  it('US4-1 · US4-4 · US4-5 W/O 로 찾기 → LOT(미발행 자동 선택) → 수량 → 보내면 고른 W/O 가 실리고 라벨 찍기는 없다', async () => {
    const user = userEvent.setup();
    const { sent } = mount({
      lookup: (lotNo) =>
        jsonResponse(
          lookupOf({
            lotId: 541,
            lotNo,
            item: { itemId: 21, itemCode: 'SYN-B220', itemName: '합성 하우징 커버' },
            returnableQty: 300,
            labelUnprinted: true,
          }),
        ),
    });

    await user.click(await screen.findByRole('button', { name: t.findByWo.title }));
    const list = await screen.findByRole('list', { name: t.findByWo.recent });
    expect(within(list).getByText(t.findByWo.unprintedShort(1))).toBeTruthy();
    const rows = within(list).getAllByRole('listitem');
    expect(rows[0]?.textContent).toContain('SYN-B220 외 2 · 공정 20 조립 · ');
    expect(rows[0]?.textContent).not.toContain('SYN-P900');
    expect(rows[1]?.textContent).toContain('SYN-A100 · 공정 10 사출 · ');
    expect(rows[1]?.textContent).not.toContain('외');
    await user.click(within(list).getByText('WO-SYN-0011'));

    const lots = await screen.findByRole('list', { name: t.findByWo.lotTable.label });
    expect(await within(lots).findByText(t.findByWo.autoPicked)).toBeTruthy();
    expect(within(lots).getByText(t.pda.leftOf('280 EA'))).toBeTruthy();
    expect(within(lots).queryByText(t.pda.returnableOf('300 EA'))).toBeNull();
    await user.click(screen.getByRole('button', { name: t.findByWo.next }));

    await typeQty(user, '40');
    await user.click(screen.getByRole('button', { name: t.pda.next }));
    await user.click(await screen.findByRole('button', { name: t.pda.skip }));

    expect(await screen.findByText(/^적치 대기로 입고$/)).toBeTruthy();
    expect((sent[0]?.body as { lines: unknown[] }).lines).toEqual([
      { lotId: 541, returnQty: 40, workOrderId: 635 },
    ]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText(t.label.print)).toBeNull();
  });
});
