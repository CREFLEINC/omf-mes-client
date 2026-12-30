import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { messages } from '@omf-mes/i18n';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { scanLikeDevice } from '../../test/scanner-keys';
import { useWorkerSession } from '../../patterns/worker-session';
import { MaterialPickingScreen } from './screen';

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

const ALIAS: Record<number, string> = { 21: 'A1.1', 22: 'B2.3' };

interface Lot {
  lotId: number;
  lotNo: string;
  itemId: number;
  places: Record<number, number>;
}

interface Item {
  itemId: number;
  itemCode: string;
  requestedQty: number;
  cartLoadQty?: number;
  noStockQty?: number;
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
  pick?: 'ok' | 'offline' | 'conflict';
  pickDelayMs?: number;
  detailDelayMs?: number;
  registerConflict?: boolean;
}) => {
  const items = options.items ?? [];
  const lots = options.lots ?? [];
  const lines: Line[] = [];
  const picks: PickBody[] = [];
  const registers: { body: unknown; ifMatch: string | null; workerNo: string | null }[] = [];
  const cartQtys = new Map<number, number>();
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

  const detail = () => ({
    pickingOrder: order(),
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
            locationAliasName: null,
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
        if (options.pick === 'offline') throw new TypeError('Failed to fetch');
        picks.push(body);
        await new Promise((resolve) => setTimeout(resolve, options.pickDelayMs ?? 0));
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
        return jsonResponse(detail());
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
      match: at('/logistics/picking-orders/7'),
      respond: async () => {
        await new Promise((resolve) => setTimeout(resolve, options.detailDelayMs ?? 0));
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
                    statusCode: 'NORMAL',
                    lifecycleStatusCode: 'ACTIVE',
                  },
                ],
          page: PAGE,
        });
      },
    },
    {
      match: at('/inventory/balances'),
      respond: (request) => {
        const lotId = Number(new URL(request.url).searchParams.get('lotId'));
        const places = Object.entries(lots.find((each) => each.lotId === lotId)?.places ?? {});
        return jsonResponse({
          items: places.map(([locationId, qty]) => ({
            lotId,
            locationId: Number(locationId),
            locationCode: `L${locationId}`,
            onHandQty: qty,
            availableQty: qty,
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

  return { picks, issues, registers, asked };
};

const openOrder = async () => {
  await userEvent.click(await screen.findByRole('button', { name: t.orders.open('PK-7') }));
};

const rowOf = async (itemCode: string): Promise<HTMLElement> => {
  const open = await screen.findByRole('button', { name: t.lines.open(`${itemCode} 자재`) });
  return open.closest('tr')!;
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
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
  });

  it('목록을 보는 동안 맨 위 요청의 상세를 미리 받고, 위치 이름은 따로 묻지 않는다', async () => {
    const { asked } = mount({ items: [PIN], lots: [] });
    await screen.findByRole('button', { name: t.orders.open('PK-7') });
    await waitFor(() => expect(asked).toContain('/logistics/picking-orders/7'));

    await openOrder();
    expect(await within(await rowOf('PIN')).findByText('A1.1')).toBeInTheDocument();
    expect(asked.filter((path) => path.startsWith('/mdm/locations'))).toEqual([]);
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

  it('등록되지 않은 피킹은 받은 이유를 그대로 보인다', async () => {
    mount({ items: [PIN], lots: [{ ...PIN_LOT, places: { 21: 900 } }], pick: 'conflict' });
    await openOrder();
    await rowOf('PIN');

    scanLikeDevice('LOT-PIN');
    await screen.findByDisplayValue('900');
    await userEvent.click(await recordButton());

    expect(await screen.findByText('보류 중인 LOT입니다')).toBeInTheDocument();
  });

  it('전송 대기 피킹은 품목의 수량에 더해 보이고, 전송될 때까지 출고를 막는다', async () => {
    mount({ items: [PIN], lots: [{ ...PIN_LOT, places: { 21: 900 } }], pick: 'offline' });
    await openOrder();
    await rowOf('PIN');

    scanLikeDevice('LOT-PIN');
    await screen.findByDisplayValue('900');
    await userEvent.click(await recordButton());

    expect(await within(await rowOf('PIN')).findByText('900/1,200')).toBeInTheDocument();
    expect(await screen.findByText(t.lines.queued('900'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.submit })).toBeDisabled();
  });

  it('피킹하지 않은 자재와 피킹 취소 창의 수량은 목록과 같은 단위로 보인다', async () => {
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

    const submit = await screen.findByRole('button', { name: t.submit });
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);
    const dialog = await screen.findByRole('dialog', { name: t.rest.title });
    expect(within(dialog).getByText('5 BAG')).toBeInTheDocument();
    expect(within(dialog).getByText('5,500 EA')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: t.rest.keepPicking }));

    await userEvent.click(
      within(await rowOf('PIN')).getByRole('button', { name: t.unpick.open('PIN 자재') }),
    );
    expect(
      within(await screen.findByRole('dialog', { name: t.unpick.title })).getByText('9 BAG'),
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
    expect(status).toHaveTextContent(t.scan.done('PIN'));
    await userEvent.click(await recordButton());
    await waitFor(async () => expect(await rowOf('PIN')).toHaveTextContent('900/1,200'));
    expect(status).toBeInTheDocument();
    expect(status).toHaveTextContent(t.scan.done('PIN'));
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

  it('재고가 있는데 피킹하지 않은 자재가 있으면 출고 확정 때 한 번 확인한다', async () => {
    const { issues } = mount({
      items: [PIN, { itemId: 33, itemCode: 'TERMINAL', requestedQty: 5000, locationIds: [22] }],
      lots: [{ ...PIN_LOT, places: { 21: 900 } }],
    });
    await openOrder();
    await rowOf('PIN');
    scanLikeDevice('LOT-PIN');
    await screen.findByDisplayValue('900');
    await userEvent.click(await recordButton());

    const submit = await screen.findByRole('button', { name: t.submit });
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);

    const dialog = await screen.findByRole('dialog', { name: t.rest.title });
    expect(within(dialog).getByText('TERMINAL')).toBeInTheDocument();
    expect(within(dialog).queryByText('PIN')).not.toBeInTheDocument();
    within(dialog).getByRole('button', { name: t.rest.issue }).focus();
    await userEvent.keyboard('{Enter}');
    expect(issues).toEqual([]);
    await userEvent.click(within(dialog).getByRole('button', { name: t.rest.keepPicking }));
    expect(issues).toEqual([]);

    await userEvent.click(submit);
    fireEvent(
      await screen.findByRole('dialog', { name: t.rest.title }),
      new Event('cancel', { cancelable: true }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: t.rest.title })).not.toBeInTheDocument(),
    );
    expect(issues).toEqual([]);

    await userEvent.click(submit);
    await userEvent.click(
      within(await screen.findByRole('dialog', { name: t.rest.title })).getByRole('button', {
        name: t.rest.issue,
      }),
    );
    await waitFor(() => expect(issues).toHaveLength(1));
    expect(issues[0]!.lines).toEqual([
      expect.objectContaining({ pickingLineId: 500, lotId: 4, issueQty: 900 }),
    ]);
  });

  it('남은 자재가 모두 재고 없음이면 묻지 않고 출고한다', async () => {
    const { issues } = mount({
      items: [PIN, BUSH],
      lots: [{ ...PIN_LOT, places: { 21: 900 } }],
    });
    await openOrder();
    await rowOf('PIN');
    scanLikeDevice('LOT-PIN');
    await screen.findByDisplayValue('900');
    await userEvent.click(await recordButton());

    const submit = await screen.findByRole('button', { name: t.submit });
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);

    await waitFor(() => expect(issues).toHaveLength(1));
    expect(screen.queryByRole('dialog', { name: t.rest.title })).not.toBeInTheDocument();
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

describe('대차 한 대씩 묶음 출고', () => {
  const DOOR: Item = {
    itemId: 41,
    itemCode: 'DOOR',
    requestedQty: 72,
    cartLoadQty: 24,
    locationIds: [21],
  };
  const DOOR_LOT: Lot = { lotId: 6, lotNo: 'LOT-DOOR', itemId: 41, places: { 21: 480 } };
  const bundleButton = () => screen.findByRole('button', { name: t.submitBundle });

  it('한 대분만 채우고, 묶음으로 출고한 뒤 같은 요청에서 다음 대차를 이어서 피킹한다', async () => {
    const { picks, issues } = mount({ items: [DOOR], lots: [DOOR_LOT] });
    await openOrder();
    await rowOf('DOOR');

    scanLikeDevice('LOT-DOOR');
    expect(await screen.findByDisplayValue('24')).toBeInTheDocument();
    expect(screen.getByText(t.cart.load('0', '24', 'EA'))).toBeInTheDocument();
    expect(screen.getByText(t.cart.order(1, 3))).toBeInTheDocument();
    await userEvent.click(await recordButton());

    expect(await screen.findByText(t.cart.load('24', '24', 'EA'))).toBeInTheDocument();
    await waitFor(async () => expect(await bundleButton()).toBeEnabled());
    const [first, second] = screen
      .getAllByRole('button')
      .filter((each) => each.textContent === t.submit || each.textContent === t.submitBundle);
    expect(first).toHaveTextContent(t.submitBundle);
    expect(second).toHaveTextContent(t.submit);
    await userEvent.click(await bundleButton());

    expect(await screen.findByText(t.sent.bundleTitle)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(issues).toMatchObject([{ bundled: true, lines: [{ issueQty: 24 }] }]);
    expect(screen.getByText(t.cart.leftCount(2, '48 EA'))).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: t.cart.next }));
    await rowOf('DOOR');
    scanLikeDevice('LOT-DOOR');
    expect(await screen.findByDisplayValue('24')).toBeInTheDocument();
    expect(screen.getByText(t.cart.order(2, 3))).toBeInTheDocument();
    expect(picks).toHaveLength(1);
  });

  it('LOT 재고가 모자라면 다음 LOT에서 모자란 만큼만 채운다', async () => {
    const { picks } = mount({
      items: [DOOR],
      lots: [
        { ...DOOR_LOT, places: { 21: 10 } },
        { lotId: 7, lotNo: 'LOT-DOOR-2', itemId: 41, places: { 21: 480 } },
      ],
    });
    await openOrder();
    await rowOf('DOOR');

    scanLikeDevice('LOT-DOOR');
    expect(await screen.findByDisplayValue('10')).toBeInTheDocument();
    scanLikeDevice('LOT-DOOR-2');
    expect(await screen.findByDisplayValue('14')).toBeInTheDocument();
    expect(picks).toMatchObject([{ lotNo: 'LOT-DOOR', qty: 10 }]);
  });

  it('한 대분이 찬 뒤 또 스캔하면 채우지 않고 알리며, 바로 묶음으로 출고할 수 있다', async () => {
    const { picks, issues } = mount({
      items: [DOOR],
      lots: [DOOR_LOT, { lotId: 7, lotNo: 'LOT-DOOR-2', itemId: 41, places: { 21: 480 } }],
    });
    await openOrder();
    await rowOf('DOOR');

    scanLikeDevice('LOT-DOOR');
    await screen.findByDisplayValue('24');
    scanLikeDevice('LOT-DOOR-2');

    expect(await screen.findByText(t.cart.full)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.pick })).not.toBeInTheDocument();
    await waitFor(async () => expect(await bundleButton()).toBeEnabled());
    await userEvent.click(await bundleButton());
    await waitFor(() => expect(issues).toHaveLength(1));
    expect(picks).toHaveLength(1);
  });

  it('한 대분을 넘겨 피킹하면 묶음으로 출고하기 전에 알리고, 그대로 출고할 수도 있다', async () => {
    const { issues } = mount({ items: [DOOR], lots: [DOOR_LOT] });
    await openOrder();
    await rowOf('DOOR');

    scanLikeDevice('LOT-DOOR');
    const field = await screen.findByDisplayValue('24');
    fireEvent.change(field, { target: { value: '48' } });
    await userEvent.click(await recordButton());
    await screen.findByText(t.cart.load('48', '24', 'EA'));
    await waitFor(async () => expect(await bundleButton()).toBeEnabled());
    await userEvent.click(await bundleButton());

    const dialog = await screen.findByRole('dialog', { name: t.cart.overTitle });
    await userEvent.click(within(dialog).getByRole('button', { name: t.cart.overBack }));
    expect(issues).toEqual([]);

    await userEvent.click(await bundleButton());
    await userEvent.click(
      within(await screen.findByRole('dialog', { name: t.cart.overTitle })).getByRole('button', {
        name: t.cart.overIssue,
      }),
    );
    await waitFor(() => expect(issues).toMatchObject([{ bundled: true }]));
  });

  it('피킹하지 않은 다른 자재가 있으면 그 자재만 물어본다', async () => {
    mount({ items: [DOOR, { ...PIN, noStockQty: 0 }], lots: [DOOR_LOT] });
    await openOrder();
    await rowOf('DOOR');

    scanLikeDevice('LOT-DOOR');
    await screen.findByDisplayValue('24');
    await userEvent.click(await recordButton());
    await waitFor(async () => expect(await bundleButton()).toBeEnabled());
    await userEvent.click(await bundleButton());

    const dialog = await screen.findByRole('dialog', { name: t.rest.title });
    expect(within(dialog).getByText('PIN')).toBeInTheDocument();
    expect(within(dialog).queryByText('DOOR')).not.toBeInTheDocument();
  });

  it('마지막 대차를 출고하면 다음 대차 버튼을 보이지 않는다', async () => {
    mount({ items: [{ ...DOOR, requestedQty: 24 }], lots: [DOOR_LOT] });
    await openOrder();
    await rowOf('DOOR');

    scanLikeDevice('LOT-DOOR');
    await screen.findByDisplayValue('24');
    await userEvent.click(await recordButton());
    await waitFor(async () => expect(await bundleButton()).toBeEnabled());
    await userEvent.click(await bundleButton());

    expect(await screen.findByRole('button', { name: t.another })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.cart.next })).not.toBeInTheDocument();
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

  it('포장 단위가 없는 자재는 스캔한 자리에서 소포장을 등록하고 그 단위로 이어서 피킹한다', async () => {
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
    expect(
      within(dialog).getByText(t.unit.request('1,200', 'EA', '2 BAG + 200 EA')),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(t.unit.labels('3'))).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: t.unit.submitRegister }));

    expect(await screen.findByText(t.unit.done)).toBeInTheDocument();
    expect(registers).toEqual([
      {
        body: { lotId: PIN_LOT.lotId, unitCode: 'PACKAGE', qty: 500, packageUomId: 10 },
        ifMatch: '"3"',
        workerNo: expect.any(String) as string,
      },
    ]);
    expect(await screen.findByDisplayValue('2')).toBeInTheDocument();
    expect(screen.queryByText(t.unit.missing)).not.toBeInTheDocument();
    await userEvent.click(await recordButton());
    await waitFor(() => expect(picks).toMatchObject([{ qty: 1000 }]));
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
    await userEvent.click(within(dialog).getByRole('radio', { name: t.unit.kinds.CART }));
    await typeKeys(dialog, '24');
    await userEvent.click(within(dialog).getByRole('button', { name: t.unit.submitRegister }));

    const cartPack = await screen.findByRole('button', { name: /24 EA/ });
    expect(cartPack).toHaveTextContent(t.unit.cartPack('24', 'EA'));
    await screen.findByDisplayValue('1200');
    expect(screen.queryByRole('button', { name: t.unit.fix })).not.toBeInTheDocument();
    await userEvent.click(cartPack);
    expect(screen.getByRole('button', { name: t.unit.fix })).toBeInTheDocument();
    expect(screen.getByDisplayValue('1200')).toBeInTheDocument();
    expect(registers[0]?.body).toEqual({ lotId: PIN_LOT.lotId, unitCode: 'CART', qty: 24 });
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
    expect(
      within(dialog).getByText(t.unit.change(t.pack.perPackage('BAG', '100', 'EA'), '50 EA')),
    ).toBeInTheDocument();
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
