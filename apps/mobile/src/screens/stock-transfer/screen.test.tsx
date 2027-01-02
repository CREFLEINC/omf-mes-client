import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { runBackStep } from '../../patterns/back-step';
import { itemRoutes } from '../../test/master-routes';
import { useWorkerSession } from '../../patterns/worker-session';
import { WorkWarehouseWatch } from '../../patterns/warehouse-choice';
import { workWarehouse } from '../../patterns/work-warehouse';
import { StockTransferScreen } from './screen';

const token = vi.hoisted(() => ({ value: null as string | null }));
vi.mock('../../patterns/device-token', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../patterns/device-token')>();

  return { ...original, currentDeviceToken: () => token.value ?? original.currentDeviceToken() };
});

const tokenFor = (terminalId: number): string =>
  `x.${btoa(JSON.stringify({ sub: String(terminalId) })).replaceAll('=', '')}.y`;

const store = vi.hoisted(() => new Map<string, string>());
const held = vi.hoisted(() => ({ failWrite: null as string | null }));

vi.mock('../../patterns/local-store', () => ({
  readLocal: (key: string) => Promise.resolve(store.get(key) ?? null),
  writeLocal: (key: string, value: string) => {
    if (held.failWrite === key) {
      return Promise.reject(new Error('보관소가 가득 찼습니다'));
    }

    store.set(key, value);
    return Promise.resolve();
  },
  removeLocal: (key: string) => {
    store.delete(key);
    return Promise.resolve();
  },
}));

const page = { page: 1, size: 20, total: 1, totalElements: 1, totalPages: 1 };

const LOT_NO = 'MLOT-2026-0001';
const OTHER_LOT_NO = 'MLOT-2026-0002';
const TO_CODE = 'R-01-02';
const UNKNOWN_CODE = 'NOPE-0001';
const SCAN = '자재 LOT 또는 위치 라벨 스캔';
const wholeIdOf = (warehouseId: number) => 3900 + (warehouseId % 100);

const MANAGED = [
  { warehouseId: 1001, warehouseCode: 'WH-01', warehouseName: '자재창고' },
  { warehouseId: 1003, warehouseCode: 'WH-03', warehouseName: '불량창고' },
];
const ASK = 'WH-01 창고로 변경할까요?';

interface Options {
  managesBoth?: boolean;
  lotHeld?: boolean;
  noStock?: boolean;
  lifecycle?: 'WAITING' | 'VOIDED';
  sameWarehouse?: boolean;
  myWarehouse?: number | null;
  undividedTo?: boolean;
  toWhole?: 'none' | 'inactive';
  toStaging?: 'none';
  unfinished?: boolean;
  returnedTwoLots?: boolean;
  myWarehouseType?: string;
  interPlant?: boolean;
  lostArrival?: boolean;
  seen?: Request[];
  asked?: string[];
  lotBlocked?: { code: string; message: string; conflictCause?: string };
}

