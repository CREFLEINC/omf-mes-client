import { act, screen, waitFor } from '@testing-library/react';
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
import { resultTitle } from '../../test/result-title';
import { runBackStep } from '../../patterns/back-step';
import { itemRoutes } from '../../test/master-routes';
import { useWorkerSession } from '../../patterns/worker-session';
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

const page = { page: 1, size: 20, total: 1, totalElements: 1, totalPages: 1 };

const LOT_NO = 'MLOT-2026-0001';
const OTHER_LOT_NO = 'MLOT-2026-0002';
const TO_CODE = 'R-01-02';
const UNKNOWN_CODE = 'NOPE-0001';
const FROM_CODE = 'R-01-01';
const TO_NAME = '반품 구역 02';
const FROM_NAME = '반품 구역 01';
const SCAN = '자재 LOT 또는 위치 라벨 스캔';
const MY_WAREHOUSE = 1003;
const MANAGED = [
  {
    warehouseId: 1001,
    warehouseCode: 'WH-01',
    warehouseName: '자재창고',
    warehouseTypeCode: 'RAW',
  },
  {
    warehouseId: 1003,
    warehouseCode: 'WH-03',
    warehouseName: '불량창고',
    warehouseTypeCode: 'RAW',
  },
];
const ASK = 'WH-01 창고로 변경할까요?';

interface Options {
  myWarehouse?: number | null;
  lotElsewhere?: boolean;
  placeElsewhere?: boolean;
  sameSpot?: boolean;
  upperPlace?: boolean;
  otherLotAtPlace?: boolean;
  managesBoth?: boolean;
  seen?: Request[];
}

