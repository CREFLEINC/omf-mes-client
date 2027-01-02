import { act, fireEvent, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { messages } from '@omf-mes/i18n';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { scanLikeDevice } from '../../test/scanner-keys';
import { runBackStep } from '../../patterns/back-step';
import { useWorkerSession } from '../../patterns/worker-session';
import { PICKING_REFRESH_MS } from './queries';
import { MaterialPickingScreen } from './screen';
import { MY_ZONES_KEY } from './zones';

const t = messages.materialPicking;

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

const ALIAS: Record<number, string> = {
  21: 'A1.1',
  22: 'B2.3',
  31: 'A-02-1-01',
  32: 'K-45-1-01',
  33: 'L-1-1-01',
};

interface Lot {
  statusCode?: string;
  lotId: number;
  lotNo: string;
  itemId: number;
  places: Record<number, number>;
  shortages?: Record<number, number>;
  bag?: number;
}

interface Item {
  itemId: number;
  itemCode: string;
  requestedQty: number;
  cartLoadQty?: number;
  noStockQty?: number;
  shortageQty?: number;
  locationIds?: number[];
  bagQty?: number;
}

interface Line {
  pickingLineId: number;
  itemId: number;
  lotId: number;
  locationId: number;
  pickedQty: number;
  issuedQty: number;
  held?: boolean;
}

interface PickBody {
  lotNo: string;
  qty: number;
  locationId?: number;
}

const order = (overrides: Record<string, unknown> = {}) => ({
  pickingOrderId: 7,
  pickingOrderNo: 'PK-7',
  pickingTypeCode: 'MATERIAL',
  sourceDocumentTypeCode: 'MATERIAL_ISSUE_REQUEST',
  sourceDocumentId: 3,
  warehouseId: 11,
  statusCode: 'REGISTERED',
  wholeLot: false,
  itemLevel: true,
  stockAvailable: true,
  itemCount: 1,
  leadItem: null,
  ...overrides,
});

const SignedIn = ({ children }: { children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();
  useEffect(() => {
    if (worker === null) signIn({ workerNo: '100027', workerName: '홍길동' });
  }, [signIn, worker]);
  return worker === null ? null : children;
};

const PAGE = { page: 1, size: 100, total: 1 };

const mount = (options: {
  items?: Item[];
  lots?: Lot[];
  orders?: ReturnType<typeof order>[];
  pick?: 'ok' | 'offline' | 'conflict' | 'filled';
  closeRejected?: boolean;
  closeDrops?: number;
  shortageReplies?: (() => Response | undefined)[];
  pickDelayMs?: number;
  detailDelayMs?: number;
  registerConflict?: boolean;
  down?: boolean;
  zoneSelections?: { terminalId: number; workerNo: string; zones: string[] }[];
}) => {
  const items = options.items ?? [];
  const lots = options.lots ?? [];
  const lines: Line[] = [];
  const picks: PickBody[] = [];
  const registers: { body: unknown; ifMatch: string | null; workerNo: string | null }[] = [];
  const cartQtys = new Map<number, number>();
  const carts: { id: number; itemId: number; no: number; qty: number; closed: boolean }[] = [];
  const loads: { pickingLineId: number; cartId: number; qty: number }[] = [];
  let closeDropsLeft = options.closeDrops ?? 0;
  const closes: { workerNo: string | null; key: string | null; body: unknown }[] = [];
  const shortageCalls: {
    path: string;
    key: string | null;
    workerNo: string | null;
    body: Record<string, unknown>;
  }[] = [];
  const noteShortageCall = async (request: Request) => {
    const body = (await request.json()) as Record<string, number>;
    shortageCalls.push({
      path: new URL(request.url).pathname,
      key: request.headers.get('Idempotency-Key'),
      workerNo: request.headers.get('X-Worker-No'),
      body,
    });
    return body;
  };
  const loadCarts = (pickingLineId: number, item: Item, qty: number) => {
    const size = item.cartLoadQty;
    if (size === undefined) return;
    let left = qty;
    while (left > 0) {
      let cart = carts.find(
        (each) => each.itemId === item.itemId && !each.closed && each.qty < size,
      );
      if (cart === undefined) {
        cart = {
          id: 900 + carts.length,
          itemId: item.itemId,
          no: carts.length + 1,
          qty: 0,
          closed: false,
        };
        carts.push(cart);
      }
      const loaded = Math.min(left, size - cart.qty);
      cart.qty += loaded;
      left -= loaded;
      loads.push({ pickingLineId, cartId: cart.id, qty: loaded });
    }
  };
  const cartOfLine = (pickingLineId: number, item: Item) => {
    const load = loads.filter((each) => each.pickingLineId === pickingLineId).at(-1);
    const cart = carts.find((each) => each.id === load?.cartId);
    if (cart === undefined) return null;
    return {
      pickingCartId: cart.id,
      cartNo: cart.no,
      qty: cart.qty,
      cartLoadQty: item.cartLoadQty,
      closed: cart.closed,
      printable: cart.closed || cart.qty === item.cartLoadQty,
      labelPrinted: false,
    };
  };
  const packageOf = ({ bag, places }: Lot) =>
    bag === undefined
      ? null
      : {
          uomId: 10,
          uomCode: 'BAG',
          uomName: '봉지',
          count: Object.values(places).reduce((sum, qty) => sum + qty, 0) / bag,
          qtyPerPackage: bag,
        };
  let itemVersion = 3;
  let conflictLeft = options.registerConflict === true ? 1 : 0;
  const pickUnitOf = (lot: Lot) => {
    const bagQty = items.find((each) => each.itemId === lot.itemId)?.bagQty ?? null;
    const cartQty = cartQtys.get(lot.itemId) ?? null;
    const uomId = bagQty === null ? null : 10;
    const uomCode = bagQty === null ? null : 'BAG';

    return jsonResponse(
      {
        lotId: lot.lotId,
        lotNo: lot.lotNo,
        itemId: lot.itemId,
        uomCode: 'EA',
        unitCode: cartQty !== null ? 'CART' : bagQty === null ? 'NONE' : 'PACKAGE',
        unitQty: cartQty ?? bagQty,
        packageUomId: uomId,
        packageUomCode: uomCode,
        lotPackageQty: null,
        itemPackageQty: bagQty,
        itemPackageUomId: uomId,
        itemPackageUomCode: uomCode,
        itemCartLoadQty: cartQty,
      },
      { headers: { ETag: `"${String(itemVersion)}"` } },
    );
  };
  const issues: {
    bundled?: boolean;
    lines: { pickingLineId: number; lotId: number; issueQty: number }[];
  }[] = [];

  const savedZones: string[][] = [];

  const detail = () => ({
    zoneSelections: options.zoneSelections,
    pickingOrder: options.orders?.[0] ?? order(),
    lines: lines.map((line) => {
      const lot = lots.find((each) => each.lotId === line.lotId)!;
      const item = items.find((each) => each.itemId === line.itemId)!;
      return {
        ...line,
        pickingOrderId: 7,
        lineNo: line.pickingLineId,
        plannedQty: line.pickedQty,
        uomId: 9,
        statusCode: 'REGISTERED',
        itemCode: item.itemCode,
        itemName: '자재',
        lotNo: lot.lotNo,
        locationCode: `L${String(line.locationId)}`,
        lotRemainingQty: 0,
        pickedLots: [
          {
            lotId: lot.lotId,
            lotNo: lot.lotNo,
            qty: line.pickedQty,
            issuedQty: line.issuedQty,
            splitFromLot: null,
            locationId: line.locationId,
            locationCode: `L${String(line.locationId)}`,
            locationAliasName: ALIAS[line.locationId] ?? null,
            cart: cartOfLine(line.pickingLineId, item),
          },
        ],
      };
    }),
    items: items.map((item) => {
      const picked = lines
        .filter((line) => line.itemId === item.itemId)
        .reduce((sum, line) => sum + line.pickedQty, 0);
      return {
        itemId: item.itemId,
        itemCode: item.itemCode,
        itemName: '자재',
        uomCode: 'EA',
        requestedQty: item.requestedQty,
        cartLoadQty: item.cartLoadQty ?? null,
        pickedQty: picked,
        remainingQty: item.requestedQty - picked,
        plannedIssueQty: picked,
        excessQty: 0,
        fullyPicked: false,
        noLotLeft: false,
        packageQty: item.bagQty ?? null,
        packageUomCode: item.bagQty === undefined ? null : 'BAG',
        noStockQty: item.noStockQty ?? 0,
        shortageQty: item.shortageQty ?? 0,
        locations: (item.locationIds ?? []).map((locationId) => ({
          locationId,
          locationCode: `L${String(locationId)}`,
          locationAlias: ALIAS[locationId] ?? null,
          qty: 1,
        })),
      };
    }),
  });

  const at = (path: string) => (request: Request) => new URL(request.url).pathname === path;
  const asked: string[] = [];
  const stub = createStubFetch([
    {
      match: (request) =>
        new URL(request.url).pathname === '/logistics/picking-orders/7:pick-item' &&
        request.method === 'POST',
      respond: async (request) => {
        const body = (await request.json()) as PickBody;
        if (options.pick === 'offline' || options.down === true)
          throw new TypeError('Failed to fetch');
        picks.push(body);
        await new Promise((resolve) => setTimeout(resolve, options.pickDelayMs ?? 0));
        if (options.pick === 'filled') {
          const taken = lots.find((each) => each.lotNo === body.lotNo)!;
          lines.push({
            pickingLineId: 500 + lines.length,
            itemId: taken.itemId,
            lotId: taken.lotId,
            locationId: 21,
            pickedQty: body.qty,
            issuedQty: 0,
          });
          return jsonResponse(
            { conflictCause: 'user', code: 'NO_REMAINING_NEED', message: '더 집을 양이 없습니다' },
            { status: 409 },
          );
        }
        if (options.pick === 'conflict') {
          return jsonResponse(
            {
              conflictCause: 'user',
              code: 'LOT_NOT_PICKABLE',
              message: '보류 중인 LOT입니다',
              meta: { reasonCode: 'HELD' },
            },
            { status: 409 },
          );
        }
        const lot = lots.find((each) => each.lotNo === body.lotNo)!;
        const locationId = body.locationId ?? 0;
        lot.places[locationId] = (lot.places[locationId] ?? 0) - body.qty;
        const own = lines.find(
          (line) => line.lotId === lot.lotId && line.locationId === locationId,
        );
        if (own === undefined) {
          lines.push({
            pickingLineId: 500 + lines.length,
            itemId: lot.itemId,
            lotId: lot.lotId,
            locationId,
            pickedQty: body.qty,
            issuedQty: 0,
          });
        } else {
          own.pickedQty += body.qty;
        }
        loadCarts(
          own?.pickingLineId ?? lines.at(-1)!.pickingLineId,
          items.find((each) => each.itemId === lot.itemId)!,
          body.qty,
        );
        return jsonResponse(detail());
      },
    },
    {
      match: (request) => /picking-carts\/\d+:close$/.test(new URL(request.url).pathname),
      respond: async (request) => {
        closes.push({
          workerNo: request.headers.get('X-Worker-No'),
          key: request.headers.get('Idempotency-Key'),
          body: await request.json(),
        });
        if (closeDropsLeft > 0) {
          closeDropsLeft -= 1;
          throw new TypeError('Failed to fetch');
        }
        if (options.closeRejected === true)
          return jsonResponse(
            {
              errors: [
                { scope: 'screen', code: 'STATE_LOCKED', message: '이미 마감한 대차입니다' },
              ],
            },
            { status: 409 },
          );
        const id = Number(/(\d+):close$/.exec(new URL(request.url).pathname)![1]);
        const cart = carts.find((each) => each.id === id)!;
        cart.closed = true;
        return jsonResponse({
          pickingCartId: id,
          cartNo: cart.no,
          qty: cart.qty,
          uomCode: 'EA',
          labelIssue: null,
        });
      },
    },
    {
      match: at('/logistics/goods-issues'),
      respond: async (request) => {
        const body = (await request.json()) as (typeof issues)[number];
        issues.push(body);
        for (const sent of body.lines) {
          lines.find((line) => line.pickingLineId === sent.pickingLineId)!.issuedQty +=
            sent.issueQty;
        }
        return jsonResponse({ goodsIssue: { goodsIssueNo: 'GI-1' }, lines: [] }, { status: 201 });
      },
    },
    {
      match: at('/logistics/pick-units'),
      respond: (request) => {
        const lotNo = new URL(request.url).searchParams.get('lotNo');
        return pickUnitOf(lots.find((each) => each.lotNo === lotNo)!);
      },
    },
    {
      match: at('/logistics/pick-units:register'),
      respond: async (request) => {
        const body = (await request.json()) as { lotId: number; unitCode: string; qty: number };
        registers.push({
          body,
          ifMatch: request.headers.get('If-Match'),
          workerNo: request.headers.get('X-Worker-No'),
        });
        const lot = lots.find((each) => each.lotId === body.lotId)!;
        itemVersion += 1;
        if (conflictLeft > 0) {
          conflictLeft -= 1;
          return jsonResponse({ conflictCause: 'user', message: '충돌' }, { status: 409 });
        }
        if (body.unitCode === 'CART') cartQtys.set(lot.itemId, body.qty);
        else items.find((each) => each.itemId === lot.itemId)!.bagQty = body.qty;
        return pickUnitOf(lot);
      },
    },
    {
      match: at('/logistics/picking-orders'),
      respond: () => {
        const all = options.orders ?? [order()];
        return jsonResponse({ items: all, page: { ...PAGE, total: all.length } });
      },
    },
    {
      match: at('/logistics/picking-orders/7/my-zones'),
      respond: async (request) => {
        savedZones.push(((await request.json()) as { zones: string[] }).zones);
        return new Response(null, { status: 204 });
      },
    },
    {
      match: at('/logistics/picking-orders/7'),
      respond: async () => {
        await new Promise((resolve) => setTimeout(resolve, options.detailDelayMs ?? 0));
        if (options.down === true) throw new TypeError('Failed to fetch');
        return jsonResponse(detail());
      },
    },
    {
      match: at('/trace/lots'),
      respond: (request) => {
        const code = new URL(request.url).searchParams.get('lotNo');
        const lot = lots.find((each) => each.lotNo === code);
        return jsonResponse({
          items:
            lot === undefined
              ? []
              : [
                  {
                    lotId: lot.lotId,
                    lotNo: lot.lotNo,
                    itemId: lot.itemId,
                    uomId: 9,
                    statusCode: lot.statusCode ?? 'NORMAL',
                    lifecycleStatusCode: 'ACTIVE',
                    package: packageOf(lot),
                  },
                ],
          page: PAGE,
        });
      },
    },
    {
      match: (request) => /^\/trace\/lots\/\d+$/.test(new URL(request.url).pathname),
      respond: (request) => {
        const lot = lots.find((each) => request.url.endsWith(`/${String(each.lotId)}`))!;
        return jsonResponse({
          lot: {
            lotId: lot.lotId,
            lotNo: lot.lotNo,
            itemId: lot.itemId,
            uomId: 9,
            statusCode: 'NORMAL',
            lifecycleStatusCode: 'ACTIVE',
            package: packageOf(lot),
          },
        });
      },
    },
    {
      match: at('/inventory/stock-shortages'),
      respond: async (request) => {
        const body = await noteShortageCall(request);
        const reply = options.shortageReplies?.shift()?.();
        if (reply !== undefined) return reply;
        const locationId = body.locationId!;
        const item = items.find((each) => each.itemId === body.itemId)!;
        const held = lots
          .filter((lot) => lot.itemId === body.itemId && (lot.places[locationId] ?? 0) > 0)
          .map((lot) => {
            const qty = lot.places[locationId]!;
            lot.places[locationId] = 0;
            lot.shortages = { ...lot.shortages, [locationId]: qty };
            return { lotId: lot.lotId, lotNo: lot.lotNo, qty };
          });
        const qty = held.reduce((sum, lot) => sum + lot.qty, 0);
        item.noStockQty = (item.noStockQty ?? 0) + qty;
        item.shortageQty = (item.shortageQty ?? 0) + qty;
        item.locationIds = item.locationIds?.filter((each) => each !== locationId) ?? [];
        return jsonResponse({ stockShortageId: 1, lots: held }, { status: 201 });
      },
    },
    {
      match: at('/inventory/stock-shortages:cancel'),
      respond: async (request) => {
        const { lotId, locationId } = await noteShortageCall(request);
        const lot = lots.find((each) => each.lotId === lotId)!;
        const releasedQty = lot.shortages?.[locationId!] ?? 0;
        lot.places[locationId!] = releasedQty;
        lot.shortages = {};
        return jsonResponse({ lotId, locationId, releasedQty });
      },
    },
    {
      match: at('/inventory/balances'),
      respond: (request) => {
        const query = new URL(request.url).searchParams;
        if (query.has('itemId'))
          return jsonResponse({
            items: [],
            page: PAGE,
            summary: {
              availableQty: lots
                .filter((lot) => String(lot.itemId) === query.get('itemId'))
                .reduce((sum, lot) => sum + (lot.places[Number(query.get('locationId'))] ?? 0), 0),
            },
          });
        const lotId = Number(query.get('lotId'));
        const lot = lots.find((each) => each.lotId === lotId);
        const places = Object.entries({
          ...Object.fromEntries(Object.keys(lot?.shortages ?? {}).map((id) => [id, 0])),
          ...lot?.places,
        });
        return jsonResponse({
          items: places.map(([locationId, qty]) => ({
            lotId,
            locationId: Number(locationId),
            locationCode: `L${locationId}`,
            onHandQty: qty,
            availableQty: qty,
            shortageQty: lot?.shortages?.[Number(locationId)] ?? 0,
          })),
          page: { ...PAGE, total: places.length },
        });
      },
    },
    {
      match: (request) => /^\/mdm\/locations\/\d+$/.test(new URL(request.url).pathname),
      respond: (request) => {
        const locationId = Number(new URL(request.url).pathname.split('/').at(-1));
        return jsonResponse({
          location: {
            locationId,
            warehouseId: 11,
            locationCode: `L${String(locationId)}`,
            locationName: `L${String(locationId)}`,
            aliasName: ALIAS[locationId] ?? null,
            locationLevelCode: 'CELL',
            isLeaf: true,
            isActive: true,
          },
          editability: {},
        });
      },
    },
    {
      match: at('/mdm/uoms'),
      respond: () =>
        jsonResponse({
          items: [
            { uomId: 9, uomCode: 'EA' },
            { uomId: 10, uomCode: 'BAG' },
          ],
          page: PAGE,
        }),
    },
    {
      match: at('/mdm/code-values'),
      respond: (request) => {
        const isIssueType = new URL(request.url).searchParams.get('codeGroupCode') === 'ISSUE_TYPE';
        return jsonResponse({
          items: isIssueType
            ? [{ code: 'PRODUCTION', codeName: 'PRODUCTION', nameKo: '생산 투입', isActive: true }]
            : [],
          page: PAGE,
        });
      },
    },
  ]);

  renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <MaterialPickingScreen />
      </SignedIn>
    </MemoryRouter>,
    {
      fetch: (request) => {
        asked.push(new URL(request.url).pathname);
        return stub(request);
      },
    },
  );

  const pickByOther = (itemId: number, pickedQty: number, after: Partial<Line> = {}) => {
    const lot = lots.find((each) => each.itemId === itemId)!;
    lines.push({
      pickingLineId: 500 + lines.length,
      itemId,
      lotId: lot.lotId,
      locationId: 21,
      pickedQty,
      issuedQty: 0,
      ...after,
    });
  };

  return { savedZones, picks, issues, registers, closes, shortageCalls, asked, pickByOther };
};

const openOrder = async (requestNo = 'PK-7') => {
  await userEvent.click(await screen.findByRole('button', { name: t.orders.open(requestNo) }));
};

const rowOf = async (itemCode: string): Promise<HTMLElement> => {
  const open = await screen.findByRole('button', { name: t.lines.open(`${itemCode} 자재`) });
  return open.closest('tr')!;
};

const holdRow = async (code: string) => {
  fireEvent.pointerDown(await rowOf(code), { button: 0, isPrimary: true });
};

const recordButton = () => screen.findByRole('button', { name: t.pick });

const PIN: Item = {
  itemId: 31,
  itemCode: 'PIN',
  requestedQty: 1200,
  noStockQty: 300,
  locationIds: [21],
};
const BUSH: Item = { itemId: 32, itemCode: 'BUSH', requestedQty: 30, noStockQty: 30 };
const PIN_LOT: Lot = { lotId: 4, lotNo: 'LOT-PIN', itemId: 31, places: { 21: 900 } };

beforeEach(() => {
  cleanup();
  store.clear();
});

const toggleNoStock = async (count: number, open: boolean) => {
  await userEvent.click(
    await screen.findByRole('button', { name: new RegExp(t.lines.noStockToggle(count, open)) }),
  );
};

describe('품목 단위 지시서 피킹', () => {
  it('피킹한 LOT이 없어도 품목마다 위치와 남은 수량을 보인다', async () => {
    mount({ items: [PIN, BUSH] });
    await openOrder();

    const pin = await rowOf('PIN');
    expect(await within(pin).findByText('A1.1')).toBeInTheDocument();
    expect(within(pin).getByText('0/1,200')).toBeInTheDocument();
    expect(pin).not.toHaveTextContent('300');
    expect(await rowOf('BUSH')).toBeInTheDocument();
    expect(screen.queryByText(t.lines.none)).not.toBeInTheDocument();
  });

  it('목록을 보는 동안 맨 위 요청의 상세를 미리 받고, 위치 이름은 따로 묻지 않는다', async () => {
    const { asked } = mount({ items: [PIN], lots: [] });
    await screen.findByRole('button', { name: t.orders.open('PK-7') });
    await waitFor(() => expect(asked).toContain('/logistics/picking-orders/7'));

    await openOrder();
    expect(await within(await rowOf('PIN')).findByText('A1.1')).toBeInTheDocument();
    expect(asked.filter((path) => path.startsWith('/mdm/locations'))).toEqual([]);
  });

  it('남은 수량을 채울 재고가 없는 자재만 재고 없음으로 보인다', async () => {
    mount({ items: [PIN, BUSH], lots: [] });
    await openOrder();

    await rowOf('BUSH');
    await toggleNoStock(1, true);
    expect(screen.queryByRole('button', { name: t.lines.open('BUSH') })).not.toBeInTheDocument();
    await toggleNoStock(1, false);
    const bush = await rowOf('BUSH');
    expect(bush).toHaveAttribute('data-out-of-stock', 'true');
    expect(bush).toHaveTextContent(t.lines.noStock);
    const pin = await rowOf('PIN');
    expect(pin).toHaveAttribute('data-out-of-stock', 'false');
    expect(pin).not.toHaveTextContent(t.lines.noStock);
  });

  it('같은 품목의 LOT을 스캔하면 재고만큼 채워 위치와 함께 보낸다', async () => {
    const { picks } = mount({ items: [PIN], lots: [{ ...PIN_LOT, places: { 21: 900 } }] });
    await openOrder();
    await rowOf('PIN');

    scanLikeDevice('LOT-PIN');
    expect(await screen.findByDisplayValue('900')).toBeInTheDocument();
    await userEvent.click(await recordButton());

    await waitFor(() => expect(picks).toHaveLength(1));
    expect(picks[0]).toMatchObject({ lotNo: 'LOT-PIN', qty: 900, locationId: 21 });
    expect(await within(await rowOf('PIN')).findByText('900/1,200')).toBeInTheDocument();
  });

  it('같은 LOT이 두 위치에 있으면 꺼낸 위치를 고른 뒤 그 위치의 재고로 채운다', async () => {
    const { picks } = mount({
      items: [{ ...PIN, noStockQty: 0, locationIds: [21, 22] }],
      lots: [{ ...PIN_LOT, places: { 21: 300, 22: 200 } }],
    });
    await openOrder();
    await rowOf('PIN');

    scanLikeDevice('LOT-PIN');
    const dialog = await screen.findByRole('dialog', { name: t.place.title });
    await userEvent.click(within(dialog).getByRole('button', { name: /B2\.3/ }));

    expect(await screen.findByDisplayValue('200')).toBeInTheDocument();
    await userEvent.click(await recordButton());
    await waitFor(() => expect(picks).toHaveLength(1));
    expect(picks[0]).toMatchObject({ qty: 200, locationId: 22 });
  });

  it('위치 선택을 취소하면 아무것도 보내지 않고 스캔 전으로 돌아간다', async () => {
    const { picks } = mount({
      items: [PIN],
      lots: [{ ...PIN_LOT, places: { 21: 300, 22: 200 } }],
    });
    await openOrder();
    await rowOf('PIN');

    scanLikeDevice('LOT-PIN');
    const dialog = await screen.findByRole('dialog', { name: t.place.title });
    await userEvent.click(within(dialog).getByRole('button', { name: t.place.cancel }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: t.place.title })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole('button', { name: t.pick })).not.toBeInTheDocument();
    expect(picks).toEqual([]);
  });

  it('위치 창이 떠 있을 때 스캐너의 Enter가 들어와도 위치가 저절로 골라지지 않는다', async () => {
    const { picks } = mount({
      items: [PIN],
      lots: [{ ...PIN_LOT, places: { 21: 300, 22: 200 } }],
    });
    await openOrder();
    await rowOf('PIN');

    scanLikeDevice('LOT-PIN');
    const dialog = await screen.findByRole('dialog', { name: t.place.title });
    within(dialog).getByRole('button', { name: /A1\.1/ }).focus();
    await userEvent.keyboard('{Enter}');

    expect(screen.getByRole('dialog', { name: t.place.title })).toBeInTheDocument();
    expect(picks).toEqual([]);
  });

  it('요청에 없는 품목과 재고 없는 LOT은 이유를 보이고 피킹하지 않는다', async () => {
    mount({
      items: [PIN],
      lots: [
        { lotId: 8, lotNo: 'LOT-OTHER', itemId: 99, places: { 21: 10 } },
        { ...PIN_LOT, places: {} },
      ],
    });
    await openOrder();
    await rowOf('PIN');

    scanLikeDevice('LOT-OTHER');
    expect(await screen.findByText(t.scan.notInOrder)).toBeInTheDocument();
    scanLikeDevice('LOT-PIN');
    expect(await screen.findByText(t.scan.noStock)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.pick })).not.toBeInTheDocument();
  });

  it('이미 다 피킹한 LOT을 다시 스캔하면 재고 없음이 아니라 피킹했다고 알린다', async () => {
    mount({ items: [{ ...PIN, noStockQty: 0 }], lots: [{ ...PIN_LOT, places: { 21: 900 } }] });
    await openOrder();
    await rowOf('PIN');

    scanLikeDevice('LOT-PIN');
    await screen.findByDisplayValue('900');
    await userEvent.click(await recordButton());
    await waitFor(async () => expect(await rowOf('PIN')).toHaveTextContent('900/1,200'));
    scanLikeDevice('LOT-PIN');

    expect(await screen.findByText(t.scan.picked)).toBeInTheDocument();
    expect(screen.queryByText(t.scan.noStock)).not.toBeInTheDocument();
  });

  it('등록되지 않은 피킹은 받은 이유를 그대로 보인다', async () => {
    mount({ items: [PIN], lots: [{ ...PIN_LOT, places: { 21: 900 } }], pick: 'conflict' });
    await openOrder();
    await rowOf('PIN');

    scanLikeDevice('LOT-PIN');
    await screen.findByDisplayValue('900');
    await userEvent.click(await recordButton());

    expect(await screen.findByText('보류 중인 LOT입니다')).toBeInTheDocument();
  });

  it('수량을 채운 뒤 연결이 끊겨도 피킹을 전송 대기로 남기고, 연결되면 한 번만 보낸다', async () => {
    const options: Parameters<typeof mount>[0] = {
      items: [PIN],
      lots: [{ ...PIN_LOT, places: { 21: 900 } }],
    };
    const { picks } = mount(options);
    await openOrder();
    await rowOf('PIN');

    scanLikeDevice('LOT-PIN');
    await screen.findByDisplayValue('900');
    options.down = true;
    await userEvent.click(await recordButton());

    expect(await screen.findByText(t.lines.queued('900'))).toBeInTheDocument();
    expect(screen.queryByText(t.saveFailed)).not.toBeInTheDocument();
    expect(picks).toHaveLength(0);

    options.down = false;
    window.dispatchEvent(new Event('online'));
    await waitFor(() => expect(picks).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText(t.lines.queued('900'))).not.toBeInTheDocument());
    expect(await rowOf('PIN')).toHaveTextContent('900/1,200');
    expect(picks).toHaveLength(1);
  });

  it.each(['INSPECTION_PENDING', 'DEFECTIVE', 'SCRAPPED'] as const)(
    '피킹할 수 없는 상태(%s)의 LOT은 재고 없음이 아니라 그 상태를 알린다',
    async (statusCode) => {
      mount({ items: [PIN], lots: [{ ...PIN_LOT, statusCode, places: { 21: 0 } }] });
      await openOrder();
      await rowOf('PIN');

      scanLikeDevice('LOT-PIN');

      expect(await screen.findByText(t.scan.blocked[statusCode])).toBeInTheDocument();
      expect(screen.queryByText(t.scan.noStock)).not.toBeInTheDocument();
    },
  );

  it('자재 줄을 누른 뒤 다른 요청 자재를 스캔하면 그 자재로 넘어간다', async () => {
    mount({
      items: [PIN, { itemId: 33, itemCode: 'TERMINAL', requestedQty: 5000, locationIds: [22] }],
      lots: [{ ...PIN_LOT, places: { 21: 900 } }],
    });
    await openOrder();
    await userEvent.click(within(await rowOf('TERMINAL')).getByRole('button'));

    scanLikeDevice('LOT-PIN');

    expect(await screen.findByDisplayValue('900')).toBeInTheDocument();
  });

  it('자재를 고른 상태에서 뒤로 가면 한 번에 피킹 요청 목록으로 나간다', async () => {
    mount({ items: [PIN] });
    await openOrder();
    await userEvent.click(within(await rowOf('PIN')).getByRole('button'));

    act(() => {
      runBackStep();
    });

    expect(await screen.findByText(t.orders.legend)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: t.card.label })).not.toBeInTheDocument();
  });

  describe('다른 작업자의 피킹 반영', () => {
    const DETAIL_PATH = '/logistics/picking-orders/7';
    const timers = new Map<number, () => void>();
    const passInterval = async () => {
      await act(async () => {
        for (const run of timers.values()) run();
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
    };

    beforeEach(() => {
      timers.clear();
      const start = window.setInterval.bind(window);
      const stop = window.clearInterval.bind(window);
      vi.spyOn(window, 'setInterval').mockImplementation(((run: () => void, ms?: number) => {
        const id = start(run, ms) as unknown as number;
        if (ms === PICKING_REFRESH_MS) timers.set(id, run);
        return id;
      }) as typeof window.setInterval);
      vi.spyOn(window, 'clearInterval').mockImplementation((id) => {
        timers.delete(id as number);
        stop(id);
      });
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('다른 기기가 재고를 다 가져간 LOT을 찍어 둔 동안에도 목록을 갱신한다', async () => {
      const { pickByOther } = mount({
        items: [{ ...PIN, requestedQty: 900, noStockQty: 0 }, BUSH],
        lots: [{ ...PIN_LOT, places: {} }],
      });
      await openOrder();
      await rowOf('PIN');
      scanLikeDevice('LOT-PIN');
      expect(await screen.findByText(t.scan.noStock)).toBeInTheDocument();

      pickByOther(31, 900);
      await passInterval();

      await waitFor(async () => expect(await rowOf('PIN')).toHaveAttribute('data-done', 'true'));
    });

    it('요청을 열어 두면 다른 작업자가 피킹한 수량이 화면에 나타난다', async () => {
      const { pickByOther } = mount({
        items: [{ ...PIN, noStockQty: 0 }],
        lots: [{ ...PIN_LOT }],
      });
      await openOrder();
      expect(await rowOf('PIN')).toHaveTextContent('0/1,200');

      pickByOther(31, 500);
      await passInterval();

      expect(await rowOf('PIN')).toHaveTextContent('500/1,200');
    });

    it('다른 작업자가 피킹한 자재는 제자리에 두고 내가 피킹한 자재만 맨 위로 올린다', async () => {
      const { pickByOther } = mount({
        items: [
          { ...PIN, locationIds: [21], noStockQty: 0 },
          { itemId: 32, itemCode: 'BOLT', requestedQty: 5000, locationIds: [22] },
          { itemId: 33, itemCode: 'CLIP', requestedQty: 5000, locationIds: [23] },
        ],
        lots: [
          { ...PIN_LOT },
          { ...PIN_LOT, lotId: 902, lotNo: 'LOT-BOLT', itemId: 32, places: { 22: 900 } },
          { ...PIN_LOT, lotId: 903, lotNo: 'LOT-CLIP', itemId: 33, places: { 23: 900 } },
        ],
      });
      const order = () =>
        screen
          .getAllByRole('row')
          .flatMap((row) => /PIN|BOLT|CLIP/.exec(row.textContent ?? '')?.[0] ?? []);
      await openOrder();
      await rowOf('PIN');
      expect(order()).toEqual(['PIN', 'BOLT', 'CLIP']);

      pickByOther(32, 100);
      await passInterval();
      expect(await rowOf('BOLT')).toHaveTextContent('100/5,000');
      expect(order()).toEqual(['PIN', 'BOLT', 'CLIP']);

      scanLikeDevice('LOT-CLIP');
      await screen.findByDisplayValue('900');
      await userEvent.click(screen.getByRole('button', { name: t.pick }));
      await waitFor(() => expect(order()).toEqual(['CLIP', 'PIN', 'BOLT']));
    });

    it('스캔한 자재가 있으면 갱신을 멈춘다', async () => {
      const { asked, pickByOther } = mount({
        items: [{ ...PIN, noStockQty: 0 }],
        lots: [{ ...PIN_LOT }],
      });
      await openOrder();
      await rowOf('PIN');
      scanLikeDevice('LOT-PIN');
      expect(await screen.findByDisplayValue('900')).toBeInTheDocument();
      const before = asked.filter((path) => path === DETAIL_PATH).length;

      pickByOther(31, 500);
      await passInterval();

      expect(asked.filter((path) => path === DETAIL_PATH)).toHaveLength(before);
      expect(screen.getByDisplayValue('900')).toBeInTheDocument();
    });

    it('피킹 요청 목록으로 나가면 갱신을 멈춘다', async () => {
      mount({ items: [PIN] });
      await openOrder();
      await rowOf('PIN');
      await waitFor(() => expect(timers.size).toBe(1));

      act(() => {
        runBackStep();
      });

      await screen.findByText(t.orders.legend);
      expect(timers.size).toBe(0);
    });
  });

  describe('내 구역 고르기', () => {
    const codeOf = (index: number) => `ITEM${String(index).padStart(2, '0')}`;
    const itemsIn = (count: number): Item[] =>
      Array.from({ length: count }, (_, index) => ({
        itemId: 100 + index,
        itemCode: codeOf(index),
        requestedQty: 10,
        locationIds: [index < 2 ? 31 : index < 4 ? 32 : 33],
      }));
    const lotsIn = (count: number): Lot[] =>
      itemsIn(count).map((item, index) => ({
        lotId: 700 + index,
        lotNo: `LOT-${item.itemCode}`,
        itemId: item.itemId,
        places: { [item.locationIds![0]!]: 10 },
      }));
    const openFilter = async () => {
      const filter = await screen.findByRole('button', { name: /^필터/ });
      if (filter.getAttribute('aria-expanded') === 'false') await userEvent.click(filter);
    };
    const openZones = async () => {
      await rowOf(codeOf(0));
      await openFilter();
      await userEvent.click(await screen.findByRole('button', { name: /^구역/ }));
      return screen.findByRole('dialog');
    };
    const choose = async (name: RegExp, items: number) => {
      const dialog = await openZones();
      await userEvent.click(within(dialog).getByRole('button', { name }));
      await userEvent.click(
        within(dialog).getByRole('button', { name: `${t.zones.show} ${t.zones.shown(1, items)}` }),
      );
    };
    const pickLot = async (code: string) => {
      scanLikeDevice(`LOT-${code}`);
      await screen.findByDisplayValue('10');
      await userEvent.click(await recordButton());
      await waitFor(async () => expect(await rowText(code)).toMatch(/10\/10|없음/));
    };
    const rowText = async (code: string) => {
      const open = screen.queryByRole('button', { name: t.lines.open(`${code} 자재`) });
      return open?.closest('tr')?.textContent ?? '없음';
    };
    const card = () => screen.findByRole('region', { name: t.card.label });

    it('자재가 적은 요청에는 구역 버튼을 두지 않는다', async () => {
      mount({ items: itemsIn(20) });
      await openOrder();
      await rowOf(codeOf(0));
      await openFilter();

      expect(screen.queryByRole('button', { name: /^구역/ })).not.toBeInTheDocument();
    });

    it('다른 기기가 고른 구역은 외곽선으로 구분하고, 그 구역도 고를 수 있다', async () => {
      const { savedZones } = mount({
        items: itemsIn(25),
        zoneSelections: [{ terminalId: 12, workerNo: '100099', zones: ['K-45'] }],
      });
      await openOrder();
      const dialog = await openZones();
      const taken = within(dialog).getByRole('button', { name: /^K-45/ });

      expect(taken).toHaveAccessibleDescription(t.zones.taken);
      expect(
        within(dialog).getByRole('button', { name: /^A-02/ }),
      ).not.toHaveAccessibleDescription();
      expect(savedZones).toEqual([]);

      await userEvent.click(taken);
      await userEvent.click(
        within(dialog).getByRole('button', { name: `${t.zones.show} ${t.zones.shown(1, 2)}` }),
      );

      await waitFor(() => expect(savedZones).toEqual([['K-45']]));
    });

    it('다른 기기가 고른 구역이 없으면 외곽선 설명도 없다', async () => {
      mount({ items: itemsIn(25) });
      await openOrder();
      const dialog = await openZones();

      expect(within(dialog).queryByText(t.zones.taken)).not.toBeInTheDocument();
    });

    it('필터를 접으면 구역 버튼도 접히고, 고른 구역은 남아 필터 버튼에 표시된다', async () => {
      mount({ items: itemsIn(25) });
      await openOrder();
      await rowOf(codeOf(0));
      expect(screen.queryByRole('button', { name: /^구역/ })).not.toBeInTheDocument();
      await choose(/^K-45/, 2);

      await userEvent.click(screen.getByRole('button', { name: /^필터/ }));

      expect(screen.queryByRole('button', { name: /^구역/ })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /^필터/ })).toHaveTextContent(t.zones.active(1));
      expect(screen.queryByRole('button', { name: t.lines.open(`${codeOf(0)} 자재`) })).toBeNull();
      expect(await rowOf(codeOf(2))).toBeInTheDocument();
    });

    it('고른 구역의 자재만 보이고 카드도 그 구역 자재를 가리킨다', async () => {
      mount({ items: itemsIn(25) });
      await openOrder();
      await choose(/^K-45/, 2);

      expect(await rowOf(codeOf(2))).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: t.lines.open(`${codeOf(0)} 자재`) })).toBeNull();
      expect(await card()).toHaveTextContent(codeOf(2));
      expect(JSON.parse(store.get(MY_ZONES_KEY)!)).toMatchObject({ zones: ['K-45'] });
    });

    it('칸을 길게 눌러 끌면 그 사이 구역을 한꺼번에 고르고, 손을 떼도 풀리지 않는다', async () => {
      mount({ items: itemsIn(25) });
      await openOrder();
      const dialog = await openZones();
      const first = within(dialog).getByRole('button', { name: /^A-02/ });
      const last = within(dialog).getByRole('button', { name: /^L-1/ });
      const at = vi.fn(() => last);
      document.elementFromPoint = at;

      fireEvent.pointerDown(first, { button: 0, isPrimary: true });
      await waitFor(() => expect(first).toHaveAttribute('aria-pressed', 'true'));
      fireEvent.pointerMove(first, { isPrimary: true });
      fireEvent.pointerUp(first, { isPrimary: true });
      fireEvent.click(first);

      expect(at).toHaveBeenCalled();
      expect(
        within(dialog).getByRole('button', { name: `${t.zones.show} ${t.zones.shown(3, 25)}` }),
      ).toBeInTheDocument();
      Reflect.deleteProperty(document, 'elementFromPoint');
    });

    it('다른 구역 자재를 스캔해도 피킹되고 고른 구역은 그대로다', async () => {
      const { picks } = mount({ items: itemsIn(25), lots: lotsIn(25) });
      await openOrder();
      await choose(/^K-45/, 2);

      await pickLot(codeOf(0));

      expect(picks).toHaveLength(1);
      expect(screen.getByRole('button', { name: /^구역/ })).toHaveTextContent('K-45');
      expect(await card()).toHaveTextContent(codeOf(2));
    });

    it('구역을 끝내면 알리고 많이 남은 구역으로 옮길 수 있다', async () => {
      mount({ items: itemsIn(25), lots: lotsIn(25) });
      await openOrder();
      await choose(/^K-45/, 2);
      await pickLot(codeOf(2));
      expect(await card()).toHaveTextContent(codeOf(3));
      await pickLot(codeOf(3));

      expect(await screen.findByText(t.zones.finished('K-45'))).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: /^L-1.*21종 남음/ }));

      expect(await rowOf(codeOf(4))).toBeInTheDocument();
      expect(screen.queryByText(t.zones.finished('K-45'))).not.toBeInTheDocument();
    });

    it('구역을 고르지 않아도 자재를 끝내면 카드가 다음 위치의 자재를 가리킨다', async () => {
      mount({ items: itemsIn(25), lots: lotsIn(25) });
      await openOrder();
      await rowOf(codeOf(0));
      await pickLot(codeOf(2));

      expect(await card()).toHaveTextContent(codeOf(3));
    });
  });

  it.each([
    ['아직 출고하지 않았으면 알린다', 0, 1],
    ['이미 출고했으면 알리지 않는다', 100, 0],
  ])('피킹한 뒤 보류된 LOT은 %s', async (_, issuedQty, count) => {
    const { pickByOther } = mount({ items: [PIN], lots: [{ ...PIN_LOT }] });
    pickByOther(31, 100, { issuedQty, held: true });
    await openOrder();
    await rowOf('PIN');

    expect(screen.queryAllByText(t.lines.held)).toHaveLength(count);
  });

  describe('요청 정보', () => {
    const LINE = { productionLineId: 89, lineCode: 'OP2', lineName: '조립 2라인', nameVi: null };
    const REQUEST = {
      issueRequestNo: 'MIR-1',
      requestedAt: '2026-12-30T11:00:00Z',
      requiredAt: '2026-12-31T01:00:00Z',
      productionLine: LINE,
      toWarehouse: { warehouseId: 53, warehouseCode: 'S530', warehouseName: '생산창고' },
    };
    const PRODUCT = { itemId: 99, itemCode: 'AAR5WY1', itemName: 'FS-540', nameVi: null };
    const WORK_ORDER = {
      workOrderId: 80,
      workOrderNo: 'WO-80',
      planDate: null,
      plannedStartAt: null,
      productionLine: LINE,
      item: PRODUCT,
    };

    it('제품과 생산라인, 필요 시각을 보이고 누르면 요청 번호와 W/O까지 보인다', async () => {
      mount({
        items: [PIN],
        lots: [{ ...PIN_LOT }],
        orders: [order({ ...REQUEST, demandWorkOrders: [WORK_ORDER] })],
      });
      await openOrder(REQUEST.issueRequestNo);
      await rowOf('PIN');

      const info = screen.getByRole('button', { name: /AAR5WY1 FS-540/ });
      expect(info).toHaveTextContent('12-31 (목) 08:00까지, 조립 2라인');
      await userEvent.click(info);

      const dialog = await screen.findByRole('dialog', { name: t.request.title });
      for (const text of ['MIR-1', 'WO-80', 'S530', '12-30 (수) 18:00', t.request.progress(1, 0)]) {
        expect(within(dialog).getByText(text)).toBeInTheDocument();
      }
      await userEvent.click(within(dialog).getByRole('button', { name: t.request.close }));
      expect(screen.queryByRole('dialog', { name: t.request.title })).not.toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: /LOT/ })).toHaveFocus();
    });

    it('제품이 여럿이면 나머지 제품 수를 붙인다', async () => {
      const other = {
        ...WORK_ORDER,
        workOrderId: 81,
        item: { ...PRODUCT, itemId: 100, itemCode: 'AAR5WY2' },
      };
      mount({
        items: [PIN],
        lots: [{ ...PIN_LOT }],
        orders: [order({ ...REQUEST, demandWorkOrders: [WORK_ORDER, other] })],
      });
      await openOrder(REQUEST.issueRequestNo);
      await rowOf('PIN');

      expect(screen.getByRole('button', { name: /AAR5WY1 FS-540 외 1종/ })).toBeInTheDocument();
    });

    it('제품이 없는 요청은 도착 창고와 요청 번호를 보이고 빈 항목은 뺀다', async () => {
      mount({
        items: [PIN],
        lots: [{ ...PIN_LOT }],
        orders: [order({ ...REQUEST, productionLine: null })],
      });
      await openOrder(REQUEST.issueRequestNo);
      await rowOf('PIN');

      const info = screen.getByRole('button', { name: /^도착 S530/ });
      expect(info).toHaveTextContent('MIR-1');
      await userEvent.click(info);

      const dialog = await screen.findByRole('dialog', { name: t.request.title });
      expect(within(dialog).queryByText(t.request.products)).not.toBeInTheDocument();
      expect(within(dialog).queryByText(t.request.workOrders)).not.toBeInTheDocument();
    });
  });

  it('고른 자재의 카드는 품목코드와 품목명을 따로 한 줄씩 보인다', async () => {
    mount({ items: [PIN] });
    await openOrder();
    await userEvent.click(within(await rowOf('PIN')).getByRole('button'));

    const card = await screen.findByRole('region', { name: t.card.label });
    const code = within(card).getByText('PIN').closest('p');
    const name = within(card).getByText('자재').closest('p');
    expect(code).toHaveTextContent(/^PIN$/);
    expect(name).not.toBe(code);
  });

  it('자재 줄을 누른 뒤 요청에 없는 자재를 스캔하면 요청의 품목이 아니라고 알린다', async () => {
    mount({ items: [PIN], lots: [{ ...PIN_LOT, itemId: 99, places: { 21: 900 } }] });
    await openOrder();
    await userEvent.click(within(await rowOf('PIN')).getByRole('button'));

    scanLikeDevice('LOT-PIN');

    expect(await screen.findByText(t.scan.notInOrder)).toBeInTheDocument();
  });

  it('전송 대기 피킹은 품목의 수량에 더해 보인다', async () => {
    mount({ items: [PIN], lots: [{ ...PIN_LOT, places: { 21: 900 } }], pick: 'offline' });
    await openOrder();
    await rowOf('PIN');

    scanLikeDevice('LOT-PIN');
    await screen.findByDisplayValue('900');
    await userEvent.click(await recordButton());

    expect(await within(await rowOf('PIN')).findByText('900/1,200')).toBeInTheDocument();
    expect(await screen.findByText(t.lines.queued('900'))).toBeInTheDocument();
  });

  it('다 피킹한 자재는 피킹한 LOT을 꺼낸 위치를 보인다', async () => {
    mount({
      items: [{ ...PIN, requestedQty: 900, noStockQty: 0 }],
      lots: [{ ...PIN_LOT, places: { 22: 900 } }],
    });
    await openOrder();
    expect(await within(await rowOf('PIN')).findByText('A1.1')).toBeInTheDocument();
    scanLikeDevice('LOT-PIN');
    await userEvent.click(await recordButton());

    await waitFor(async () => expect(await rowOf('PIN')).toHaveAttribute('data-done', 'true'));
    expect(await within(await rowOf('PIN')).findByText('B2.3')).toBeInTheDocument();
    expect(within(await rowOf('PIN')).queryByText('A1.1')).not.toBeInTheDocument();
  });

  it('피킹 취소 창의 수량은 목록과 같은 단위로 보인다', async () => {
    mount({
      items: [
        { ...PIN, requestedQty: 900, noStockQty: 0, bagQty: 100 },
        { itemId: 33, itemCode: 'TERMINAL', requestedQty: 5000, locationIds: [22], bagQty: 1000 },
        { itemId: 34, itemCode: 'LOOSE', requestedQty: 5500, locationIds: [22], bagQty: 1000 },
      ],
      lots: [{ ...PIN_LOT, places: { 21: 900 } }],
    });
    await openOrder();
    await waitFor(async () => expect(await rowOf('TERMINAL')).toHaveTextContent('0/5 BAG'));
    expect(await rowOf('LOOSE')).toHaveTextContent('0/5,500 EA');
    scanLikeDevice('LOT-PIN');
    await userEvent.click(await recordButton());

    await waitFor(async () =>
      expect(await rowOf('PIN')).toHaveTextContent(/9 BAG|9\/9 BAG|900\/950 EA/),
    );
    await holdRow('PIN');
    expect(
      within(await screen.findByRole('dialog', { name: `${t.unpick.title} PIN` })).getByText(
        '9 BAG',
      ),
    ).toBeInTheDocument();
  });

  it('목록이 낱개로 보이는 품목은 피킹 취소 창도 낱개로 보인다', async () => {
    mount({
      items: [{ ...PIN, requestedQty: 950, noStockQty: 0, bagQty: 100 }],
      lots: [{ ...PIN_LOT, places: { 21: 900 } }],
    });
    await openOrder();
    await rowOf('PIN');
    scanLikeDevice('LOT-PIN');
    await userEvent.click(await recordButton());
    await waitFor(async () => expect(await rowOf('PIN')).toHaveTextContent('900/950 EA'));

    await waitFor(async () =>
      expect(await rowOf('PIN')).toHaveTextContent(/9 BAG|9\/9 BAG|900\/950 EA/),
    );
    await holdRow('PIN');
    expect(
      within(await screen.findByRole('dialog', { name: `${t.unpick.title} PIN` })).getByText(
        /^900\sEA$/,
      ),
    ).toBeInTheDocument();
  });

  it('요청의 절반 넘게 기록해도 저장하는 동안 수량 오류를 보이지 않는다', async () => {
    const { picks } = mount({
      items: [{ ...PIN, requestedQty: 1200, noStockQty: 0 }],
      lots: [{ ...PIN_LOT, places: { 21: 900 } }],
      pickDelayMs: 50,
    });
    await openOrder();
    await rowOf('PIN');
    scanLikeDevice('LOT-PIN');
    await screen.findByDisplayValue('900');
    const record = await recordButton();
    const alerts: string[] = [];
    const observer = new MutationObserver(() => {
      alerts.push(...screen.queryAllByRole('alert').map((each) => each.textContent));
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    await userEvent.click(record);
    await waitFor(async () => expect(await rowOf('PIN')).toHaveTextContent('900/1,200'));
    await waitFor(() => expect(screen.queryByDisplayValue('900')).not.toBeInTheDocument());
    observer.disconnect();

    expect(picks).toHaveLength(1);
    expect(alerts.filter((text) => text !== '')).toEqual([]);
  });

  const countsWhile = async (work: () => Promise<void>): Promise<string[]> => {
    const counts: string[] = [];
    const read = () => {
      const text = document.querySelector('.pick-table__title strong')?.textContent ?? '';
      if (counts.at(-1) !== text) counts.push(text);
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    await work();
    observer.disconnect();

    return counts;
  };

  const recordPin = async (pick: 'ok' | 'filled') => {
    const { asked } = mount({
      items: [{ ...PIN, requestedQty: 900, noStockQty: 0 }, BUSH],
      lots: [{ ...PIN_LOT, places: { 21: 900 } }],
      pick,
      pickDelayMs: 50,
      detailDelayMs: 50,
    });
    await openOrder();
    await rowOf('PIN');
    scanLikeDevice('LOT-PIN');
    await screen.findByDisplayValue('900');
    const reads = () => asked.filter((path) => path === '/logistics/picking-orders/7').length;
    const before = reads();
    const counts = await countsWhile(async () => {
      await userEvent.click(await recordButton());
      await screen.findByText(pick === 'ok' ? t.pickDone.sent : t.pickDone.handledElsewhere('PIN'));
      await waitFor(() => expect(screen.queryByDisplayValue('900')).not.toBeInTheDocument());
    });

    return { counts, readsAfter: reads() - before };
  };

  it('기록한 뒤 상세를 다시 받지 않고, 완료 숫자가 줄었다 늘지 않는다', async () => {
    expect(await recordPin('ok')).toEqual({
      counts: [t.lines.progress(0, 2), t.lines.progress(1, 2)],
      readsAfter: 0,
    });
  });

  it.each([
    [9, 0],
    [11, 1],
  ])('목록을 받은 지 %i초면 기록하기 전에 목록을 %i번 다시 받는다', async (seconds, times) => {
    const { asked, picks } = mount({
      items: [PIN],
      lots: [{ ...PIN_LOT, places: { 21: 900 } }],
    });
    await openOrder();
    await rowOf('PIN');
    scanLikeDevice('LOT-PIN');
    await screen.findByDisplayValue('900');
    const reads = () => asked.filter((path) => path === '/logistics/picking-orders/7').length;
    const before = reads();
    const later = Date.now() + seconds * 1000;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => later);

    await userEvent.click(await recordButton());
    await waitFor(() => expect(picks).toHaveLength(1));
    clock.mockRestore();

    expect(reads() - before).toBe(times);
  });

  it('다른 기기가 먼저 끝낸 자재를 기록해도 완료 숫자가 줄었다 늘지 않는다', async () => {
    const { counts } = await recordPin('filled');

    expect(counts).toEqual([t.lines.progress(0, 2), t.lines.progress(1, 2)]);
  });

  it('스캔부터 기록까지 카드 안내가 빨간색으로 바뀌거나 사라지지 않는다', async () => {
    mount({
      items: [{ ...PIN, requestedQty: 1200, noStockQty: 0 }],
      lots: [{ ...PIN_LOT, places: { 21: 900 } }],
      pickDelayMs: 50,
    });
    await openOrder();
    await rowOf('PIN');
    const seen: string[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.oldValue !== null) seen.push(record.oldValue);
        record.addedNodes.forEach((node) => seen.push(node.textContent ?? ''));
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      characterDataOldValue: true,
    });
    scanLikeDevice('LOT-PIN');
    await screen.findByDisplayValue('900');
    const status = document.querySelector('.work-card__status');
    expect(status).toHaveTextContent('PINA1.1');
    await userEvent.click(await recordButton());
    await waitFor(async () => expect(await rowOf('PIN')).toHaveTextContent('900/1,200'));
    await screen.findByText(t.pickDone.sent);
    observer.disconnect();

    expect(seen.filter((text) => text.includes(t.scan.chooseLine))).toEqual([]);
  });

  it('자재를 불러오는 동안 출고할 자재가 없다고 하지 않고 스켈레톤을 보인다', async () => {
    mount({
      items: [PIN],
      lots: [{ ...PIN_LOT, places: { 21: 900 } }],
      detailDelayMs: 50,
    });
    const open = await screen.findByRole('button', { name: t.orders.open('PK-7') });
    const seen: string[] = [];
    let skeleton = false;
    const observer = new MutationObserver((records) => {
      for (const { addedNodes } of records)
        addedNodes.forEach((node) => seen.push(node.textContent ?? ''));
      if (screen.queryByRole('status', { name: t.lines.loading }) !== null) {
        skeleton = true;
        expect(screen.queryByRole('button', { name: t.submit })).toBeNull();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    await userEvent.click(open);
    await rowOf('PIN');
    observer.disconnect();

    expect(skeleton).toBe(true);
    expect(seen.filter((text) => text.includes(t.allIssued))).toEqual([]);
  });

  it('자재가 많으면 화면 근처의 줄만 그리고, 고른 자재의 줄은 멀리 있어도 그린다', async () => {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    const many = Array.from({ length: 60 }, (_, index) => ({
      ...PIN,
      itemId: 100 + index,
      itemCode: `ITEM${String(index).padStart(2, '0')}`,
    }));
    mount({ items: many, lots: [{ ...PIN_LOT, itemId: 155 }] });
    await openOrder();
    await rowOf('ITEM00');

    expect(screen.queryByRole('button', { name: t.lines.open('ITEM55 자재') })).toBeNull();
    scanLikeDevice('LOT-PIN');
    await screen.findByDisplayValue('900');
    expect(await rowOf('ITEM55')).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('위치 이름을 받기 전에 위치코드를 먼저 보이지 않는다', async () => {
    mount({ items: [PIN] });
    const open = await screen.findByRole('button', { name: t.orders.open('PK-7') });
    const seen = new Set<string>();
    const observer = new MutationObserver(() => {
      document
        .querySelectorAll('tbody .pick-table__place')
        .forEach((cell) => seen.add(cell.textContent ?? ''));
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    await userEvent.click(open);
    await within(await rowOf('PIN')).findByText('A1.1');
    observer.disconnect();

    expect([...seen].filter((name) => name !== '' && name !== 'A1.1')).toEqual([]);
  });
});

describe('재고 없는 요청 목록', () => {
  it('재고 없는 요청은 접어 두고 건수를 보이며, 펼치면 열 수 있다', async () => {
    mount({
      items: [BUSH],
      orders: [
        order({ pickingOrderId: 8, pickingOrderNo: 'PK-8' }),
        order({ stockAvailable: false, urgent: true }),
        order({ pickingOrderId: 9, pickingOrderNo: 'PK-9', stockAvailable: false }),
      ],
    });

    const heading = await screen.findByRole('heading', { name: new RegExp(t.orders.legend) });
    await waitFor(() => expect(heading).toHaveTextContent(`${t.orders.legend}1`));
    const fold = screen.getByRole('button', {
      name: new RegExp(t.orders.noStockToggle(2, false)),
    });
    expect(screen.queryByRole('button', { name: t.orders.open('PK-7') })).not.toBeInTheDocument();

    await userEvent.click(fold);
    await openOrder();
    expect(await rowOf('BUSH')).toBeInTheDocument();
  });

  it('피킹할 수 있는 요청이 하나도 없으면 알린다', async () => {
    mount({ orders: [order({ stockAvailable: false })] });

    expect(await screen.findByText(t.orders.noneWorkable)).toBeInTheDocument();
  });
});

describe('대차 한 대씩 피킹', () => {
  const DOOR: Item = {
    itemId: 41,
    itemCode: 'DOOR',
    requestedQty: 72,
    cartLoadQty: 24,
    locationIds: [21],
  };
  const DOOR_LOT: Lot = { lotId: 6, lotNo: 'LOT-DOOR', itemId: 41, places: { 21: 480 } };

  it('LOT 하나를 한 번만 스캔해 여러 대분을 피킹한다', async () => {
    const { picks } = mount({ items: [DOOR], lots: [DOOR_LOT] });
    await openOrder();
    await rowOf('DOOR');

    scanLikeDevice('LOT-DOOR');
    expect(await screen.findByDisplayValue('72')).toBeInTheDocument();
    expect(screen.getByText(t.cart.spill('24', '48', 'EA', 2))).toBeInTheDocument();
    expect(screen.getByText(t.cart.order(1, 3))).toBeInTheDocument();
    await userEvent.click(await recordButton());

    await waitFor(async () => expect(await rowOf('DOOR')).toHaveTextContent('72/72 EA'));
    expect(await screen.findByText(t.cart.filled(3, 3))).toBeInTheDocument();
    expect(picks.map(({ qty }) => qty)).toEqual([72]);
  });

  const BOXES: Item = { ...DOOR, requestedQty: 36, cartLoadQty: 18, bagQty: 11 };
  const boxLots = (): Lot[] => [
    { ...DOOR_LOT, places: { 21: 11 } },
    { lotId: 7, lotNo: 'LOT-DOOR-2', itemId: 41, places: { 21: 11 } },
  ];

  it('박스가 두 대차에 걸쳐도 한 번 스캔하고 한 번만 보낸다', async () => {
    const { picks } = mount({ items: [BOXES], lots: boxLots() });
    await openOrder();
    await rowOf('DOOR');

    scanLikeDevice('LOT-DOOR');
    expect(await screen.findByDisplayValue('11')).toBeInTheDocument();
    expect(screen.getByText(t.cart.load('0', '18', 'EA'))).toBeInTheDocument();
    expect(await rowOf('DOOR')).toHaveTextContent('11/36 EA');
    scanLikeDevice('LOT-DOOR-2');
    expect(await screen.findByText(t.cart.spill('7', '4', 'EA', 1))).toBeInTheDocument();
    expect(screen.getByDisplayValue('11')).toBeInTheDocument();
    expect(screen.queryByText(/BAG/)).not.toBeInTheDocument();
    await userEvent.click(await recordButton());

    expect(await screen.findByText(t.cart.filled(1, 2))).toBeInTheDocument();
    expect(picks).toMatchObject([
      { lotNo: 'LOT-DOOR', qty: 11 },
      { lotNo: 'LOT-DOOR-2', qty: 11 },
    ]);
  });

  const SHORT: Item = { ...DOOR, requestedQty: 36, cartLoadQty: 18, noStockQty: 26 };
  const shortLot = (): Lot => ({ ...DOOR_LOT, places: { 21: 10 } });
  const pickShort = async () => {
    await openOrder();
    await rowOf('DOOR');
    scanLikeDevice('LOT-DOOR');
    expect(await screen.findByDisplayValue('10')).toBeInTheDocument();
    await userEvent.click(await recordButton());
    return screen.findByRole('dialog', { name: t.cart.closeTitle });
  };

  it('재고를 모두 피킹했는데 대차가 덜 찼으면 마감할지 묻고, 마감하면 라벨을 인쇄하라고 알린다', async () => {
    const { closes } = mount({ items: [SHORT], lots: [shortLot()] });
    const dialog = await pickShort();

    expect(dialog).toHaveTextContent(t.cart.closeBody(1, '18', '10', 'EA'));
    const close = within(dialog).getByRole('button', { name: t.cart.close });
    await waitFor(() => expect(close).toBeEnabled());
    await userEvent.click(close);

    expect(await screen.findByText(t.cart.closed(1, '10 EA'))).toBeInTheDocument();
    expect(screen.getByText(t.cart.printLabel)).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: t.cart.closeTitle })).not.toBeInTheDocument();
    expect(closes).toMatchObject([{ workerNo: '100027' }]);
  });

  it('나중에를 누르면 마감하지 않고, 그 품목을 다시 누르면 또 묻는다', async () => {
    const { closes } = mount({ items: [SHORT], lots: [shortLot()] });
    const dialog = await pickShort();
    await userEvent.click(within(dialog).getByRole('button', { name: t.cart.closeLater }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: t.cart.closeTitle })).not.toBeInTheDocument(),
    );
    expect(closes).toHaveLength(0);
    await userEvent.click(within(await rowOf('DOOR')).getByRole('button'));
    expect(await screen.findByRole('dialog', { name: t.cart.closeTitle })).toBeInTheDocument();
  });

  it('마감이 거절되면 창을 둔 채 까닭을 보인다', async () => {
    mount({ items: [SHORT], lots: [shortLot()], closeRejected: true });
    const dialog = await pickShort();
    const close = within(dialog).getByRole('button', { name: t.cart.close });
    await waitFor(() => expect(close).toBeEnabled());
    await userEvent.click(close);

    expect(await within(dialog).findByText('이미 마감한 대차입니다')).toBeInTheDocument();
  });

  const pressClose = async (dialog: HTMLElement) => {
    const close = within(dialog).getByRole('button', { name: t.cart.close });
    await waitFor(() => expect(close).toBeEnabled());
    await userEvent.click(close);
  };

  it('마감 응답이 끊기면 같은 키와 같은 본문으로 다시 보낸다', async () => {
    const { closes } = mount({ items: [SHORT], lots: [shortLot()], closeDrops: 1 });
    const dialog = await pickShort();
    await pressClose(dialog);
    await within(dialog).findByText(t.cart.closeFailed);
    await pressClose(dialog);

    await waitFor(() => expect(closes).toHaveLength(2));
    expect(closes[0]).toEqual({
      workerNo: '100027',
      key: expect.any(String),
      body: { businessDate: expect.any(String), occurredAt: expect.any(String) },
    });
    expect(closes[1]).toEqual(closes[0]);
  });

  it('마감 응답이 끊긴 뒤 더 실은 대차는 새 키로 마감한다', async () => {
    const more: Lot = { lotId: 7, lotNo: 'LOT-DOOR-2', itemId: 41, places: { 21: 3 } };
    const { closes } = mount({ items: [SHORT], lots: [shortLot(), more], closeDrops: 1 });
    const dialog = await pickShort();
    await pressClose(dialog);
    await within(dialog).findByText(t.cart.closeFailed);
    await userEvent.click(within(dialog).getByRole('button', { name: t.cart.closeLater }));
    scanLikeDevice('LOT-DOOR-2');
    await screen.findByDisplayValue('3');
    await userEvent.click(await recordButton());
    await pressClose(await screen.findByRole('dialog', { name: t.cart.closeTitle }));

    await waitFor(() => expect(closes).toHaveLength(2));
    expect(closes[1]?.key).not.toBe(closes[0]?.key);
  });

  it('재고가 남아 있으면 덜 찬 대차를 마감할지 묻지 않는다', async () => {
    mount({ items: [BOXES], lots: boxLots() });
    await openOrder();
    await rowOf('DOOR');
    scanLikeDevice('LOT-DOOR');
    await screen.findByDisplayValue('11');
    await userEvent.click(await recordButton());

    await waitFor(async () => expect(await rowOf('DOOR')).toHaveTextContent('11/36 EA'));
    expect(await screen.findByText(t.pickDone.sent)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  const openUnitDialog = async (name: string, title: string) => {
    await userEvent.click(await screen.findByRole('button', { name }));
    return screen.findByRole('dialog', { name: title });
  };
  const typeKeys = async (dialog: HTMLElement, digits: string) => {
    const field = within(dialog).getByRole('textbox');
    await userEvent.clear(field);
    await userEvent.type(field, digits);
  };

  it('포장 단위가 없는 자재는 스캔한 자리에서 소포장을 등록하고, 나누어떨어지지 않으면 목록과 같은 단위로 피킹한다', async () => {
    const { registers, picks } = mount({
      items: [{ ...PIN }],
      lots: [{ ...PIN_LOT, places: { 21: 1200 } }],
    });
    await openOrder();
    await rowOf('PIN');

    scanLikeDevice('LOT-PIN');
    await screen.findByDisplayValue('1200');
    const dialog = await openUnitDialog(t.unit.register, t.unit.registerTitle);
    expect(within(dialog).getByRole('button', { name: t.unit.submitRegister })).toBeDisabled();
    await typeKeys(dialog, '500');
    expect(within(dialog).getByRole('status')).toHaveTextContent(
      `${t.unit.request('1,200', 'EA')} → 2 BAG + 200 EA, ${t.unit.labels('3')}`,
    );
    await userEvent.click(within(dialog).getByRole('button', { name: t.unit.submitRegister }));

    expect(await screen.findByText(t.unit.done)).toBeInTheDocument();
    expect(registers).toEqual([
      {
        body: { lotId: PIN_LOT.lotId, unitCode: 'PACKAGE', qty: 500, packageUomId: 10 },
        ifMatch: '"3"',
        workerNo: expect.any(String) as string,
      },
    ]);
    expect(await screen.findByDisplayValue('1200')).toBeInTheDocument();
    expect(screen.queryByText(t.unit.missing)).not.toBeInTheDocument();
    expect(await rowOf('PIN')).toHaveTextContent('1,200/1,200 EA');
    await userEvent.click(await recordButton());
    await waitFor(() => expect(picks).toMatchObject([{ qty: 1200 }]));
  });

  it('대차로 등록하면 단위 없이 보내고 대차에 싣는 수량을 보인다', async () => {
    const { registers } = mount({
      items: [{ ...PIN }],
      lots: [{ ...PIN_LOT, places: { 21: 1200 } }],
    });
    await openOrder();
    await rowOf('PIN');

    scanLikeDevice('LOT-PIN');
    await screen.findByDisplayValue('1200');
    const dialog = await openUnitDialog(t.unit.register, t.unit.registerTitle);
    await userEvent.click(within(dialog).getByRole('radio', { name: t.unit.cart }));
    await typeKeys(dialog, '24');
    await userEvent.click(within(dialog).getByRole('button', { name: t.unit.submitRegister }));

    expect(await screen.findByText(t.unit.done)).toBeInTheDocument();
    const cartPack = await screen.findByRole('button', { name: /24 EA/ });
    expect(cartPack).toHaveTextContent(t.unit.cartPack('24', 'EA'));
    await screen.findByDisplayValue('1200');
    expect(screen.queryByRole('button', { name: t.unit.fix })).not.toBeInTheDocument();
    await userEvent.click(cartPack);
    expect(screen.getByRole('button', { name: t.unit.fix })).toBeInTheDocument();
    expect(screen.getByDisplayValue('1200')).toBeInTheDocument();
    expect(registers[0]?.body).toEqual({ lotId: PIN_LOT.lotId, unitCode: 'CART', qty: 24 });
  });

  const pickWhole = async (lotNo: string, qty: string) => {
    scanLikeDevice(lotNo);
    await screen.findByDisplayValue(qty);
    await userEvent.click(await recordButton());
  };

  it('1 BAG이 1 EA인 자재는 피킹한 뒤에도 EA로 보인다', async () => {
    const { picks } = mount({
      items: [{ ...PIN, requestedQty: 33, bagQty: 1 }],
      lots: [{ ...PIN_LOT, places: { 21: 24 }, bag: 1 }],
    });
    await openOrder();
    expect(await rowOf('PIN')).toHaveTextContent('0/33 EA');

    await pickWhole('LOT-PIN', '24');
    await waitFor(() => expect(picks).toHaveLength(1));
    await waitFor(async () => expect(await rowOf('PIN')).toHaveTextContent('24/33 EA'));
    expect(screen.queryByText(/BAG/)).not.toBeInTheDocument();
  });

  it('LOT의 BAG 크기가 품목과 다르면 스캔하는 동안에도 피킹한 뒤에도 EA로 보인다', async () => {
    const { picks } = mount({
      items: [{ ...PIN, requestedQty: 18, bagQty: 168 }],
      lots: [{ ...PIN_LOT, places: { 21: 18 }, bag: 18 }],
    });
    await openOrder();
    expect(await rowOf('PIN')).toHaveTextContent('0/18 EA');

    scanLikeDevice('LOT-PIN');
    await screen.findByDisplayValue('18');
    expect(await rowOf('PIN')).toHaveTextContent('18/18 EA');
    expect(screen.getByText('1 BAG 18 EA')).toBeInTheDocument();
    await userEvent.click(await recordButton());

    await waitFor(() => expect(picks).toMatchObject([{ lotNo: 'LOT-PIN', qty: 18 }]));
    await waitFor(async () => expect(await rowOf('PIN')).toHaveTextContent('18/18 EA'));
  });

  it('LOT의 BAG 크기가 품목과 같으면 끝까지 BAG으로 보인다', async () => {
    const { picks } = mount({
      items: [{ ...PIN, requestedQty: 800, bagQty: 400 }],
      lots: [{ ...PIN_LOT, places: { 21: 400 }, bag: 400 }],
    });
    await openOrder();
    expect(await rowOf('PIN')).toHaveTextContent('0/2 BAG');

    await pickWhole('LOT-PIN', '1');
    await waitFor(() => expect(picks).toMatchObject([{ qty: 400 }]));
    await waitFor(async () => expect(await rowOf('PIN')).toHaveTextContent('1/2 BAG'));
  });

  it('포장 단위 고치기는 낱개 입력으로 바꿨을 때만 보인다', async () => {
    mount({ items: [{ ...PIN, bagQty: 100 }], lots: [{ ...PIN_LOT, places: { 21: 900 } }] });
    await openOrder();
    await rowOf('PIN');

    scanLikeDevice('LOT-PIN');
    await screen.findByDisplayValue('9');
    expect(screen.queryByRole('button', { name: t.unit.fix })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: t.pack.enterInBase('EA') }));

    const dialog = await openUnitDialog(t.unit.fix, t.unit.fix);
    await typeKeys(dialog, '50');
    expect(within(dialog).getByRole('status')).toHaveTextContent(
      `100 EA → 50 EA, ${t.unit.changeNote}`,
    );
  });

  it('다른 작업자가 먼저 고쳤으면 알리고, 새 버전으로 다시 보낸다', async () => {
    const { registers } = mount({
      items: [{ ...PIN }],
      lots: [{ ...PIN_LOT, places: { 21: 1200 } }],
      registerConflict: true,
    });
    await openOrder();
    await rowOf('PIN');

    scanLikeDevice('LOT-PIN');
    await screen.findByDisplayValue('1200');
    const dialog = await openUnitDialog(t.unit.register, t.unit.registerTitle);
    await typeKeys(dialog, '400');
    await userEvent.click(within(dialog).getByRole('button', { name: t.unit.submitRegister }));
    expect(await screen.findByText(t.unit.changed)).toBeInTheDocument();

    const again = await screen.findByRole('dialog', { name: t.unit.registerTitle });
    await typeKeys(again, '400');
    await userEvent.click(within(again).getByRole('button', { name: t.unit.submitRegister }));
    expect(await screen.findByText(t.unit.done)).toBeInTheDocument();
    expect(registers.map((each) => each.ifMatch)).toEqual(['"3"', '"4"']);
  });
});

describe('실재고 부족', () => {
  const s = messages.stockShortage;
  const onePlace = (overrides: Partial<Item> = {}): Item => ({
    ...PIN,
    requestedQty: 900,
    noStockQty: 0,
    ...overrides,
  });
  const openRecord = async () => {
    await openOrder();
    await rowOf('PIN');
    await userEvent.click(await screen.findByRole('button', { name: s.card('PIN') }));
    await userEvent.click(screen.getByRole('button', { name: s.name }));
    return screen.findByRole('dialog', { name: s.title });
  };
  const chooseReason = async (dialog: HTMLElement) => {
    const reason = within(dialog).getByRole('button', { name: s.reasons.NOT_FOUND });
    await waitFor(() => expect(reason).toBeEnabled());
    await userEvent.click(reason);
  };

  it('카드를 눌러 기록하면 위치와 품목, 전산 재고를 사번과 함께 보낸다', async () => {
    const { shortageCalls } = mount({
      items: [onePlace({ locationIds: [21, 22] })],
      lots: [{ ...PIN_LOT, places: { 21: 600, 22: 300 } }],
    });
    await chooseReason(await openRecord());

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: s.title })).not.toBeInTheDocument(),
    );
    expect(shortageCalls).toEqual([
      {
        path: '/inventory/stock-shortages',
        key: expect.any(String) as string,
        workerNo: '100027',
        body: {
          locationId: 21,
          itemId: 31,
          reasonCode: 'NOT_FOUND',
          expectedQty: 600,
          pickingOrderId: 7,
        },
      },
    ]);
    await userEvent.click(screen.getByRole('button', { name: s.card('PIN') }));
    await userEvent.click(screen.getByRole('button', { name: s.name }));
    await chooseReason(await screen.findByRole('dialog', { name: s.title }));
    await waitFor(() =>
      expect(shortageCalls[1]?.body).toMatchObject({ locationId: 22, expectedQty: 300 }),
    );
  });

  it('기록하고 나면 덜 찬 대차를 마감할 수 있다', async () => {
    const DOOR: Item = {
      itemId: 41,
      itemCode: 'DOOR',
      requestedQty: 36,
      cartLoadQty: 18,
      noStockQty: 18,
      locationIds: [22],
    };
    const { shortageCalls, closes } = mount({
      items: [DOOR],
      lots: [
        { lotId: 6, lotNo: 'LOT-DOOR', itemId: 41, places: { 21: 10 } },
        { lotId: 7, lotNo: 'LOT-DOOR-2', itemId: 41, places: { 22: 8 } },
      ],
    });
    await openOrder();
    await rowOf('DOOR');
    scanLikeDevice('LOT-DOOR');
    await screen.findByDisplayValue('10');
    await userEvent.click(await recordButton());
    await waitFor(async () => expect(await rowOf('DOOR')).toHaveTextContent('10/36'));
    await userEvent.click(await screen.findByRole('button', { name: s.card('DOOR') }));
    await userEvent.click(screen.getByRole('button', { name: s.name }));
    await chooseReason(await screen.findByRole('dialog', { name: s.title }));

    const dialog = await screen.findByRole('dialog', { name: t.cart.closeTitle });
    const close = within(dialog).getByRole('button', { name: t.cart.close });
    await waitFor(() => expect(close).toBeEnabled());
    await userEvent.click(close);
    await waitFor(() => expect(closes).toHaveLength(1));
    expect(shortageCalls).toHaveLength(1);
  });

  it('결과를 모르면 같은 키와 같은 본문으로 다시 보낸다', async () => {
    const { shortageCalls } = mount({
      items: [onePlace()],
      lots: [{ ...PIN_LOT, places: { 21: 900 } }],
      shortageReplies: [
        () => {
          throw new TypeError('Failed to fetch');
        },
        () => jsonResponse({}, { status: 503 }),
      ],
    });
    const dialog = await openRecord();
    await chooseReason(dialog);
    await within(dialog).findByText(s.unknown);
    await chooseReason(dialog);
    await waitFor(() => expect(shortageCalls).toHaveLength(2));
    await chooseReason(dialog);

    await waitFor(() => expect(shortageCalls).toHaveLength(3));
    expect(shortageCalls[1]).toEqual(shortageCalls[0]);
    expect(shortageCalls[2]).toEqual(shortageCalls[0]);
  });

  it('수량이 바뀌어 거절되면 새 수량으로 다시 보낸다', async () => {
    const lot: Lot = { ...PIN_LOT, places: { 21: 900 } };
    const { shortageCalls } = mount({
      items: [onePlace()],
      lots: [lot],
      shortageReplies: [
        () => {
          lot.places[21] = 700;
          return jsonResponse(
            {
              conflictCause: 'user',
              code: 'SHORTAGE_QTY_CHANGED',
              message: '그사이 수량이 바뀌었습니다',
              meta: { availableQty: 700 },
            },
            { status: 409 },
          );
        },
      ],
    });
    const dialog = await openRecord();
    await chooseReason(dialog);
    expect(await within(dialog).findByText('그사이 수량이 바뀌었습니다')).toBeInTheDocument();
    await chooseReason(dialog);

    await waitFor(() => expect(shortageCalls).toHaveLength(2));
    expect(shortageCalls.map((each) => each.body.expectedQty)).toEqual([900, 700]);
    expect(shortageCalls[1]?.key).not.toBe(shortageCalls[0]?.key);
  });

  it('기록 창이 떠 있는 동안 스캔은 피킹으로 이어지지 않는다', async () => {
    const { asked } = mount({ items: [onePlace()], lots: [{ ...PIN_LOT, places: { 21: 900 } }] });
    const dialog = await openRecord();
    screen.getByLabelText(new RegExp(t.scan.label)).focus();
    scanLikeDevice('LOT-PIN');
    await userEvent.click(within(dialog).getByRole('button', { name: s.cancel }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(asked).not.toContain('/trace/lots');
  });

  it('부족으로 기록한 LOT을 스캔하면 기록을 취소하고 그 위치에서 피킹한다', async () => {
    const { shortageCalls, picks } = mount({
      items: [onePlace({ noStockQty: 900, shortageQty: 900, locationIds: [] })],
      lots: [{ ...PIN_LOT, places: {}, shortages: { 21: 900 } }],
    });
    await openOrder();
    await rowOf('PIN');
    scanLikeDevice('LOT-PIN');
    const dialog = await screen.findByRole('dialog', { name: s.found.title });
    scanLikeDevice('LOT-PIN');
    expect(picks).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole('button', { name: s.found.proceed }));

    expect(await screen.findByDisplayValue('900')).toBeInTheDocument();
    await userEvent.click(await recordButton());
    await waitFor(() =>
      expect(picks).toMatchObject([{ lotNo: 'LOT-PIN', qty: 900, locationId: 21 }]),
    );
    expect(shortageCalls).toMatchObject([
      {
        path: '/inventory/stock-shortages:cancel',
        workerNo: '100027',
        body: { lotId: 4, locationId: 21 },
      },
    ]);
  });

  it('피킹할 위치와 부족 위치가 함께 있으면 고르기 전에는 피킹하지 않는다', async () => {
    const { shortageCalls, picks } = mount({
      items: [onePlace({ locationIds: [21] })],
      lots: [{ ...PIN_LOT, places: { 21: 300 }, shortages: { 22: 200 } }],
    });
    await openOrder();
    await rowOf('PIN');
    scanLikeDevice('LOT-PIN');
    const places = await screen.findByRole('dialog', { name: t.place.title });
    expect(screen.queryByDisplayValue('300')).not.toBeInTheDocument();
    await userEvent.click(within(places).getByRole('button', { name: /B2\.3/ }));
    const found = await screen.findByRole('dialog', { name: s.found.title });
    await userEvent.click(within(found).getByRole('button', { name: s.found.proceed }));

    expect(await screen.findByDisplayValue('200')).toBeInTheDocument();
    await userEvent.click(await recordButton());
    await waitFor(() => expect(picks).toMatchObject([{ qty: 200, locationId: 22 }]));
    expect(shortageCalls).toMatchObject([{ body: { lotId: 4, locationId: 22 } }]);
  });
});