const routes = (options: Options = {}): StubRoute[] => [
  {
    match: (req) => new URL(req.url).pathname === '/mdm/terminals/55',
    respond: () =>
      jsonResponse({
        terminalId: 55,
        terminalCode: 'SYN-MOB',
        plantId: 1001,
        terminalTypeCode: 'MOBILE',
        statusCode: 'RUNNING',
        isActive: true,
        versionNo: 1,
        ...(options.managesBoth === true ? { warehouses: MANAGED } : {}),
        ...(options.myWarehouse === undefined || options.myWarehouse === null
          ? {}
          : {
              warehouseId: options.myWarehouse,
              warehouseName: options.myWarehouse === 1003 ? '불량창고' : '자재창고',
            }),
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/warehouses',
    respond: () =>
      jsonResponse({
        items: [
          {
            warehouseId: 1001,
            plantId: 1001,
            businessUnitId: 1001,
            warehouseCode: 'WH-01',
            warehouseName: '자재창고',
            isActive: true,
            ...(options.returnedTwoLots === true ? { warehouseTypeCode: 'PRODUCTION' } : {}),
          },
          {
            warehouseId: 1003,
            plantId: 1001,
            businessUnitId: 1001,
            warehouseCode: 'WH-03',
            warehouseName: '불량창고',
            isActive: true,
            isDefect: true,
            ...(options.returnedTwoLots === true ? { warehouseTypeCode: 'MATERIAL' } : {}),
            ...(options.myWarehouseType === undefined
              ? {}
              : { warehouseTypeCode: options.myWarehouseType }),
          },
          {
            warehouseId: 1009,
            plantId: 1001,
            businessUnitId: 1001,
            warehouseCode: 'OH-09',
            warehouseName: '외주처',
            isExternal: true,
            isActive: true,
          },
        ],
        page,
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/locations',
    respond: (req) => {
      const url = new URL(req.url);
      const asked = url.searchParams.get('warehouseId');
      const code = url.searchParams.get('locationCode');
      const warehouseId = asked === null ? 1003 : Number(asked);

      if (url.searchParams.get('locationLevelCode') === 'ZONE') {
        const zone = (
          locationId: number,
          locationCode: string,
          locationName: string,
          role: string | null,
        ) => ({
          locationId,
          warehouseId,
          locationCode,
          locationName,
          systemRoleCode: role,
          locationLevelCode: 'ZONE',
          isLeaf: true,
          isActive: true,
        });

        const staging = zone(
          wholeIdOf(warehouseId) - 50,
          `W${String(warehouseId)}-SYS-STAGING`,
          '적치 대기',
          'PUTAWAY_STAGING',
        );
        const whole = zone(
          wholeIdOf(warehouseId),
          `W${String(warehouseId)}-SYS-WHOLE`,
          '창고 전체',
          'WAREHOUSE_WHOLE',
        );

        return jsonResponse({
          items: [
            ...(options.toStaging === 'none' ? [] : [staging]),
            ...(options.toWhole === 'none'
              ? []
              : [options.toWhole === 'inactive' ? { ...whole, isActive: false } : whole]),
            ...(options.undividedTo === true ? [] : [zone(3004, 'R-01', '반품 구역', null)]),
          ],
          page,
        });
      }

      if (code !== null && code !== TO_CODE) {
        return jsonResponse({ items: [], page: { ...page, total: 0 } });
      }

      return jsonResponse({
        items: [
          {
            locationId: 3005,
            warehouseId,
            locationCode: TO_CODE,
            locationName: '반품 구역 02',
            systemRoleCode: null,
            isLeaf: true,
            isActive: true,
          },
        ],
        page,
      });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/trace/lots',
    respond: (req) => {
      const lotNo = new URL(req.url).searchParams.get('lotNo') ?? LOT_NO;

      if (lotNo === TO_CODE || lotNo === UNKNOWN_CODE) {
        return jsonResponse({ items: [], page: { ...page, total: 0 } });
      }

      return jsonResponse({
        items: [
          {
            lotId: lotNo === OTHER_LOT_NO ? 8002 : 8001,
            lotNo,
            itemId: 2002,
            lotTypeCode: 'MATERIAL',
            plantId: 1001,
            initialQty: 120,
            uomId: 1001,
            statusCode: 'ACTIVE',
            held: options.lotHeld === true,
            ...(options.lifecycle === undefined ? {} : { lifecycleStatusCode: options.lifecycle }),
          },
        ],
        page,
      });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/inventory/balances',
    respond: () =>
      jsonResponse({
        items:
          options.noStock === true
            ? []
            : [
                {
                  groupBy: 'LOCATION',
                  inventoryBalanceId: 9001,
                  plantId: 1001,
                  businessUnitId: 1001,
                  warehouseId: options.sameWarehouse === true ? 1003 : 1001,
                  locationId: 3001,
                  itemId: 2002,
                  lotId: 8001,
                  onHandQty: 120,
                  reservedQty: 0,
                  pickedQty: 0,
                  blockedQty: 0,
                  uomId: 1001,
                  qualityStatusCode: 'NORMAL',
                  inventoryStatusCode: 'AVAILABLE',
                },
              ],
        page,
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/logistics/location-moves',
    respond: (req) => {
      options.seen?.push(req.clone());
      return jsonResponse({ stockTransfer: { stockTransferId: 7002 }, lines: [] }, { status: 201 });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/logistics/stock-transfers',
    respond: (req) => {
      if (req.method === 'GET') {
        options.asked?.push(req.url);
      }

      if (req.method === 'POST') {
        options.seen?.push(req.clone());
        if (options.lotBlocked !== undefined) {
          return jsonResponse(options.lotBlocked, { status: 409 });
        }
        return jsonResponse({ stockTransferId: 7001 }, { status: 201 });
      }

      return jsonResponse({
        items:
          options.unfinished === true
            ? [
                {
                  stockTransferId: 7001,
                  stockTransferNo: 'ST-2026-000001',
                  transferTypeCode: 'NORMAL',
                  fromBusinessUnitId: 1001,
                  toBusinessUnitId: 1001,
                  fromWarehouseId: 1001,
                  toWarehouseId: 1003,
                  requestedAt: '2026-09-07T09:00:00+09:00',
                  statusCode: 'IN_TRANSIT',
                  interPlant: options.interPlant === true,
                },
              ]
            : [],
        page,
      });
    },
  },
  {
    match: (req) => /\/logistics\/stock-transfers\/\d+\/lines$/.test(new URL(req.url).pathname),
    respond: () =>
      jsonResponse({
        items: [
          {
            stockTransferLineId: 7101,
            stockTransferId: 7001,
            lineNo: 1,
            itemId: 2002,
            lotId: 8001,
            requestedQty: 80,
            shippedQty: 80,
            receivedQty: 0,
            uomId: 1001,
            fromLocationId: 3001,
            toLocationId: 3005,
          },
          ...(options.returnedTwoLots === true
            ? [
                {
                  stockTransferLineId: 7102,
                  stockTransferId: 7001,
                  lineNo: 2,
                  itemId: 2002,
                  lotId: 8002,
                  requestedQty: 40,
                  shippedQty: 40,
                  receivedQty: 0,
                  uomId: 1001,
                  fromLocationId: 3001,
                  toLocationId: 3005,
                },
              ]
            : []),
        ],
        page,
      }),
  },
  {
    match: (req) => /\/logistics\/stock-transfers\/\d+:arrive$/.test(new URL(req.url).pathname),
    respond: (req) => {
      options.seen?.push(req.clone());
      if (options.lostArrival === true) throw new TypeError('Failed to fetch');
      return jsonResponse({
        stockTransferId: 7001,
        ...(options.interPlant === true
          ? {
              inspectionRequests: [
                {
                  inspectionRequestId: 9101,
                  inspectionRequestNo: 'IR-2026-000101',
                  itemId: 2002,
                  lotCount: 1,
                },
              ],
            }
          : {}),
      });
    },
  },
  {
    match: (req) => /^\/trace\/lots\/\d+$/.test(new URL(req.url).pathname),
    respond: (req) => {
      const lotId = Number(new URL(req.url).pathname.split('/').pop());

      return jsonResponse({ lot: { lotId, lotNo: LOT_NO, itemId: 2002, uomId: 1001 } });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/uoms',
    respond: () => jsonResponse({ items: [{ uomId: 1001, uomCode: 'EA' }], page }),
  },
  ...itemRoutes([
    { itemId: 2002, itemCode: 'ABC-123', itemName: '하우징', fifoPolicyCode: 'FIFO' },
  ]),
];

const SignedIn = ({ children }: { children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();

  useEffect(() => {
    if (worker === null) {
      signIn({ workerNo: '100028', workerName: '김영수' });
    }
  }, [signIn, worker]);

  return worker === null ? null : children;
};

const slowly =
  (respond: ReturnType<typeof createStubFetch>): ReturnType<typeof createStubFetch> =>
  async (...request) => {
    await new Promise((resolve) => setTimeout(resolve, 40));
    return respond(...request);
  };

const mount = (options: Options = {}, isSlow = false) => {
  token.value = options.myWarehouse === undefined ? null : tokenFor(55);

  return renderWithProviders(
    <MemoryRouter>
      <WorkWarehouseWatch />
      <SignedIn>
        <StockTransferScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch: isSlow ? slowly(createStubFetch(routes(options))) : createStubFetch(routes(options)) },
  );
};

const scanInto = (label: string, code: string) => {
  const field = screen.getByLabelText(label) as HTMLInputElement;
  field.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, code);
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
};

const scanFast = (label: string, codes: readonly string[]) => {
  for (const code of codes) {
    scanInto(label, code);
    screen
      .getByLabelText(label)
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  }
};

const pickDestination = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('combobox', { name: '도착 창고' }));
  await user.click(await screen.findByRole('option', { name: 'WH-03 불량창고' }));
};

const openArrivals = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: /받을 자재/ }));
};

const openArrival = async (user: ReturnType<typeof userEvent.setup>) => {
  await openArrivals(user);
  await user.click(await screen.findByRole('button', { name: 'ST-2026-000001 받기' }));
};

const backUntilAsked = async (title: string) => {
  await waitFor(() => {
    if (screen.queryByRole('dialog', { name: title }) === null) {
      runBackStep();
    }

    expect(screen.getByRole('dialog', { name: title })).toBeTruthy();
  });
};

const ARRIVE_LOT = '받을 자재 LOT 라벨 스캔';
const findArriveLotField = async (): Promise<string> => {
  await screen.findByLabelText(ARRIVE_LOT);
  return ARRIVE_LOT;
};

beforeEach(() => {
  token.value = null;
  workWarehouse.clear();
  held.failWrite = null;
  store.clear();
  localStorage.clear();
});

describe('재고 이동 화면', () => {
  it('도착은 창고만 고른다 — 코드 · 이름으로 보이고 외부 창고는 빠진다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(SCAN);

    await user.click(await screen.findByRole('combobox', { name: '도착 창고' }));

    expect(await screen.findByRole('option', { name: 'WH-01 자재창고' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'WH-03 불량창고' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /외주처/ })).toBeNull();
    expect(screen.getAllByRole('option')).toHaveLength(2);
    expect(screen.queryByLabelText(/위치 스캔/)).toBeNull();
  });

  it('자재를 담으면 그 자재가 있는 창고는 도착 창고 선택지에서 빠진다', async () => {
    const user = userEvent.setup();
    mount({ myWarehouse: 1001 });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/이동 수량/);
    await user.click(screen.getByRole('combobox', { name: '도착 창고' }));

    expect(await screen.findByRole('option', { name: 'WH-03 불량창고' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'WH-01 자재창고' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^위치 이동/ })).toBeNull();
  });

  it('받을 자재는 건수만 보이고, 누르면 단말 창고로 오는 것을 어디서 언제 보냈는지와 함께 보인다', async () => {
    const user = userEvent.setup();
    const asked: string[] = [];
    mount({ asked, unfinished: true, myWarehouse: 1003 });

    expect(await screen.findByRole('button', { name: /받을 자재\s*1건/ })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: '도착 창고' })).toBeTruthy();
    await openArrivals(user);

    const arrivals = await screen.findByRole('region', { name: '받을 자재' });
    expect(await within(arrivals).findByText('ABC-123')).toBeTruthy();
    expect(within(arrivals).getByText(/WH-01 창고에서 보냄/)).toBeTruthy();
    const list = asked
      .map((url) => new URL(url))
      .find((url) => url.searchParams.has('inTransitOnly'));
    expect(list?.searchParams.get('toWarehouseId')).toBe('1003');
  });

  it('생산 창고 기기에서도 받을 자재를 보이고 받을 수 있다', async () => {
    mount({ unfinished: true, myWarehouse: 1003, myWarehouseType: 'PRODUCTION' });

    expect(await screen.findByLabelText(SCAN)).toBeTruthy();
    expect(screen.getByRole('button', { name: /보낸 자재/ })).toBeTruthy();
    (await screen.findByRole('button', { name: /받을 자재/ })).click();
    const arrivals = await screen.findByRole('region', { name: '받을 자재' });
    (await within(arrivals).findByRole('button', { name: /받기/ })).click();
    expect(await screen.findByLabelText(/받을 자재 LOT 라벨 스캔/)).toBeTruthy();
  });

  it('스캔 칸은 하나이고 탭을 두지 않는다', async () => {
    mount();
    await screen.findByLabelText(SCAN);

    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByLabelText('반출 LOT 스캔')).toBeNull();
    expect(screen.getByRole('combobox', { name: '도착 창고' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '보내기' })).toBeDisabled();
  });

  it('자재 LOT 이 아닌 라벨은 등록되지 않은 라벨이라고 말하고 ✕ 로 닫는다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, UNKNOWN_CODE);

    expect(await screen.findByText('등록되지 않은 라벨입니다')).toBeTruthy();
    expect(screen.getByText(`스캔한 라벨: ${UNKNOWN_CODE}`)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '알림 닫기' }));
    expect(screen.queryByText('등록되지 않은 라벨입니다')).toBeNull();
  });

  it('자재 LOT 을 스캔하면 「담음」 카드로 알린다', async () => {
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);

    expect(await screen.findByText('보낼 목록에 추가했습니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: '보내기 1건' })).toBeDisabled();
  });

  it('앞 LOT 을 조회하는 동안 찍은 LOT 도 순서대로 모두 담는다', async () => {
    mount({}, true);
    await screen.findByLabelText(SCAN);

    scanFast(SCAN, [LOT_NO, OTHER_LOT_NO]);

    expect(await screen.findByRole('button', { name: '보내기 2건' })).toBeTruthy();
  });

  it('없는 라벨 뒤에 이어 찍은 LOT 도 담는다', async () => {
    mount({}, true);
    await screen.findByLabelText(SCAN);

    scanFast(SCAN, [UNKNOWN_CODE, LOT_NO, OTHER_LOT_NO]);

    expect(await screen.findByRole('button', { name: '보내기 2건' })).toBeTruthy();
  });

  it('도착 화면이 열리기 전에 이어 찍은 LOT 도 받을 목록에서 확인한다', async () => {
    mount({ unfinished: true, undividedTo: true, returnedTwoLots: true }, true);
    await screen.findByLabelText(SCAN);

    scanFast(SCAN, [LOT_NO, OTHER_LOT_NO]);

    expect(await screen.findByText('확인 2 / 2', {}, { timeout: 3000 })).toBeTruthy();
  });

  it('도착 화면에서 빠르게 이어 찍은 LOT 을 모두 확인한다', async () => {
    const user = userEvent.setup();
    mount({ unfinished: true, undividedTo: true, returnedTwoLots: true }, true);
    await openArrival(user);

    scanFast(await findArriveLotField(), [LOT_NO, OTHER_LOT_NO]);

    expect(await screen.findByText('확인 2 / 2')).toBeTruthy();
  });

  it('이 기기가 관리하는 다른 창고의 자재를 스캔하면 창고 변경을 묻고 그 자재로 이어 간다', async () => {
    const user = userEvent.setup();
    mount({ myWarehouse: 1003, managesBoth: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    expect(await screen.findByText(ASK)).toBeTruthy();
    expect(screen.queryByText('보낼 목록에 추가했습니다')).toBeNull();

    await user.click(screen.getByRole('button', { name: '변경' }));
    expect(await screen.findByText('보낼 목록에 추가했습니다')).toBeTruthy();
    expect(workWarehouse.current()).toBe(1001);
  });

  it('창고 변경을 취소하면 창고도 반출 목록도 그대로다', async () => {
    const user = userEvent.setup();
    mount({ myWarehouse: 1003, managesBoth: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByText(ASK);
    await user.click(screen.getByRole('button', { name: '취소' }));

    expect(screen.queryByText(ASK)).toBeNull();
    expect(screen.queryByText('보낼 목록에 추가했습니다')).toBeNull();
    expect(workWarehouse.current()).toBeNull();
  });

  it('이 기기에 지정하지 않은 창고의 자재는 담지 않고 이유를 알린다', async () => {
    mount({ myWarehouse: 1003 });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    expect(await screen.findByText('다른 창고의 재고입니다')).toBeTruthy();
    expect(screen.queryByLabelText(/이동 수량/)).toBeNull();
    expect(screen.queryByText(ASK)).toBeNull();
  });

  it('담으면 수량을 재고 전량으로 채우고 같은 LOT 을 또 찍으면 회색으로 몇 번 줄인지 알린다', async () => {
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);

    expect(await screen.findByText('보낼 목록에 추가했습니다')).toBeTruthy();
    expect(await screen.findByLabelText(/이동 수량/)).toHaveValue('120');

    scanInto(SCAN, LOT_NO);

    expect(await screen.findByText('이미 추가된 자재입니다 (No 1)')).toBeTruthy();
    expect(screen.getAllByLabelText(/이동 수량/)).toHaveLength(1);
    expect(screen.getByRole('button', { name: /수량 120 고치기$/ }).closest('tr')).toHaveAttribute(
      'data-duplicate',
      'true',
    );
  });

  it('줄을 누르면 시트가 서고 [목록에서 삭제]로 뺀다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(SCAN);
    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/이동 수량/);

    await user.click(await screen.findByRole('button', { name: `ABC-123 ${LOT_NO} 열기` }));

    const sheet = await screen.findByRole('dialog', { name: '이동 LOT' });
    expect(within(sheet).getByText('하우징')).toBeTruthy();
    await user.click(within(sheet).getByRole('button', { name: '목록에서 삭제' }));

    await waitFor(() => {
      expect(screen.queryByLabelText(/이동 수량/)).toBeNull();
    });
  });

  it('재고보다 많이 내보내지 못한다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await user.type(await screen.findByLabelText(/ABC-123 · MLOT-2026-0001 이동 수량/), '121');

    expect(await screen.findByText(/재고 수량\(120\)을 넘을 수 없습니다/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^보내기/ })).toBeDisabled();
  });

  it('보류 중인 LOT 은 알리되 막지 않는다', async () => {
    const user = userEvent.setup();
    mount({ lotHeld: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await user.clear(await screen.findByLabelText(/이동 수량/));
    await user.type(screen.getByLabelText(/이동 수량/), '80');
    await pickDestination(user);

    expect(await screen.findByText('보류 중인 자재가 1건 있습니다')).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^보내기/ })).not.toBeDisabled();
    });
  });

  it('옮길 재고가 없으면 그 사실을 말한다', async () => {
    mount({ noStock: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);

    expect(await screen.findByText('이동할 재고가 없는 자재입니다')).toBeTruthy();
  });

  it('G2 L16 대기 자재 관리 LOT 은 「아직 입하되지 않은 LOT」로 알리고 담지 않는다', async () => {
    mount({ lifecycle: 'WAITING', noStock: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);

    expect(await screen.findByText('아직 입하되지 않은 LOT')).toBeTruthy();
    expect(screen.queryByText('이동할 재고가 없는 자재입니다')).toBeNull();
    expect(screen.queryByLabelText(/이동 수량/)).toBeNull();
  });

  it('G2 L16 폐기 자재 관리 LOT 은 「폐기된 LOT」로 알린다', async () => {
    mount({ lifecycle: 'VOIDED', noStock: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);

    expect(await screen.findByText('폐기된 LOT')).toBeTruthy();
  });

  it('도착 창고를 먼저 선택한 뒤 그 창고의 자재를 스캔하면 보낼 수 없다고 알리고 반출을 막는다', async () => {
    const user = userEvent.setup();
    mount({ sameWarehouse: true });
    await screen.findByLabelText(SCAN);

    await pickDestination(user);
    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/이동 수량/);

    expect(await screen.findByText('자재가 있는 창고로는 보낼 수 없습니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^보내기/ })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /^위치 이동/ })).toBeNull();
  });

  it('받을 자재가 없으면 없다고 말한다', async () => {
    const user = userEvent.setup();
    mount();

    await openArrivals(user);
    expect(await screen.findByText('받을 자재가 없습니다')).toBeTruthy();
  });

  it('도착 대기 이동은 아직 도착하지 않은 것만 묻는다', async () => {
    const asked: string[] = [];
    mount({ asked, unfinished: true });

    await screen.findByRole('button', { name: /받을 자재\s*1건/ });

    expect(asked.some((url) => url.includes('inTransitOnly=true'))).toBe(true);
  });

  it('이어하면 도착만 남는다', async () => {
    const user = userEvent.setup();
    mount({ unfinished: true });

    await openArrival(user);

    expect(await screen.findByRole('button', { name: '이동 완료' })).toBeTruthy();
    expect(screen.queryByLabelText(SCAN)).toBeNull();
  });

  it('받을 이동에 든 LOT 을 스캔하면 그 LOT 이 든 이동의 도착 화면이 열린다', async () => {
    mount({ unfinished: true });
    await screen.findByRole('button', { name: /받을 자재\s*1건/ });

    scanInto(SCAN, LOT_NO);

    expect(await screen.findByRole('button', { name: '이동 완료' })).toBeTruthy();
    expect(screen.getByRole('region', { name: 'ST-2026-000001' })).toBeTruthy();
    expect(screen.queryByLabelText(/이동 수량/)).toBeNull();
  });

  it('도착 창고를 고른 뒤 이 창고에 재고가 있는 LOT 을 스캔하면 받을 이동에 들어 있어도 보낼 목록에 담는다', async () => {
    const user = userEvent.setup();
    mount({ unfinished: true, myWarehouse: 1001 });
    await screen.findByRole('button', { name: /받을 자재\s*1건/ });
    await user.click(await screen.findByRole('combobox', { name: '도착 창고' }));
    await user.click(await screen.findByRole('option', { name: 'WH-03 불량창고' }));

    scanInto(SCAN, LOT_NO);

    expect(await screen.findByLabelText(/이동 수량/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '이동 완료' })).toBeNull();
  });

  it('도착 창고를 골랐어도 재고가 다른 창고에만 있으면 도착 화면을 연다', async () => {
    const user = userEvent.setup();
    mount({ unfinished: true, myWarehouse: 1003 });
    await screen.findByRole('button', { name: /받을 자재\s*1건/ });
    await user.click(await screen.findByRole('combobox', { name: '도착 창고' }));
    await user.click(await screen.findByRole('option', { name: 'WH-01 자재창고' }));

    scanInto(SCAN, LOT_NO);

    expect(await screen.findByRole('button', { name: '이동 완료' })).toBeTruthy();
    expect(screen.queryByLabelText(/이동 수량/)).toBeNull();
  });

  it('받을 이동에 없는 LOT 을 스캔하면 보낼 목록에 담고 도착 대기 이동은 감춘다', async () => {
    mount({ unfinished: true });
    await screen.findByRole('button', { name: /받을 자재\s*1건/ });

    scanInto(SCAN, OTHER_LOT_NO);

    expect(await screen.findByLabelText(/이동 수량/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /받을 자재/ })).toBeNull();
  });

  it('도착 화면은 무엇을 옮기는 중인지 — 이동 번호 · 출발 → 도착 · 도착할 LOT 표를 보인다', async () => {
    const user = userEvent.setup();
    mount({ unfinished: true });

    await openArrival(user);

    const summary = await screen.findByRole('region', { name: 'ST-2026-000001' });
    await waitFor(() => {
      expect(summary).toHaveTextContent(/WH-0\d → WH-0\d/);
    });
    const lots = await screen.findByRole('region', { name: '도착할 LOT' });
    await waitFor(() => {
      expect(lots).toHaveTextContent('ABC-123');
    });
    await waitFor(() => {
      expect(lots).toHaveTextContent('0001');
    });
    expect(lots).toHaveTextContent('80');
    expect(screen.getByRole('button', { name: '이동 완료' })).toBeDisabled();
  });

  it('보낼 곳과 도착한 곳을 다른 이름으로 부른다', async () => {
    const user = userEvent.setup();
    mount({ unfinished: true });

    expect(await screen.findByLabelText(SCAN)).toBeTruthy();
    expect(screen.queryByLabelText('도착 위치 스캔')).toBeNull();

    await openArrival(user);
    scanInto(await findArriveLotField(), LOT_NO);

    expect(await screen.findByLabelText('도착 위치 스캔')).toBeTruthy();
    expect(screen.queryByLabelText(SCAN)).toBeNull();
  });

  it('이어서 하기로 열면 받을 LOT 을 모두 찍기 전에는 이동 완료가 잠기고, 이 이동에 없는 LOT 은 알린다', async () => {
    const user = userEvent.setup();
    mount({ unfinished: true, undividedTo: true });
    await openArrival(user);

    expect(await screen.findByText('확인할 LOT 1건이 남았습니다')).toBeTruthy();
    expect(screen.getByText('확인 0 / 1')).toBeTruthy();
    expect(screen.getByRole('button', { name: '이동 완료' })).toBeDisabled();

    scanInto(await findArriveLotField(), OTHER_LOT_NO);
    expect(await screen.findByText('이 이동에 없는 LOT 입니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: '이동 완료' })).toBeDisabled();

    scanInto(await findArriveLotField(), LOT_NO);
    expect(await screen.findByText('확인 1 / 1')).toBeTruthy();
    expect(screen.queryByLabelText(ARRIVE_LOT)).toBeNull();
    expect(screen.getByRole('button', { name: '이동 완료' })).toBeEnabled();
  });

  it('수량 칸을 누르면 화면 숫자판이 선다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    const qty = await screen.findByLabelText(/이동 수량/);

    expect(qty.getAttribute('inputmode')).toBe('none');

    await user.click(qty);

    const key = await screen.findByRole('button', { name: '7' });

    expect(key.closest('.stock-transfer__line')).toBeNull();
  });

  it('숫자판에 앞뒤 항목 화살표를 두지 않고, 다른 줄의 칸을 누르면 그 줄로 옮긴다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    const first = await screen.findByLabelText(new RegExp(`${LOT_NO} 이동 수량`));
    scanInto(SCAN, OTHER_LOT_NO);
    const second = await screen.findByLabelText(new RegExp(`${OTHER_LOT_NO} 이동 수량`));

    await user.click(first);

    expect(screen.queryByRole('button', { name: '이전 항목' })).toBeNull();
    expect(screen.queryByRole('button', { name: '다음 항목' })).toBeNull();

    await user.click(second);

    await waitFor(() => {
      expect(document.activeElement).toBe(second);
    });
  });

  it('이어하던 이동에서 뒤로가기는 미완 목록으로 되돌린다', async () => {
    const user = userEvent.setup();
    mount({ unfinished: true });

    await openArrival(user);
    await screen.findByRole('button', { name: '이동 완료' });

    expect(runBackStep()).toBe(true);

    expect(await screen.findByRole('button', { name: 'ST-2026-000001 받기' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '이동 완료' })).toBeNull();
  });

  it('스캔해 둔 자재가 있으면 뒤로가기가 바로 비우지 않고 먼저 묻는다', async () => {
    const user = userEvent.setup();
    const discard = messages.taskFlow.discard;
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/이동 수량/);

    await backUntilAsked(discard.title);
    expect(screen.getByLabelText(/이동 수량/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: discard.cancel }));
    expect(screen.getByLabelText(/이동 수량/)).toBeTruthy();

    await backUntilAsked(discard.title);
    await user.click(screen.getByRole('button', { name: discard.proceed }));

    await waitFor(() => {
      expect(screen.queryByLabelText(/이동 수량/)).toBeNull();
    });
  });

  it('반출은 도착 창고의 「창고 전체」를 라인마다 싣는다 — 위치는 받는 쪽이 정한다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await user.clear(await screen.findByLabelText(/이동 수량/));
    await user.type(screen.getByLabelText(/이동 수량/), '80');
    await pickDestination(user);
    await user.click(screen.getByRole('button', { name: /^보내기/ }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    const body = (await seen[0]?.json()) as {
      transferTypeCode: string;
      fromWarehouseId: number;
      toWarehouseId: number;
      lines: { toLocationId: number; requestedQty: number }[];
    };

    expect(body.transferTypeCode).toBe('NORMAL');
    expect(body.fromWarehouseId).toBe(1001);
    expect(body.toWarehouseId).toBe(1003);
    expect(body.lines[0]?.toLocationId).toBe(wholeIdOf(1003));
    expect(body.lines[0]?.requestedQty).toBe(80);
  });

  it.each([['none'], ['inactive']] as const)(
    '도착 창고에 쓸 수 있는 「창고 전체」가 없으면(%s) 적치 대기 위치로 반출한다',
    async (toWhole) => {
      const user = userEvent.setup();
      const seen: Request[] = [];
      mount({ seen, toWhole });
      await screen.findByLabelText(SCAN);

      scanInto(SCAN, LOT_NO);
      await screen.findByLabelText(/이동 수량/);
      await pickDestination(user);
      await user.click(screen.getByRole('button', { name: /^보내기/ }));

      await waitFor(() => {
        expect(seen).toHaveLength(1);
      });
      const body = (await seen[0]?.json()) as { lines: { toLocationId: number }[] };
      expect(body.lines[0]?.toLocationId).toBe(wholeIdOf(1003) - 50);
    },
  );

  it('도착 창고에 받을 위치가 하나도 없으면 이유를 알리고 반출을 막는다', async () => {
    const user = userEvent.setup();
    mount({ toWhole: 'none', toStaging: 'none' });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/이동 수량/);
    await pickDestination(user);

    expect(await screen.findByText('이 창고에는 받을 위치가 없습니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^보내기/ })).toHaveProperty('disabled', true);
  });

  it('위치를 나눈 창고에 도착하면 놓은 자리를 스캔해 그 위치로 받는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ unfinished: true, seen });
    await openArrival(user);
    const lotInput = screen.getByLabelText(await findArriveLotField());
    scanInto(ARRIVE_LOT, LOT_NO);

    expect(await screen.findByLabelText('도착 위치 스캔')).toBe(lotInput);
    expect(document.activeElement).toBe(lotInput);
    expect(screen.getByText('도착 위치 QR을 스캔해 주세요')).toBeTruthy();
    scanInto('도착 위치 스캔', TO_CODE);
    expect(await screen.findByText('도착 위치 반품 구역 02')).toBeTruthy();
    expect(screen.queryByText('도착 위치 QR을 스캔해 주세요')).toBeNull();
    await user.click(screen.getByRole('button', { name: '이동 완료' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    const body = (await seen[0]?.json()) as { lines: { toLocationId: number }[] };
    expect(body.lines[0]?.toLocationId).toBe(3005);
  });

  it('연결이 끊긴 채 받은 이동은 전송 대기로 알리고 도착 대기 목록에서 뺀다', async () => {
    const user = userEvent.setup();
    mount({ unfinished: true, undividedTo: true, lostArrival: true });
    await openArrival(user);
    scanInto(await findArriveLotField(), LOT_NO);
    await screen.findByText('확인 1 / 1');
    await user.click(screen.getByRole('button', { name: '이동 완료' }));

    expect(await screen.findByText(/전송 대기$/, { selector: '.work-result span' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /받을 자재\s*0건/ })).toBeTruthy();
  });

  it('위치를 나누지 않은 창고에 도착하면 스캔 없이 「창고 전체」로 받는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ unfinished: true, undividedTo: true, seen });
    await openArrival(user);
    scanInto(await findArriveLotField(), LOT_NO);
    await screen.findByText('확인 1 / 1');

    expect(await screen.findByText('도착 위치 창고 전체')).toBeTruthy();
    expect(screen.queryByLabelText('도착 위치 스캔')).toBeNull();
    await user.click(screen.getByRole('button', { name: '이동 완료' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    const body = (await seen[0]?.json()) as { lines: { toLocationId: number }[] };
    expect(body.lines[0]?.toLocationId).toBe(wholeIdOf(1003));
  });

  it('생산 창고에서 돌아온 이동은 온 LOT 만 스캔하고, 확인 창을 거쳐 받은 수량만 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ unfinished: true, undividedTo: true, returnedTwoLots: true, seen });
    await openArrival(user);

    expect(await screen.findByRole('button', { name: '이동 완료' })).toBeDisabled();

    scanInto(await findArriveLotField(), LOT_NO);
    await screen.findByText('확인 1 / 2');
    await user.click(screen.getByLabelText(/받은 수량 입력/));
    await user.click(await screen.findByRole('button', { name: '6' }));
    await user.click(screen.getByRole('button', { name: '0' }));
    await user.click(screen.getByRole('button', { name: '이동 완료' }));

    expect(await screen.findByText('받지 못한 자재가 있습니다')).toBeTruthy();
    expect(screen.getByText('미도착')).toBeTruthy();
    expect(seen).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: '이대로 이동 완료' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    const body = (await seen[0]?.json()) as {
      lines: { stockTransferLineId: number; receivedQty: number }[];
    };
    expect(body.lines.map((line) => [line.stockTransferLineId, line.receivedQty])).toEqual([
      [7101, 60],
    ]);
  });

  it('공장간 이동은 온 LOT 만 이동 수량 그대로 받고, 생긴 수입검사 의뢰 수를 알린다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ unfinished: true, undividedTo: true, returnedTwoLots: true, interPlant: true, seen });
    await openArrival(user);

    scanInto(await findArriveLotField(), LOT_NO);
    await screen.findByText('확인 1 / 2');
    expect(screen.queryByLabelText(/받은 수량 입력/)).toBeNull();
    await user.click(screen.getByRole('button', { name: '이동 완료' }));
    await user.click(await screen.findByRole('button', { name: '이대로 이동 완료' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    const body = (await seen[0]?.json()) as {
      lines: { stockTransferLineId: number; receivedQty: number }[];
    };
    expect(body.lines.map((line) => [line.stockTransferLineId, line.receivedQty])).toEqual([
      [7101, 80],
    ]);
    expect(await screen.findByText(/수입검사 의뢰 1건이 생성되었습니다/)).toBeTruthy();
  });

  it('#345 반출이 보내지면 반출 완료 띠를 띄우고 다음 스캔에서 걷는다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/이동 수량/);
    await pickDestination(user);
    await user.click(screen.getByRole('button', { name: /^보내기/ }));

    expect(await screen.findByText(/보내기 완료$/)).toBeTruthy();

    scanInto(SCAN, LOT_NO);

    await waitFor(() => {
      expect(screen.queryByText(/보내기 완료$/)).toBeNull();
    });
  });

  it('연타해도 한 건만 담는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await user.clear(await screen.findByLabelText(/이동 수량/));
    await user.type(screen.getByLabelText(/이동 수량/), '80');
    await pickDestination(user);

    const button = screen.getByRole('button', { name: /^보내기/ });
    button.click();
    button.click();
    button.click();

    await waitFor(() => {
      expect(seen.length).toBeGreaterThan(0);
    });

    const keys = new Set(seen.map((each) => each.headers.get('Idempotency-Key')));

    expect(keys.size).toBe(1);
  });

  it('단말 보관소가 거절하면 기록되지 않았다고 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await user.clear(await screen.findByLabelText(/이동 수량/));
    await user.type(screen.getByLabelText(/이동 수량/), '80');
    await pickDestination(user);

    held.failWrite = 'outbox';
    await user.click(screen.getByRole('button', { name: /^보내기/ }));

    expect(await screen.findByText('이동을 저장하지 못했습니다')).toBeTruthy();
  });

  it.each([
    {
      conflictCause: 'user',
      code: 'LOT_OQC_NOT_PASSED',
      message: `생산 창고 OQC 불합격·보류 LOT 은 불량창고·재작업창고로만 옮길 수 있습니다. (${LOT_NO})`,
    },
    {
      conflictCause: 'user',
      code: 'LOT_DEFECTIVE',
      message: `불량 LOT 은 불량창고·재작업창고로만 옮길 수 있습니다. (${LOT_NO})`,
    },
    {
      code: 'DEFECTIVE_STOCK_STAYS',
      message: `불량으로 입고한 재고는 불량창고 · 재작업창고로만 옮길 수 있습니다. 다시 쓰려면 재고 재등록으로 처리하세요. (${LOT_NO})`,
    },
  ])(
    '$code 로 거절되면 서버 문구를 보이고 반출 목록을 남기며 다시 보내지 않는다',
    async (refusal) => {
      const user = userEvent.setup();
      const seen: Request[] = [];
      mount({ seen, lotBlocked: refusal });
      await screen.findByLabelText(SCAN);

      scanInto(SCAN, LOT_NO);
      await screen.findByLabelText(/이동 수량/);
      await pickDestination(user);
      await user.click(screen.getByRole('button', { name: /^보내기/ }));

      expect(await screen.findByText('옮길 수 없는 LOT이 있습니다')).toBeTruthy();
      expect(screen.getByText(refusal.message)).toBeTruthy();
      expect(screen.getByLabelText(/이동 수량/)).toBeTruthy();
      expect(screen.queryByText('이동을 전송하지 못했습니다')).toBeNull();
      expect(seen).toHaveLength(1);
    },
  );
});
