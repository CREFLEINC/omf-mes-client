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
import { itemRoutes } from '../../test/master-routes';
import { useWorkerSession } from '../../patterns/worker-session';
import { CHOSEN_WAREHOUSE_KEY } from './queries';
import { ProductReceiptScreen } from './screen';

const store = vi.hoisted(() => new Map<string, string>());
const tone = vi.hoisted(() => ({ played: 0 }));

vi.mock('../../patterns/error-tone', () => ({
  playErrorTone: () => {
    tone.played += 1;
  },
}));
const token = vi.hoisted(() => ({ value: null as string | null }));
vi.mock('../../patterns/device-token', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../patterns/device-token')>();

  return { ...original, currentDeviceToken: () => token.value ?? original.currentDeviceToken() };
});

const tokenFor = (terminalId: number): string =>
  `x.${btoa(JSON.stringify({ sub: String(terminalId) })).replaceAll('=', '')}.y`;

const held = vi.hoisted(() => ({ failWrite: null as string | null }));
const claims = vi.hoisted(() => ({ plantId: 1001 as number | null }));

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

vi.mock('../../patterns/plant', () => ({
  currentPlantId: () => claims.plantId,
  readPlantId: () => Promise.resolve(null),
  rememberPlant: () => Promise.resolve(),
  forgetPlant: () => Promise.resolve(),
}));

const page = { page: 1, size: 200, total: 1, totalElements: 1, totalPages: 1 };

const LOT_NO = 'FG-2026-000311';
const LOT_NO_2 = 'FG-2026-000312';
const LOC_CODE = 'FG-A-02-01';
const LOC_NAME = 'A구역 02열 01단';

interface Options {
  managesBoth?: boolean;
  unmanaged?: boolean;
  noWholeLocation?: boolean;
  pending?: boolean;
  lotFailed?: boolean;
  noPutawayTask?: boolean;
  putawayRejected?: boolean;
  receiptRejectedMessage?: string;
  seen?: Request[];
  probed?: string[];
  asked?: string[];
  designated?: number[];
  alreadyStocked?: boolean;
  stockUnreachable?: boolean;
  twoItems?: boolean;
  scanLot?: {
    completed?: boolean;
    goodQty?: number;
    receivableQty?: number;
    receivedQty?: number;
    lotTypeCode?: string;
    operationSeq?: number;
  };
  secondLot?: boolean;
  stockedLotIds?: number[];
  inProcessLotIds?: number[];
  restricted?: boolean;
  putawayRestricted?: boolean;
}