const routes = (options: Options = {}): StubRoute[] => {
  const myWarehouse = options.myWarehouse === undefined ? MY_WAREHOUSE : options.myWarehouse;

  return [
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
          ...(myWarehouse === null
            ? {}
            : {
                warehouseId: myWarehouse,
                warehouseName: myWarehouse === 1003 ? '불량창고' : '자재창고',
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
            },
            {
              warehouseId: 1003,
              plantId: 1001,
              businessUnitId: 1001,
              warehouseCode: 'WH-03',
              warehouseName: '불량창고',
              isActive: true,
            },
          ],
          page,
        }),
    },
    {
      match: (req) => new URL(req.url).pathname === '/mdm/locations',
      respond: (req) => {
        const code = new URL(req.url).searchParams.get('locationCode');

        if (code !== TO_CODE) {
          return jsonResponse({ items: [], page: { ...page, total: 0 } });
        }

        return jsonResponse({
          items: [
            {
              locationId: options.sameSpot === true ? 3001 : 3005,
              warehouseId: options.placeElsewhere === true ? 1001 : 1003,
              locationCode: TO_CODE,
              locationName: TO_NAME,
              systemRoleCode: null,
              isLeaf: options.upperPlace !== true,
              isActive: true,
            },
          ],
          page,
        });
      },
    },
    {
      match: (req) => /^\/mdm\/locations\/\d+$/.test(new URL(req.url).pathname),
      respond: (req) => {
        const locationId = Number(new URL(req.url).pathname.split('/').pop());

        return jsonResponse({
          location: {
            locationId,
            warehouseId: 1003,
            locationCode: locationId === 3001 ? FROM_CODE : TO_CODE,
            locationName: locationId === 3001 ? FROM_NAME : TO_NAME,
            systemRoleCode: null,
            isLeaf: true,
            isActive: true,
          },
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
              held: false,
            },
          ],
          page,
        });
      },
    },
    {
      match: (req) => new URL(req.url).pathname === '/inventory/balances',
      respond: (req) =>
        jsonResponse({
          items: [
            {
              groupBy: 'LOCATION',
              inventoryBalanceId: 9001,
              plantId: 1001,
              businessUnitId: 1001,
              warehouseId: options.lotElsewhere === true ? 1001 : 1003,
              locationId:
                options.otherLotAtPlace === true &&
                new URL(req.url).searchParams.get('lotId') === '8002'
                  ? 3005
                  : 3001,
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
      match: (req) => new URL(req.url).pathname === '/logistics/stock-transfers',
      respond: () => jsonResponse({ items: [], page: { ...page, total: 0 } }),
    },
    {
      match: (req) => new URL(req.url).pathname === '/logistics/location-moves',
      respond: (req) => {
        options.seen?.push(req.clone());
        return jsonResponse(
          { stockTransfer: { stockTransferId: 7002 }, lines: [] },
          { status: 201 },
        );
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
};

const SignedIn = ({ children }: { children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();

  useEffect(() => {
    if (worker === null) {
      signIn({ workerNo: '100028', workerName: '김영수' });
    }
  }, [signIn, worker]);

  return worker === null ? null : children;
};

const mount = (options: Options = {}) => {
  token.value = tokenFor(55);

  return renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <StockTransferScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch: createStubFetch(routes(options)) },
  );
};

const scanInto = (label: string, code: string) => {
  const field = screen.getByLabelText(label) as HTMLInputElement;
  field.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, code);
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
};

const chooseInside = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('combobox', { name: '도착 창고' }));
  await user.click(await screen.findByRole('option', { name: 'WH-03 이 창고 안에서 이동' }));
};

beforeEach(() => {
  token.value = null;
  workWarehouse.clear();
  store.clear();
  localStorage.clear();
});

describe('이 창고 안에서 이동', () => {
  it('도착 창고 맨 위에서 이 창고 안에서 이동을 고르면 도착 위치 칸이 나오고, 뒤로 가면 처음으로 돌아온다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(SCAN);

    await user.click(await screen.findByRole('combobox', { name: '도착 창고' }));
    const options = await screen.findAllByRole('option');
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveTextContent('WH-03 이 창고 안에서 이동');
    await user.click(options[0] as HTMLElement);

    expect(screen.getByRole('region', { name: '도착 위치' })).toHaveTextContent(
      '위치 라벨을 스캔해 주세요',
    );
    expect(screen.getByRole('button', { name: '위치 이동' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /받을 자재/ })).toBeNull();

    act(() => {
      runBackStep();
    });
    expect(await screen.findByRole('button', { name: '보내기' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /받을 자재/ })).toBeTruthy();
  });

  it('도착 창고를 고른 뒤 위치 라벨을 스캔하면 보낼 창고를 바꾸지 않고 방법을 알린다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(SCAN);
    await user.click(await screen.findByRole('combobox', { name: '도착 창고' }));
    await user.click(await screen.findByRole('option', { name: 'WH-01 자재창고' }));

    scanInto(SCAN, TO_CODE);

    expect(await screen.findByText('도착 창고가 이미 선택되어 있습니다')).toBeTruthy();
    expect(screen.queryByRole('region', { name: '도착 위치' })).toBeNull();
  });

  it('자재 LOT 과 도착 위치를 스캔해 한 번에 옮긴다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    expect(await screen.findByText('보낼 목록에 추가했습니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: '보내기 (1건)' })).toBeDisabled();

    scanInto(SCAN, TO_CODE);

    expect(await screen.findByText(`${TO_NAME} 위치가 도착 위치로 선택되었습니다`)).toBeTruthy();
    expect(screen.getByRole('region', { name: '도착 위치' })).toHaveTextContent(TO_NAME);
    await user.click(screen.getByRole('button', { name: '위치 이동 (1건)' }));

    expect(await screen.findByText(resultTitle('ABC-123 120 EA 이동 완료'))).toBeTruthy();
    expect(seen).toHaveLength(1);

    const sent = seen[0] as Request;

    expect(new URL(sent.url).pathname).toBe('/logistics/location-moves');
    expect(sent.headers.get('X-Worker-No')).toBe('100028');
    const body = (await sent.json()) as { warehouseId: number; lines: unknown[] };

    expect(body.warehouseId).toBe(MY_WAREHOUSE);
    expect(body.lines).toEqual([
      { lotId: 8001, fromLocationId: 3001, toLocationId: 3005, qty: 120 },
    ]);
  });

  it('도착 위치를 먼저 스캔해도 된다', async () => {
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, TO_CODE);
    await screen.findByText(`${TO_NAME} 위치가 도착 위치로 선택되었습니다`);
    scanInto(SCAN, LOT_NO);

    expect(await screen.findByRole('button', { name: '위치 이동 (1건)' })).toBeEnabled();
  });

  it('이동 목록에 현재 위치 칸을 두어 어디서 빼는지 보인다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(SCAN);
    await chooseInside(user);

    scanInto(SCAN, LOT_NO);

    const tally = await screen.findByRole('region', { name: '이동 목록' });
    await waitFor(() => {
      expect(tally).toHaveTextContent(FROM_NAME);
    });
    expect(screen.getByRole('columnheader', { name: '현재 위치' })).toBeTruthy();
    expect(screen.getByLabelText(/이동 수량/)).toHaveValue('120');
    expect(screen.queryByText(/반출/)).toBeNull();
  });

  it('창고가 지정되지 않은 PDA 는 이 창고 안에서 이동을 두지 않고, 위치를 스캔하면 이유를 알린다', async () => {
    const user = userEvent.setup();
    mount({ myWarehouse: null });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, TO_CODE);
    expect(await screen.findByText('이 기기에는 창고가 지정되어 있지 않습니다')).toBeTruthy();
    await user.click(await screen.findByRole('combobox', { name: '도착 창고' }));
    await screen.findByRole('option', { name: 'WH-01 자재창고' });
    expect(screen.queryByRole('option', { name: /이 창고 안에서 이동/ })).toBeNull();
  });

  it('이 창고에 없는 자재는 목록에 넣지 않고 그렇다고 알린다', async () => {
    const user = userEvent.setup();
    mount({ lotElsewhere: true });
    await screen.findByLabelText(SCAN);
    await chooseInside(user);

    scanInto(SCAN, LOT_NO);

    expect(await screen.findByText('이 창고의 자재가 아닙니다')).toBeTruthy();
    expect(screen.queryByLabelText(/이동 수량/)).toBeNull();
  });

  it('다른 창고의 위치 라벨은 도착 위치로 받지 않고 도착 창고를 고르게 안내한다', async () => {
    mount({ placeElsewhere: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, TO_CODE);

    expect(await screen.findByText('이 창고의 위치가 아닙니다')).toBeTruthy();
    expect(screen.getByText('다른 창고로 보낼 때는 도착 창고를 선택해 주세요.')).toBeTruthy();
  });

  it('이 기기가 관리하는 다른 창고의 자재를 스캔하면 창고 변경을 묻고 그 자재로 이어 간다', async () => {
    const user = userEvent.setup();
    mount({ lotElsewhere: true, managesBoth: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    expect(await screen.findByText(ASK)).toBeTruthy();
    expect(screen.queryByText('이 창고의 자재가 아닙니다')).toBeNull();

    await user.click(screen.getByRole('button', { name: '변경' }));
    expect(await screen.findByText('보낼 목록에 추가했습니다')).toBeTruthy();
    expect(workWarehouse.current()).toBe(1001);
  });

  it('창고 변경을 취소하면 창고도 목록도 그대로다', async () => {
    const user = userEvent.setup();
    mount({ lotElsewhere: true, managesBoth: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByText(ASK);
    await user.click(screen.getByRole('button', { name: '취소' }));

    expect(screen.queryByText(ASK)).toBeNull();
    expect(workWarehouse.current()).toBeNull();
    expect(screen.getByRole('button', { name: '보내기' })).toBeDisabled();
  });

  it('이 기기가 관리하는 다른 창고의 위치 라벨도 창고 변경을 묻고 도착 위치로 정한다', async () => {
    const user = userEvent.setup();
    mount({ placeElsewhere: true, managesBoth: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, TO_CODE);
    expect(await screen.findByText(ASK)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '변경' }));

    expect(await screen.findByText(`${TO_NAME} 위치가 도착 위치로 선택되었습니다`)).toBeTruthy();
    expect(workWarehouse.current()).toBe(1001);
  });

  it('목록의 자재가 이미 있는 위치는 도착 위치로 받지 않고 몇 번 자재인지 알린다', async () => {
    mount({ sameSpot: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/이동 수량/);
    scanInto(SCAN, TO_CODE);

    expect(await screen.findByText('이미 이 위치에 있는 자재입니다 (No 1)')).toBeTruthy();
    expect(screen.getByRole('button', { name: '보내기 (1건)' })).toBeDisabled();
  });

  it('도착 위치를 정한 뒤, 이미 그 위치에 있는 자재를 스캔하면 목록에 넣지 않는다', async () => {
    mount({ otherLotAtPlace: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/이동 수량/);
    scanInto(SCAN, TO_CODE);
    await screen.findByText(`${TO_NAME} 위치가 도착 위치로 선택되었습니다`);

    scanInto(SCAN, OTHER_LOT_NO);

    expect(await screen.findByText('이미 도착 위치에 있는 자재입니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: '위치 이동 (1건)' })).toBeEnabled();
  });

  it('자재를 둘 수 없는 위치 라벨은 도착 위치로 받지 않는다', async () => {
    mount({ upperPlace: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, TO_CODE);

    expect(await screen.findByText('자재를 보관할 수 없는 위치입니다')).toBeTruthy();
    expect(screen.queryByRole('region', { name: '도착 위치' })).toBeNull();
  });

  it('자재 LOT 도 위치도 아닌 라벨은 등록되지 않은 라벨이라고 말한다', async () => {
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, UNKNOWN_CODE);

    expect(await screen.findByText('등록되지 않은 라벨입니다')).toBeTruthy();
  });

  it('스캔해 둔 자재가 있으면 뒤로가기가 바로 비우지 않고 먼저 묻는다', async () => {
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/이동 수량/);

    await waitFor(() => {
      if (screen.queryByRole('dialog') === null) {
        runBackStep();
      }

      expect(screen.getByRole('dialog')).toBeTruthy();
    });
    expect(screen.getByLabelText(/이동 수량/)).toBeTruthy();
  });
});