const routes = (options: Options = {}): StubRoute[] => [
  {
    match: (req) => new URL(req.url).pathname === '/mdm/terminals/55',
    respond: () =>
      jsonResponse({
        terminalId: 55,
        warehouseId: 1002,
        warehouseName: '완제품창고',
        ...(options.managesBoth === true
          ? {
              warehouses: [
                { warehouseId: 1002, warehouseCode: 'FG', warehouseName: '완제품창고' },
                { warehouseId: 1051, warehouseCode: 'WIP', warehouseName: '재공창고' },
              ],
            }
          : {}),
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/warehouses',
    respond: () =>
      jsonResponse({
        items: [
          {
            warehouseId: 1002,
            plantId: 1001,
            businessUnitId: 1001,
            warehouseCode: 'FG',
            warehouseName: '완제품창고',
            warehouseTypeCode: 'PRODUCT',
            isExternal: false,
            isDefect: false,
            isActive: true,
          },
          {
            warehouseId: 1051,
            plantId: 1001,
            businessUnitId: 1001,
            warehouseCode: 'WIP',
            warehouseName: '재공창고',
            warehouseTypeCode: 'IN_PROCESS',
            isExternal: false,
            isDefect: false,
            isActive: true,
          },
        ],
        page,
      }),
  },
  {
    match: (req) => new URL(req.url).pathname.startsWith('/inventory/handling-units'),
    respond: (req) => {
      options.asked?.push(req.url);

      return jsonResponse(
        { code: 'NOT_FOUND', message: '없는 경로입니다.', errors: [] },
        { status: 404 },
      );
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/trace/lots',
    respond: (req) => {
      options.asked?.push(req.url);
      const lotNo = new URL(req.url).searchParams.get('lotNo');
      const second =
        (options.secondLot === true || options.twoItems === true) && lotNo === LOT_NO_2;
      const found = lotNo === LOT_NO || second;

      return jsonResponse({
        items: found
          ? [
              {
                lotId: second ? 8202 : 8201,
                lotNo: second ? LOT_NO_2 : LOT_NO,
                itemId: second && options.twoItems === true ? 2102 : 2101,
                lotTypeCode: options.scanLot?.lotTypeCode ?? 'PRODUCTION',
                plantId: 1001,
                initialQty: 500,
                uomId: 1001,
                sourceTypeCode: 'PRODUCTION_RESULT',
                sourceId: 5501,
                statusCode: 'NORMAL',
              },
            ]
          : [],
        page: { ...page, total: found ? 1 : 0 },
      });
    },
  },
  {
    match: (req) => /\/trace\/lots\/\d+$/.test(new URL(req.url).pathname),
    respond: (req) => {
      options.asked?.push(req.url);
      const second = new URL(req.url).pathname.endsWith('/8202');
      if (options.lotFailed === true) {
        throw new TypeError('Failed to fetch');
      }

      const scanLot = options.scanLot ?? {};

      return jsonResponse({
        lot: {
          lotId: second ? 8202 : 8201,
          lotNo: second ? LOT_NO_2 : LOT_NO,
          itemId: second && options.twoItems === true ? 2102 : 2101,
          lotTypeCode: scanLot.lotTypeCode ?? 'PRODUCTION',
          completedAt: scanLot.completed === false ? null : '2026-11-17T09:00:00+07:00',
          ...(scanLot.operationSeq === undefined
            ? {}
            : {
                producedOperation: {
                  workOrderId: 9001,
                  operationSeq: scanLot.operationSeq,
                  processCode: 'P10',
                  processName: '가공',
                },
              }),
          progress: {
            goodQty: scanLot.goodQty ?? 480,
            achievementRate: 0.96,
            varianceQty: -20,
            completionJudgmentCode: 'UNDER',
            ...(scanLot.receivableQty === undefined
              ? {}
              : { receivableQty: scanLot.receivableQty, receivedQty: scanLot.receivedQty ?? 0 }),
          },
          plantId: 1001,
          initialQty: 500,
          uomId: 1001,
          manufacturedAt: '2026-08-06T14:20:00+09:00',
          expiryDate: '2027-02-06',
          sourceTypeCode: 'PRODUCTION_RESULT',
          sourceId: 5501,
          statusCode: options.pending === true ? 'INSPECTION_PENDING' : 'NORMAL',
        },
        externalIdentifiers: [],
      });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/locations',
    respond: () =>
      jsonResponse({
        items: [
          ...(options.unmanaged === true
            ? []
            : [
                {
                  locationId: 3101,
                  warehouseId: 1002,
                  locationCode: LOC_CODE,
                  locationName: LOC_NAME,
                  locationLevelCode: 'CELL',
                  systemRoleCode: null,
                  isLeaf: true,
                  isActive: true,
                  itemRestricted: options.restricted === true,
                },
              ]),
          ...(options.noWholeLocation === true
            ? []
            : [
                {
                  locationId: 3199,
                  warehouseId: 1002,
                  locationCode: 'SYS-WHOLE',
                  locationName: '창고 전체',
                  locationLevelCode: 'ZONE',
                  systemRoleCode: 'WAREHOUSE_WHOLE',
                  isLeaf: true,
                  isActive: true,
                },
              ]),
        ],
        page,
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/logistics/goods-receipts',
    respond: (req) => {
      options.seen?.push(req.clone());

      if (options.receiptRejectedMessage !== undefined) {
        return jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'lines[0].receiptQty',
                code: 'INVALID',
                message: options.receiptRejectedMessage,
              },
            ],
          },
          { status: 400 },
        );
      }

      return jsonResponse(
        {
          goodsReceipt: { goodsReceiptId: 9501, goodsReceiptNo: 'GR-2026-000501' },
          lines: [
            {
              goodsReceiptLineId: 9601,
              putawayTaskId: options.noPutawayTask === true ? null : 7701,
            },
          ],
        },
        { status: 201 },
      );
    },
  },
  {
    match: (req) => /\/logistics\/putaway-tasks\/\d+:complete$/.test(new URL(req.url).pathname),
    respond: async (req) => {
      options.seen?.push(req.clone());

      if (options.putawayRestricted === true) {
        return jsonResponse(
          {
            errors: [
              {
                scope: 'field',
                field: 'actualLocationId',
                code: 'LOCATION_ITEM_RESTRICTED',
                message: '이 위치는 지정 품목만 받습니다.',
              },
            ],
          },
          { status: 400 },
        );
      }

      if (options.putawayRejected === true) {
        return jsonResponse(
          { code: 'STATE_LOCKED', message: '완료할 수 없는 지시입니다.', errors: [] },
          { status: 400 },
        );
      }

      return jsonResponse({ putawayTaskId: 7701, statusCode: 'COMPLETED' });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/locations/3101/items',
    respond: () =>
      jsonResponse({
        items: (options.designated ?? [2101]).map((itemId) => ({
          itemId,
          itemCode: `FG-${String(itemId)}`,
          itemName: '제품',
        })),
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/inventory/balances',
    respond: (req) => {
      options.probed?.push(req.url);
      const lotId = Number(new URL(req.url).searchParams.get('lotId'));

      if (options.inProcessLotIds?.includes(lotId) === true) {
        return jsonResponse({
          items: [{ balanceId: 7002, lotId, warehouseId: 1051, locationId: 5101, onHandQty: 500 }],
          page,
        });
      }

      if (options.stockedLotIds !== undefined) {
        const stocked = options.stockedLotIds.includes(lotId);

        return jsonResponse({
          items: stocked ? [{ balanceId: 7001, lotId, locationId: 3101, onHandQty: 500 }] : [],
          page,
        });
      }

      if (options.stockUnreachable === true) {
        return jsonResponse(
          { code: 'SERVICE_UNAVAILABLE', message: '연결할 수 없습니다.', errors: [] },
          { status: 503 },
        );
      }

      return jsonResponse({
        items:
          options.alreadyStocked === true
            ? [{ balanceId: 7001, lotId: 8201, locationId: 3101, onHandQty: 500 }]
            : [],
        page,
      });
    },
  },
  ...itemRoutes([
    { itemId: 2101, itemCode: 'FG-1001', itemName: '완제품A', fifoPolicyCode: 'FEFO' },
    { itemId: 2102, itemCode: 'FG-1002', itemName: '완제품B', fifoPolicyCode: 'FEFO' },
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

const mount = (options: Options = {}, isSlow = false) =>
  renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <ProductReceiptScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch: isSlow ? slowly(createStubFetch(routes(options))) : createStubFetch(routes(options)) },
  );

const scanUnit = (value: string) => {
  const field = screen.getByLabelText(/LOT 라벨, 위치 라벨 스캔/) as HTMLInputElement;
  field.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value);
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
};

const scanFast = (codes: readonly string[]) => {
  for (const code of codes) {
    scanUnit(code);
    screen
      .getByLabelText(/LOT 라벨, 위치 라벨 스캔/)
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  }
};

const shownLots = () =>
  new Set(
    [...document.querySelectorAll('[data-full-lot]')].map((each) =>
      each.getAttribute('data-full-lot'),
    ),
  );

const pickWarehouse = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('combobox', { name: '입고 창고' }));
  await user.click(await screen.findByRole('option', { name: '완제품창고' }));
};

const openUnit = async (user: ReturnType<typeof userEvent.setup>) => {
  await pickWarehouse(user);
  scanUnit(LOT_NO);
  await screen.findByLabelText(/FG-1001 · FG-2026-000311 실물 수량/);
};

const placeRow = () => screen.getByRole('region', { name: '적치 위치' });

const pickLocation = async (_user?: ReturnType<typeof userEvent.setup>) => {
  scanUnit(LOC_CODE);
  await waitFor(() => {
    expect(placeRow()).toHaveTextContent(LOC_NAME);
  });
};

const readyToSubmit = async () => {
  await waitFor(() => {
    expect(screen.getByRole('button', { name: '입고 및 적치 완료' })).not.toBeDisabled();
  });
};

beforeEach(() => {
  held.failWrite = null;
  claims.plantId = 1001;
  token.value = null;
  store.clear();
  localStorage.clear();
  tone.played = 0;
});

describe('제품 입고 화면', () => {
  it('스캔 칸은 하나이고 LOT 라벨과 위치 라벨을 함께 받는다', async () => {
    const user = userEvent.setup();
    mount();
    await openUnit(user);

    expect(screen.getAllByRole('textbox', { name: /스캔/ })).toHaveLength(1);
    expect(placeRow()).toHaveTextContent('위치 라벨 스캔');

    await pickLocation();

    expect(screen.getAllByLabelText(/실물 수량/)).toHaveLength(1);
  });

  it('앞 스캔을 조회하는 동안 찍은 LOT 과 위치도 모두 처리한다', async () => {
    const user = userEvent.setup();
    mount({ scanLot: {}, secondLot: true }, true);
    await pickWarehouse(user);

    scanFast([LOT_NO, LOT_NO_2, LOC_CODE]);

    await waitFor(
      () => {
        expect(shownLots()).toEqual(new Set([LOT_NO, LOT_NO_2]));
        expect(placeRow()).toHaveTextContent(LOC_NAME);
      },
      { timeout: 4000 },
    );
    await readyToSubmit();
  });

  it('이미 입고한 LOT 은 이어서 다른 LOT 을 찍어도 오류음으로 알리고 뺀다', async () => {
    const user = userEvent.setup();
    mount({ scanLot: {}, secondLot: true, stockedLotIds: [8201] }, true);
    await pickWarehouse(user);

    scanFast([LOT_NO, LOT_NO_2]);

    await waitFor(
      () => {
        expect(shownLots()).toEqual(new Set([LOT_NO_2]));
      },
      { timeout: 4000 },
    );
    expect(tone.played).toBe(1);
  });

  it('위치를 먼저 스캔하고 LOT 을 나중에 스캔해도 입고할 수 있다', async () => {
    const user = userEvent.setup();
    mount();
    await pickWarehouse(user);
    scanUnit(LOC_CODE);
    await waitFor(() => {
      expect(placeRow()).toHaveTextContent(LOC_NAME);
    });
    expect(screen.queryByText(/찾을 수 없습니다/)).toBeNull();
    expect(screen.queryByRole('button', { name: '입고 및 적치 완료' })).toBeNull();

    scanUnit(LOT_NO);
    await screen.findByLabelText(/FG-1001 · FG-2026-000311 실물 수량/);

    await waitFor(() => {
      expect(placeRow()).toHaveTextContent(LOC_NAME);
    });
    await readyToSubmit();
  });

  it('선택한 창고를 기기에 적어 두고, 다시 들어오면 그 창고가 잡혀 있다', async () => {
    const user = userEvent.setup();
    const first = mount();
    await pickWarehouse(user);

    await waitFor(() => {
      expect(store.get(CHOSEN_WAREHOUSE_KEY)).toBe('1002');
    });
    first.unmount();

    mount();

    expect(await screen.findByLabelText(/LOT 라벨, 위치 라벨 스캔/)).toBeTruthy();
    expect(screen.getByText('완제품창고')).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: '입고 창고' })).toBeNull();
  });

  it('선택한 적이 없으면 이 기기에 지정된 창고가 잡혀 있다', async () => {
    token.value = tokenFor(55);
    mount();

    expect(await screen.findByLabelText(/LOT 라벨, 위치 라벨 스캔/)).toBeTruthy();
    expect(screen.getByText('완제품창고')).toBeTruthy();
  });

  it('창고를 여러 곳 관리하는 기기는 예전에 고른 창고가 아니라 지금 작업하는 창고로 연다', async () => {
    token.value = tokenFor(55);
    store.set(CHOSEN_WAREHOUSE_KEY, '1051');
    mount({ managesBoth: true });

    expect(await screen.findByText('완제품창고')).toBeTruthy();
    expect(screen.queryByText('재공창고')).toBeNull();
  });

  it('[바꾸기]를 누르면 창고를 다시 고르고, 미리 넣던 창고를 도로 넣지 않는다', async () => {
    const user = userEvent.setup();
    token.value = tokenFor(55);
    mount();
    await screen.findByLabelText(/LOT 라벨, 위치 라벨 스캔/);

    await user.click(screen.getByRole('button', { name: '변경' }));

    expect(await screen.findByRole('combobox', { name: '입고 창고' })).toBeTruthy();
    expect(screen.queryByLabelText(/LOT 라벨, 위치 라벨 스캔/)).toBeNull();
  });

  it('지난번 창고가 목록에 없으면 넣지 않고 고르게 둔다', async () => {
    store.set(CHOSEN_WAREHOUSE_KEY, '9999');
    mount();

    expect(await screen.findByRole('combobox', { name: '입고 창고' })).toBeTruthy();
    expect(screen.queryByLabelText(/LOT 라벨, 위치 라벨 스캔/)).toBeNull();
  });

  it('수량이 0 이면 완료할 수 없다', async () => {
    const user = userEvent.setup();
    mount();
    await openUnit(user);

    const field = await screen.findByLabelText(/FG-1001 · FG-2026-000311 실물 수량/);
    await user.clear(field);
    await user.type(field, '0');
    await pickLocation(user);

    expect(await screen.findByText('입고 수량은 0보다 커야 합니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: '입고 및 적치 완료' })).toBeDisabled();
  });

  it('검사 대기 LOT 도 입고할 수 있다', async () => {
    const user = userEvent.setup();
    mount({ pending: true });
    await openUnit(user);
    await pickLocation(user);

    expect(await screen.findByText(/피킹과 출하는 할 수 없습니다/)).toBeTruthy();
    await readyToSubmit();
  });

  it('위치를 안 선택하면 완료할 수 없다', async () => {
    const user = userEvent.setup();
    mount();
    await openUnit(user);

    await screen.findByLabelText(/FG-1001 · FG-2026-000311 실물 수량/);

    expect(screen.getByRole('button', { name: '입고 및 적치 완료' })).toBeDisabled();
  });

  it('위치를 나누지 않은 창고는 「창고 전체」로 들어간다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ unmanaged: true, seen });
    await openUnit(user);

    await waitFor(() => {
      expect(placeRow()).toHaveTextContent('창고 전체');
    });
    expect(screen.queryByText(/위치를 관리하지 않는 창고입니다/)).toBeNull();
    await readyToSubmit();
    await user.click(screen.getByRole('button', { name: '입고 및 적치 완료' }));

    await waitFor(() => {
      expect(seen.length).toBeGreaterThan(0);
    });

    const body = (await seen[0]?.json()) as { lines: { destinationLocationId: number }[] };

    expect(body.lines[0]?.destinationLocationId).toBe(3199);
  });

  it('「창고 전체」가 없으면 완료할 수 없다', async () => {
    const user = userEvent.setup();
    mount({ unmanaged: true, noWholeLocation: true });
    await openUnit(user);

    expect(await screen.findByText(/창고 전체 위치가 없습니다/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '입고 및 적치 완료' })).toBeDisabled();
  });

  it('입고하고 적치까지 이어 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen });
    await openUnit(user);
    await pickLocation(user);
    await readyToSubmit();

    await user.click(screen.getByRole('button', { name: '입고 및 적치 완료' }));

    expect(
      await screen.findByText(/입고 및 적치 완료$/, { selector: '.work-result span' }),
    ).toBeTruthy();

    const paths = seen.map((each) => new URL(each.url).pathname);

    expect(paths).toContain('/logistics/goods-receipts');
    expect(paths).toContain('/logistics/putaway-tasks/7701:complete');
  });

  it('입고가 거절되면 서버가 준 사유를 바로 보여 준다', async () => {
    const user = userEvent.setup();
    const message = '이 LOT 은 5 까지 입고할 수 있습니다(양품 15 · 이미 입고 10).';
    mount({ receiptRejectedMessage: message });
    await openUnit(user);
    await pickLocation(user);
    await readyToSubmit();

    await user.click(screen.getByRole('button', { name: '입고 및 적치 완료' }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByText('입고를 전송하지 못했습니다')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '전송 실패한 기록 보기' })).toHaveAttribute(
      'href',
      '/rejections',
    );
  });

  it('적치가 되돌아오면 입고만 섰다고 말한다', async () => {
    const user = userEvent.setup();
    mount({ putawayRejected: true });
    await openUnit(user);
    await pickLocation(user);
    await readyToSubmit();

    await user.click(screen.getByRole('button', { name: '입고 및 적치 완료' }));

    expect(await screen.findByText('입고했습니다. 적치를 전송하지 못했습니다')).toBeTruthy();
  });

  it('적치 지시가 없으면 적치가 남았다고 말한다', async () => {
    const user = userEvent.setup();
    mount({ noPutawayTask: true });
    await openUnit(user);
    await pickLocation(user);
    await readyToSubmit();

    await user.click(screen.getByRole('button', { name: '입고 및 적치 완료' }));

    expect(await screen.findByText(/적치 대기로 입고$/)).toBeTruthy();
    expect(screen.getByRole('link', { name: '적치하기' })).toHaveAttribute('href', '/putaway');
  });

  it('단말 공장을 모르면 완료할 수 없다', async () => {
    const user = userEvent.setup();
    claims.plantId = null;
    mount();
    await openUnit(user);
    await pickLocation(user);

    expect(await screen.findByText(/기기의 공장을 확인하지 못했습니다/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '입고 및 적치 완료' })).toBeDisabled();
  });

  it('연타해도 한 건만 담는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen });
    await openUnit(user);
    await pickLocation(user);
    await readyToSubmit();

    const button = screen.getByRole('button', { name: '입고 및 적치 완료' });
    button.click();
    button.click();
    button.click();

    await waitFor(() => {
      expect(seen.length).toBeGreaterThan(0);
    });

    const receipts = seen.filter(
      (each) => new URL(each.url).pathname === '/logistics/goods-receipts',
    );
    const keys = new Set(receipts.map((each) => each.headers.get('Idempotency-Key')));

    expect(keys.size).toBe(1);
  });

  it('단말 보관소가 거절하면 기록되지 않았다고 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await openUnit(user);
    await pickLocation(user);
    await readyToSubmit();

    held.failWrite = 'outbox';
    await user.click(screen.getByRole('button', { name: '입고 및 적치 완료' }));

    expect(await screen.findByText('입고를 저장하지 못했습니다')).toBeTruthy();
  });

  it('FR-017b·T058 「지정 품목만 받기」 위치에 지정 밖 품목이면 막는다', async () => {
    const user = userEvent.setup();
    mount({ designated: [9999], restricted: true });
    await openUnit(user);
    await pickLocation(user);

    expect(await screen.findByText('지정 품목만 허용하는 위치입니다')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '미지정 위치 적치' })).toBeNull();
    expect(screen.getByRole('button', { name: '입고 및 적치 완료' })).toBeDisabled();
    expect(tone.played).toBeGreaterThan(0);
  });

  it('FR-017b·T058 옵션이 꺼진 위치에 지정 밖 품목이면 확인 뒤 입고 · 적치한다(보관 품목 추가 문구 없음)', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ designated: [9999], seen });
    await openUnit(user);
    await pickLocation(user);

    expect(await screen.findByText('지정된 위치가 아닙니다. 적치하시겠습니까?')).toBeTruthy();
    expect(screen.queryByText(/보관 품목에/)).toBeNull();
    expect(screen.getByRole('button', { name: '입고 및 적치 완료' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: '미지정 위치 적치' }));
    expect(await screen.findByText('지정된 위치가 아닌 곳에 입고합니다')).toBeTruthy();
    await readyToSubmit();
    await user.click(screen.getByRole('button', { name: '입고 및 적치 완료' }));

    await waitFor(() => {
      expect(seen.some((each) => new URL(each.url).pathname.endsWith(':complete'))).toBe(true);
    });
    expect(
      await screen.findByText(/입고 및 적치 완료$/, { selector: '.work-result span' }),
    ).toBeTruthy();
  });

  it('FR-017b·T058 [다시 스캔]은 위치를 걷고 입고하지 않는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ designated: [9999], seen });
    await openUnit(user);
    await pickLocation(user);

    await user.click(await screen.findByRole('button', { name: '다시 스캔' }));

    expect(screen.queryByText('지정된 위치가 아닙니다. 적치하시겠습니까?')).toBeNull();
    expect(screen.getByRole('button', { name: '입고 및 적치 완료' })).toBeDisabled();
    expect(seen).toHaveLength(0);
  });

  it('FR-017b·T058 적치를 서버가 LOCATION_ITEM_RESTRICTED 로 거절하면 「이 위치는 지정 품목만 받습니다」', async () => {
    const user = userEvent.setup();
    mount({ putawayRestricted: true });
    await openUnit(user);
    await pickLocation(user);
    await readyToSubmit();

    await user.click(screen.getByRole('button', { name: '입고 및 적치 완료' }));

    expect(await screen.findByText('지정 품목만 허용하는 위치입니다')).toBeTruthy();
  });

  it('이 품목의 보관 위치면 맞다고 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await openUnit(user);
    await pickLocation(user);

    expect(await screen.findByText('이 품목의 보관 위치입니다')).toBeTruthy();
    await readyToSubmit();
  });

  it('품목을 가리지 않는 위치면 확인 없이 입고하고 적치까지 선다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ designated: [], seen });
    await openUnit(user);
    await pickLocation(user);

    expect(await screen.findByText('품목 제한이 없는 위치입니다')).toBeTruthy();
    await readyToSubmit();

    await user.click(screen.getByRole('button', { name: '입고 및 적치 완료' }));

    const putaway = await waitFor(() => {
      const found = seen.find((each) => new URL(each.url).pathname.endsWith(':complete'));

      expect(found).toBeTruthy();
      return found;
    });

    expect(await putaway?.clone().json()).not.toHaveProperty('confirmedNoRule');
    expect(
      await screen.findByText(/입고 및 적치 완료$/, { selector: '.work-result span' }),
    ).toBeTruthy();
  });

  it('이미 입고됐는지 확인하지 못하면 그 사실을 밝히되 막지는 않는다', async () => {
    const user = userEvent.setup();
    mount({ stockUnreachable: true });
    await openUnit(user);
    await pickLocation(user);

    expect(await screen.findByText('입고 여부를 확인할 수 없습니다')).toBeTruthy();
    await readyToSubmit();
  });

  it('실물 수량을 숫자판으로 넣는다', async () => {
    const user = userEvent.setup();
    mount();
    await openUnit(user);

    await user.click(await screen.findByLabelText(/FG-1001 · FG-2026-000311 실물 수량/));
    await user.click(await screen.findByRole('button', { name: '8' }));

    expect(await screen.findByDisplayValue('4808')).toBeTruthy();
  });

  it('숫자판에 앞뒤 항목 화살표를 두지 않고, 다른 줄의 칸을 누르면 그 줄로 옮긴다', async () => {
    const user = userEvent.setup();
    mount({ twoItems: true });
    await openUnit(user);
    scanUnit(LOT_NO_2);

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /고치기$/ })).toHaveLength(2);
    });
    const [first] = screen.getAllByRole('button', { name: /고치기$/ });
    const before = screen.getByLabelText(/실물 수량/).id;
    await user.click(first as HTMLElement);

    expect(screen.queryByRole('button', { name: '다음 항목' })).toBeNull();
    expect(screen.queryByRole('button', { name: '이전 항목' })).toBeNull();

    expect(screen.getAllByLabelText(/실물 수량/)).toHaveLength(1);
    expect(screen.getByLabelText(/실물 수량/).id).not.toBe(before);
  });

  it('LOT 도 위치도 아닌 코드는 찾지 못했다고 말하고 소리로도 알린다', async () => {
    const user = userEvent.setup();
    mount();
    await pickWarehouse(user);

    scanUnit('FG-2026-999999');

    await screen.findByText('FG-2026-999999 LOT 또는 위치를 찾을 수 없습니다');
    expect(tone.played).toBeGreaterThan(0);
  });

  it('FR-017b·T058 담은 LOT 의 품목 중 하나라도 보관 품목이 아니면 확인을 묻는다', async () => {
    const user = userEvent.setup();
    mount({ twoItems: true });
    await openUnit(user);
    scanUnit(LOT_NO_2);
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /고치기$/ })).toHaveLength(2);
    });
    await pickLocation(user);

    expect(await screen.findByText('지정된 위치가 아닙니다. 적치하시겠습니까?')).toBeTruthy();
    expect(screen.getByRole('button', { name: '입고 및 적치 완료' })).toBeDisabled();
  });

  it('LOT 을 불러오지 못하면 담지 않고 그 사실을 말한다', async () => {
    const user = userEvent.setup();
    mount({ lotFailed: true });
    await pickWarehouse(user);

    scanUnit(LOT_NO);

    expect(await screen.findByRole('region', { name: '추가 실패' })).toBeTruthy();
    expect(screen.queryByLabelText(/실물 수량/)).toBeNull();
    expect(screen.queryByText(/8201/)).toBeNull();
  });

  it('⛔ 상자(HU) 조회 없이 생산 LOT 으로 바로 찾는다', async () => {
    const user = userEvent.setup();
    const asked: string[] = [];
    mount({ asked });
    await openUnit(user);

    expect(asked.some((url) => url.includes('/inventory/handling-units'))).toBe(false);
    expect(asked.some((url) => url.includes('/trace/lots'))).toBe(true);
  });

  describe('생산 LOT 라벨로 입고', () => {
    const scanLotLabel = async (user: ReturnType<typeof userEvent.setup>) => {
      await pickWarehouse(user);
      scanUnit(LOT_NO);
    };
    const findLotField = () => screen.findByLabelText(/FG-1001 · FG-2026-000311 실물 수량/);

    it('LOT 을 더 찍어도 앞서 찍은 LOT 상세를 다시 받지 않는다(성능 점검 중-6)', async () => {
      const user = userEvent.setup();
      const asked: string[] = [];
      mount({ scanLot: {}, secondLot: true, asked });
      await scanLotLabel(user);
      await findLotField();

      scanUnit(LOT_NO_2);
      await screen.findByLabelText(new RegExp(`${LOT_NO_2} 실물 수량`));

      const details = (lotId: number) =>
        asked.filter((url) => {
          const parsed = new URL(url);
          return (
            parsed.pathname === `/trace/lots/${String(lotId)}` &&
            !parsed.searchParams.has('withProgress')
          );
        });
      await waitFor(() => {
        expect(details(8202)).toHaveLength(1);
      });
      expect(details(8201)).toHaveLength(1);
    });

    it('같은 LOT 을 또 찍으면 줄을 더하지 않고 회색으로 몇 번 줄인지 알린다', async () => {
      const user = userEvent.setup();
      mount({ scanLot: {} });
      await scanLotLabel(user);
      await findLotField();

      scanUnit(LOT_NO);

      const already = within(await screen.findByRole('region', { name: '이미 추가된 LOT입니다' }));
      expect(already.getByText('인수 대상 No 1에 있습니다')).toBeTruthy();
      expect(screen.getAllByLabelText(/실물 수량/)).toHaveLength(1);
      expect(
        screen.getByRole('button', { name: /수량 480 고치기$/ }).closest('tr'),
      ).toHaveAttribute('data-duplicate', 'true');
    });

    it('생산 LOT 은 양품 실적을 수량으로 채운다', async () => {
      const user = userEvent.setup();
      mount({ scanLot: {} });
      await scanLotLabel(user);

      const field = (await findLotField()) as HTMLInputElement;

      expect(field.value).toBe('480');
      expect(await screen.findByRole('region', { name: '담음' })).toBeTruthy();
      await user.click(await screen.findByRole('button', { name: /FG-2026-000311 열기$/ }));
      const sheet = await screen.findByRole('dialog', { name: '인수 대상' });
      expect(within(sheet).getByText('양품 실적')).toBeTruthy();
      expect(within(sheet).getByText('480')).toBeTruthy();
    });

    it('일부 입고한 LOT 은 남은 양을 채우고, 창고에 재고가 있어도 받는다', async () => {
      const user = userEvent.setup();
      const probed: string[] = [];
      mount({ scanLot: { receivableQty: 5, receivedQty: 475 }, alreadyStocked: true, probed });
      await scanLotLabel(user);

      const field = (await findLotField()) as HTMLInputElement;

      expect(field.value).toBe('5');
      expect(screen.queryByText(`이미 입고한 LOT입니다 (${LOT_NO})`)).toBeNull();
      expect(probed).toEqual([]);
      await user.click(await screen.findByRole('button', { name: /FG-2026-000311 열기$/ }));
      const sheet = await screen.findByRole('dialog', { name: '인수 대상' });
      expect(within(sheet).getByText('480')).toBeTruthy();
    });

    it('입고 가능 수량이 0 이면 이미 입고한 LOT 으로 거절한다', async () => {
      const user = userEvent.setup();
      mount({ scanLot: { receivableQty: 0, receivedQty: 480 } });
      await scanLotLabel(user);

      expect(await screen.findByText(`이미 입고한 LOT입니다 (${LOT_NO})`)).toBeTruthy();
      expect(screen.queryByLabelText(/실물 수량/)).toBeNull();
    });

    it('양품 실적과 다르면 말하되 막지 않는다', async () => {
      const user = userEvent.setup();
      mount({ scanLot: {} });
      await scanLotLabel(user);

      const field = await findLotField();
      await user.clear(field);
      await user.type(field, '470');
      await pickLocation(user);

      expect(await screen.findByText(/받을 수 있는 양과 다릅니다/)).toBeTruthy();
      await readyToSubmit();
    });

    it('LOT 줄로 입고하고 적치까지 이어 보낸다', async () => {
      const user = userEvent.setup();
      const seen: Request[] = [];
      mount({ scanLot: {}, seen });
      await scanLotLabel(user);
      await findLotField();
      await pickLocation(user);
      await readyToSubmit();

      await user.click(screen.getByRole('button', { name: '입고 및 적치 완료' }));

      expect(
        await screen.findByText(/입고 및 적치 완료$/, { selector: '.work-result span' }),
      ).toBeTruthy();

      const receipt = seen.find(
        (each) => new URL(each.url).pathname === '/logistics/goods-receipts',
      );
      const body = (await receipt?.json()) as {
        receiptTypeCode: string;
        lines: { lotId: number; itemId: number; receiptQty: number }[];
      };

      expect(body.receiptTypeCode).toBe('PRODUCT');
      expect(body.lines).toEqual([
        expect.objectContaining({ lotId: 8201, itemId: 2101, receiptQty: 480 }),
      ]);
    });

    it('같은 LOT 을 다시 읽어도 줄이 늘지 않는다', async () => {
      const user = userEvent.setup();
      mount({ scanLot: {} });
      await scanLotLabel(user);
      await findLotField();

      scanUnit(LOT_NO);

      await waitFor(() => {
        expect(screen.getAllByLabelText(/실물 수량/)).toHaveLength(1);
      });
    });

    it('생산 완료 전이어도 양품 실적이 있으면 받는다', async () => {
      const user = userEvent.setup();
      mount({ scanLot: { completed: false, goodQty: 200 } });
      await scanLotLabel(user);

      const field = (await findLotField()) as HTMLInputElement;

      expect(field.value).toBe('200');
    });

    it('자재 LOT 은 받지 않는다', async () => {
      const user = userEvent.setup();
      mount({ scanLot: { lotTypeCode: 'MATERIAL' } });
      await scanLotLabel(user);

      expect(await screen.findByText(`제품 LOT이 아닙니다 (${LOT_NO})`)).toBeTruthy();
      expect(screen.queryByLabelText(/실물 수량/)).toBeNull();
    });

    it('US1-3 · Q4 반제품 LOT 은 받지 않고 다음 공정 투입을 안내한다(피처 016)', async () => {
      const user = userEvent.setup();
      mount({ scanLot: { lotTypeCode: 'WIP', operationSeq: 10 } });
      await scanLotLabel(user);

      expect(await screen.findByText('반제품 LOT은 제품 입고할 수 없습니다')).toBeTruthy();
      expect(
        screen.getByText(`${LOT_NO} · 공정 10 반제품입니다. 다음 공정 POP에서 자재 투입해 주세요.`),
      ).toBeTruthy();
      expect(screen.queryByLabelText(/실물 수량/)).toBeNull();
    });

    it('양품 실적이 없는 LOT 은 받지 않는다', async () => {
      const user = userEvent.setup();
      mount({ scanLot: { goodQty: 0 } });
      await scanLotLabel(user);

      expect(await screen.findByText(`양품 실적이 없는 LOT입니다 (${LOT_NO})`)).toBeTruthy();
      expect(screen.queryByLabelText(/실물 수량/)).toBeNull();
    });

    it('이미 입고한 LOT 은 줄에 남기지 않고 거절한다 — 남으면 같이 읽은 다른 LOT 까지 못 보낸다', async () => {
      const user = userEvent.setup();
      mount({ scanLot: {}, alreadyStocked: true });
      await scanLotLabel(user);

      expect(await screen.findByText(`이미 입고한 LOT입니다 (${LOT_NO})`)).toBeTruthy();
      await waitFor(() => {
        expect(screen.queryByLabelText(/실물 수량/)).toBeNull();
      });

      scanUnit(LOT_NO);

      expect(await screen.findByText(`이미 입고한 LOT입니다 (${LOT_NO})`)).toBeTruthy();
      expect(screen.queryByLabelText(/실물 수량/)).toBeNull();
    });

    it('이미 입고한 LOT 을 함께 읽어도 앞서 읽은 LOT 은 남아 보낼 수 있고, 다시 읽어도 거절한다', async () => {
      const user = userEvent.setup();
      const seen: Request[] = [];
      mount({ scanLot: {}, secondLot: true, stockedLotIds: [8202], seen });
      await scanLotLabel(user);
      await findLotField();

      scanUnit(LOT_NO_2);
      expect(await screen.findByText(`이미 입고한 LOT입니다 (${LOT_NO_2})`)).toBeTruthy();

      scanUnit(LOT_NO);
      await waitFor(() => {
        expect(screen.queryByText(`이미 입고한 LOT입니다 (${LOT_NO_2})`)).toBeNull();
      });
      scanUnit(LOT_NO_2);
      expect(await screen.findByText(`이미 입고한 LOT입니다 (${LOT_NO_2})`)).toBeTruthy();
      expect(screen.queryByLabelText(/실물 수량/)).toBeNull();
      await user.click(screen.getByRole('button', { name: /고치기$/ }));
      expect(screen.getAllByLabelText(/실물 수량/)).toHaveLength(1);

      await pickLocation(user);
      await readyToSubmit();
      await user.click(screen.getByRole('button', { name: '입고 및 적치 완료' }));
      expect(
        await screen.findByText(/입고 및 적치 완료$/, { selector: '.work-result span' }),
      ).toBeTruthy();

      const receipt = seen.find(
        (each) => new URL(each.url).pathname === '/logistics/goods-receipts',
      );
      const body = (await receipt?.json()) as { lines: { lotId: number }[] };

      expect(body.lines.map((line) => line.lotId)).toEqual([8201]);
    });

    it('재공창고에만 잔액이 있는 LOT 은 입고 전이라 받는다 — 실적이 재공 재고를 먼저 잡는다', async () => {
      const user = userEvent.setup();
      const seen: Request[] = [];
      mount({ scanLot: {}, inProcessLotIds: [8201], seen });
      await scanLotLabel(user);
      await findLotField();

      expect(screen.queryByText(`이미 입고한 LOT입니다 (${LOT_NO})`)).toBeNull();

      await pickLocation(user);
      await readyToSubmit();
      await user.click(screen.getByRole('button', { name: '입고 및 적치 완료' }));
      expect(
        await screen.findByText(/입고 및 적치 완료$/, { selector: '.work-result span' }),
      ).toBeTruthy();

      const receipt = seen.find(
        (each) => new URL(each.url).pathname === '/logistics/goods-receipts',
      );
      const body = (await receipt?.json()) as { lines: { lotId: number }[] };

      expect(body.lines.map((line) => line.lotId)).toEqual([8201]);
    });
  });
});
