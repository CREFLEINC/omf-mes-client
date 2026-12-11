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
/* 기기 토큰 — 이 PDA 에 지정된 창고를 묻는 단말 번호가 여기서 나온다. 기본은 없음(창고 모름). */
const token = vi.hoisted(() => ({ value: null as string | null }));
vi.mock('../../patterns/device-token', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../patterns/device-token')>();

  return { ...original, currentDeviceToken: () => token.value ?? original.currentDeviceToken() };
});

/** 단말 번호(sub)만 든 합성 토큰. 서명은 보지 않는다. */
const tokenFor = (terminalId: number): string =>
  `x.${btoa(JSON.stringify({ sub: String(terminalId) })).replaceAll('=', '')}.y`;

/** 단말 보관소가 거절하는 상황을 만든다. 담기지 못한 것을 화면이 말하는지 보기 위해서다. */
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
  /* 셸이 기동할 때 부른다. 빠뜨리면 모의가 실제 모듈과 어긋나 처리되지 않은 오류가 난다. */
  readPlantId: () => Promise.resolve(null),
  rememberPlant: () => Promise.resolve(),
  forgetPlant: () => Promise.resolve(),
}));

const page = { page: 1, size: 200, total: 1, totalElements: 1, totalPages: 1 };

const LOT_NO = 'FG-2026-000311';
/** 두 번째 생산 LOT. `secondLot` · `twoItems` 를 켜면 찾을 수 있다. */
const LOT_NO_2 = 'FG-2026-000312';
const LOC_CODE = 'FG-A-02-01';

interface Options {
  /** 창고를 위치로 나누지 않았다 - 사람이 만든 위치가 없어 「창고 전체」로 들어간다. */
  unmanaged?: boolean;
  /** 「창고 전체」가 없다 - 목적지를 지어낼 수 없다. */
  noWholeLocation?: boolean;
  /** LOT 이 아직 검사 대기다. */
  pending?: boolean;
  /** LOT 상세를 받지 못한다 - 연결이 끊긴 자리를 흉내 낸다. */
  lotFailed?: boolean;
  /** 입고 응답이 적치 지시를 싣지 않는다. */
  noPutawayTask?: boolean;
  /** 적치 완료를 서버가 거절한다 - 입고는 섰고 적치만 되돌아온다. */
  putawayRejected?: boolean;
  /** 보낸 요청을 모은다. */
  seen?: Request[];
  /** 물어본 주소를 모은다. */
  asked?: string[];
  /** 스캔한 위치의 보관 품목. 기본은 이 LOT 의 품목(2101) 하나, 빈 목록은 품목을 가리지 않는 위치다. */
  designated?: number[];
  /** 이 LOT 이 이미 재고로 서 있다 - 다른 기기가 먼저 입고한 갈래다. */
  alreadyStocked?: boolean;
  /** 재고 조회가 닿지 않는다 - 오프라인에서 이 판정을 할 수 없는 자리다. */
  stockUnreachable?: boolean;
  /** 두 번째 생산 LOT 이 다른 품목(2102)이다 - 담은 줄의 품목이 둘이 된다. */
  twoItems?: boolean;
  /**
   * 생산 LOT 라벨(FG-2026-000311)의 모양(omf-all-around#293). 기본은 생산 완료 · 양품 480 인 생산 LOT 이다.
   */
  scanLot?: {
    completed?: boolean;
    goodQty?: number;
    lotTypeCode?: string;
    /** 공정 반제품(피처 016)이면 만든 공정 순번. */
    operationSeq?: number;
  };
  /** 두 번째 생산 LOT(8202 · FG-2026-000312, 같은 품목)도 찾을 수 있다. */
  secondLot?: boolean;
  /** 이 LOT 들만 이미 재고로 서 있다(`alreadyStocked` 는 전부). */
  stockedLotIds?: number[];
  /** 이 LOT 들은 재공창고(1051)에만 잔액이 있다 — 실적이 잡은 재고라 입고 전이다. */
  inProcessLotIds?: number[];
  /** 스캔한 위치가 「지정 품목만 받기」를 켰다(피처 009 T058). */
  restricted?: boolean;
  /** 적치 완료를 「지정 품목만 받기」 위치라 서버가 거절한다(LOCATION_ITEM_RESTRICTED). */
  putawayRestricted?: boolean;
}

const routes = (options: Options = {}): StubRoute[] => [
  {
    /* 이 기기(단말 55)에 지정된 창고. */
    match: (req) => new URL(req.url).pathname === '/mdm/terminals/55',
    respond: () => jsonResponse({ terminalId: 55, warehouseId: 1002, warehouseName: '완제품창고' }),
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
  /* ⛔ 포장(HU)은 서버에서 걷어 낸다(사용자 결정 2026-12-03) — 묻기만 해도 기록해 시험이 잡는다. */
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
                  locationName: 'A구역 02열 01단',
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

      /* 고쳐야 풀리는 거절이다. 다시 보내도 같은 답이 온다. */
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

const mount = (options: Options = {}) =>
  renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <ProductReceiptScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch: createStubFetch(routes(options)) },
  );

const scanUnit = (value: string) => {
  const field = screen.getByLabelText(/LOT 라벨 스캔/) as HTMLInputElement;
  field.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value);
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
};

const pickWarehouse = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('combobox', { name: '입고 창고' }));
  await user.click(await screen.findByRole('option', { name: '완제품창고' }));
};

const openUnit = async (user: ReturnType<typeof userEvent.setup>) => {
  await pickWarehouse(user);
  scanUnit(LOT_NO);
  await screen.findByLabelText(/FG-1001 · FG-2026-000311 실물 수량/);
};

const pickLocation = async (user: ReturnType<typeof userEvent.setup>) => {
  /* 칸은 하나다. 직접 입력을 누르면 그 스캔 칸이 손 입력으로 열린다. */
  await user.click(await screen.findByRole('button', { name: '위치 직접 입력' }));
  await user.type(await screen.findByLabelText(/위치 스캔/), LOC_CODE);
  await user.click(screen.getByRole('button', { name: '위치 입력' }));
  await screen.findByText(`위치 ${LOC_CODE}`);
};

const readyToSubmit = async () => {
  await waitFor(() => {
    expect(screen.getByRole('button', { name: '입고·적치 완료' })).not.toBeDisabled();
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
  /*
   * 전에는 화면에 들어올 때마다 창고를 다시 골라야 했다(PDA 사용성 점검 2-4). 지난번에 고른 창고, 없으면 이 기기에
   * 지정된 창고를 미리 넣어 두고 [바꾸기]로만 다시 고른다.
   */
  it('선택한 창고를 기기에 적어 두고, 다시 들어오면 그 창고가 잡혀 있다', async () => {
    const user = userEvent.setup();
    const first = mount();
    await pickWarehouse(user);

    await waitFor(() => {
      expect(store.get(CHOSEN_WAREHOUSE_KEY)).toBe('1002');
    });
    first.unmount();

    mount();

    /* 고르는 칸 없이 곧바로 LOT 라벨을 스캔할 수 있다. */
    expect(await screen.findByLabelText(/LOT 라벨 스캔/)).toBeTruthy();
    expect(screen.getByText('완제품창고')).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: '입고 창고' })).toBeNull();
  });

  it('선택한 적이 없으면 이 기기에 지정된 창고가 잡혀 있다', async () => {
    token.value = tokenFor(55);
    mount();

    expect(await screen.findByLabelText(/LOT 라벨 스캔/)).toBeTruthy();
    expect(screen.getByText('완제품창고')).toBeTruthy();
  });

  it('[바꾸기]를 누르면 창고를 다시 고르고, 미리 넣던 창고를 도로 넣지 않는다', async () => {
    const user = userEvent.setup();
    token.value = tokenFor(55);
    mount();
    await screen.findByLabelText(/LOT 라벨 스캔/);

    await user.click(screen.getByRole('button', { name: '바꾸기' }));

    expect(await screen.findByRole('combobox', { name: '입고 창고' })).toBeTruthy();
    expect(screen.queryByLabelText(/LOT 라벨 스캔/)).toBeNull();
  });

  it('지난번 창고가 목록에 없으면 넣지 않고 고르게 둔다', async () => {
    store.set(CHOSEN_WAREHOUSE_KEY, '9999');
    mount();

    expect(await screen.findByRole('combobox', { name: '입고 창고' })).toBeTruthy();
    expect(screen.queryByLabelText(/LOT 라벨 스캔/)).toBeNull();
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
    expect(screen.getByRole('button', { name: '입고·적치 완료' })).toBeDisabled();
  });

  /* 여기서 막으면 물건이 갈 곳이 없다. 막히는 것은 하류의 피킹·출하다. */
  it('검사 대기 LOT 도 입고할 수 있다', async () => {
    const user = userEvent.setup();
    mount({ pending: true });
    await openUnit(user);
    await pickLocation(user);

    expect(await screen.findByText(/피킹·출하는 막힙니다/)).toBeTruthy();
    await readyToSubmit();
  });

  it('위치를 안 선택하면 완료할 수 없다', async () => {
    const user = userEvent.setup();
    mount();
    await openUnit(user);

    await screen.findByLabelText(/FG-1001 · FG-2026-000311 실물 수량/);

    expect(screen.getByRole('button', { name: '입고·적치 완료' })).toBeDisabled();
  });

  /* 계약이 목적지를 필수로 요구한다. 위치를 나누지 않은 창고도 어딘가로 들어가야 한다. */
  it('위치를 나누지 않은 창고는 「창고 전체」로 들어간다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ unmanaged: true, seen });
    await openUnit(user);

    expect(await screen.findByText(/창고 전체로 들어갑니다/)).toBeTruthy();
    await readyToSubmit();
    await user.click(screen.getByRole('button', { name: '입고·적치 완료' }));

    await waitFor(() => {
      expect(seen.length).toBeGreaterThan(0);
    });

    const body = (await seen[0]?.json()) as { lines: { destinationLocationId: number }[] };

    expect(body.lines[0]?.destinationLocationId).toBe(3199);
  });

  /* 아무 위치나 골라 넣으면 재고가 남의 자리에 들어간다. */
  it('「창고 전체」가 없으면 완료할 수 없다', async () => {
    const user = userEvent.setup();
    mount({ unmanaged: true, noWholeLocation: true });
    await openUnit(user);

    expect(await screen.findByText(/창고 전체 위치가 없습니다/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '입고·적치 완료' })).toBeDisabled();
  });

  it('입고하고 적치까지 이어 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen });
    await openUnit(user);
    await pickLocation(user);
    await readyToSubmit();

    await user.click(screen.getByRole('button', { name: '입고·적치 완료' }));

    expect(await screen.findByText('입고하고 적치했습니다')).toBeTruthy();

    const paths = seen.map((each) => new URL(each.url).pathname);

    expect(paths).toContain('/logistics/goods-receipts');
    expect(paths).toContain('/logistics/putaway-tasks/7701:complete');
  });

  /*
   * 적치가 되돌아왔는데 입고까지 섰다고 말하면 사람은 물건이 자리에 든 줄 안다. 입고는 실제로
   * 섰으므로 되돌아온 것이 적치라는 사실이 문구에 남아야 한다.
   */
  it('적치가 되돌아오면 입고만 섰다고 말한다', async () => {
    const user = userEvent.setup();
    mount({ putawayRejected: true });
    await openUnit(user);
    await pickLocation(user);
    await readyToSubmit();

    await user.click(screen.getByRole('button', { name: '입고·적치 완료' }));

    expect(await screen.findByText('입고했습니다. 적치를 전송하지 못했습니다')).toBeTruthy();
  });

  /* 적치 지시 식별자는 입고 응답에만 있다. 없으면 적치를 이어 담을 수 없다. */
  it('적치 지시가 없으면 적치가 남았다고 말한다', async () => {
    const user = userEvent.setup();
    mount({ noPutawayTask: true });
    await openUnit(user);
    await pickLocation(user);
    await readyToSubmit();

    await user.click(screen.getByRole('button', { name: '입고·적치 완료' }));

    expect(await screen.findByText('입고했습니다. 적치가 남았습니다')).toBeTruthy();
  });

  /* 유일성이 아니라 재고다. 공장을 모르면 어느 공장의 재고인지 정할 수 없다. */
  it('단말 공장을 모르면 완료할 수 없다', async () => {
    const user = userEvent.setup();
    claims.plantId = null;
    mount();
    await openUnit(user);
    await pickLocation(user);

    expect(await screen.findByText(/기기의 공장을 읽지 못했습니다/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '입고·적치 완료' })).toBeDisabled();
  });

  /*
   * 연타는 button.click() 을 연속으로 불러야 갈린다. await user.click() 세 번은 클릭 사이에
   * 다시 그리기가 끼어 결함이 있어도 통과한다.
   */
  it('연타해도 한 건만 담는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen });
    await openUnit(user);
    await pickLocation(user);
    await readyToSubmit();

    const button = screen.getByRole('button', { name: '입고·적치 완료' });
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

  /* 담기지 못하면 입고가 어디에도 없다. 말하지 않으면 사람은 입고된 줄 안다. */
  it('단말 보관소가 거절하면 기록되지 않았다고 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await openUnit(user);
    await pickLocation(user);
    await readyToSubmit();

    held.failWrite = 'outbox';
    await user.click(screen.getByRole('button', { name: '입고·적치 완료' }));

    expect(await screen.findByText('입고를 저장하지 못했습니다')).toBeTruthy();
  });

  /*
   * 피처 009 T058 · FR-017b — 품목 지정은 안내다. 「지정 품목만 받기」를 켠 위치만 지정 밖 품목을 막고(서버 코어도 거절),
   * 꺼진 위치는 확인 한 번 뒤 받는다. 제품 입고는 보관 품목을 더하지 않는다.
   */
  it('FR-017b·T058 「지정 품목만 받기」 위치에 지정 밖 품목이면 막는다', async () => {
    const user = userEvent.setup();
    mount({ designated: [9999], restricted: true });
    await openUnit(user);
    await pickLocation(user);

    expect(await screen.findByText('이 위치는 지정 품목만 받습니다')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '미지정 위치 적치' })).toBeNull();
    expect(screen.getByRole('button', { name: '입고·적치 완료' })).toBeDisabled();
    expect(tone.played).toBeGreaterThan(0);
  });

  it('FR-017b·T058 옵션이 꺼진 위치에 지정 밖 품목이면 확인 뒤 입고 · 적치한다(보관 품목 추가 문구 없음)', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ designated: [9999], seen });
    await openUnit(user);
    await pickLocation(user);

    expect(await screen.findByText('지정된 위치가 아닙니다. 정말 적치합니까?')).toBeTruthy();
    expect(screen.queryByText(/보관 품목에/)).toBeNull();
    expect(screen.getByRole('button', { name: '입고·적치 완료' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: '미지정 위치 적치' }));
    expect(await screen.findByText('지정된 위치가 아닌 곳에 입고합니다')).toBeTruthy();
    await readyToSubmit();
    await user.click(screen.getByRole('button', { name: '입고·적치 완료' }));

    await waitFor(() => {
      expect(seen.some((each) => new URL(each.url).pathname.endsWith(':complete'))).toBe(true);
    });
    expect(await screen.findByText('입고하고 적치했습니다')).toBeTruthy();
  });

  it('FR-017b·T058 [다시 스캔]은 위치를 걷고 입고하지 않는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ designated: [9999], seen });
    await openUnit(user);
    await pickLocation(user);

    await user.click(await screen.findByRole('button', { name: '다시 스캔' }));

    expect(screen.queryByText('지정된 위치가 아닙니다. 정말 적치합니까?')).toBeNull();
    expect(screen.getByRole('button', { name: '입고·적치 완료' })).toBeDisabled();
    expect(seen).toHaveLength(0);
  });

  it('FR-017b·T058 적치를 서버가 LOCATION_ITEM_RESTRICTED 로 거절하면 「이 위치는 지정 품목만 받습니다」', async () => {
    const user = userEvent.setup();
    mount({ putawayRestricted: true });
    await openUnit(user);
    await pickLocation(user);
    await readyToSubmit();

    await user.click(screen.getByRole('button', { name: '입고·적치 완료' }));

    expect(await screen.findByText('이 위치는 지정 품목만 받습니다')).toBeTruthy();
  });

  it('이 품목의 보관 위치면 맞다고 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await openUnit(user);
    await pickLocation(user);

    expect(await screen.findByText('이 품목의 보관 위치입니다')).toBeTruthy();
    await readyToSubmit();
  });

  /* 보관 품목을 정하지 않은 위치는 막지 않는다. 확인 단추는 없어졌다(서버 #906). */
  it('품목을 가리지 않는 위치면 확인 없이 입고하고 적치까지 선다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ designated: [], seen });
    await openUnit(user);
    await pickLocation(user);

    expect(await screen.findByText('품목을 가리지 않는 위치입니다')).toBeTruthy();
    await readyToSubmit();

    await user.click(screen.getByRole('button', { name: '입고·적치 완료' }));

    const putaway = await waitFor(() => {
      const found = seen.find((each) => new URL(each.url).pathname.endsWith(':complete'));

      expect(found).toBeTruthy();
      return found;
    });

    expect(await putaway?.clone().json()).not.toHaveProperty('confirmedNoRule');
    expect(await screen.findByText('입고하고 적치했습니다')).toBeTruthy();
  });

  /* 확인하지 못한 것을 서 있지 않은 것으로 읽지 않는다. 다만 막지도 않는다. */
  it('이미 입고됐는지 확인하지 못하면 그 사실을 밝히되 막지는 않는다', async () => {
    const user = userEvent.setup();
    mount({ stockUnreachable: true });
    await openUnit(user);
    await pickLocation(user);

    expect(await screen.findByText('이미 입고됐는지 확인할 수 없습니다')).toBeTruthy();
    await readyToSubmit();
  });

  /* 장갑을 끼고 한 손으로 조작한다. 기기 키보드는 위치 스캔 칸과 완료 단추를 덮는다. */
  it('실물 수량을 숫자판으로 넣는다', async () => {
    const user = userEvent.setup();
    mount();
    await openUnit(user);

    await user.click(await screen.findByLabelText(/FG-1001 · FG-2026-000311 실물 수량/));
    await user.click(await screen.findByRole('button', { name: '8' }));

    expect(await screen.findByDisplayValue('4808')).toBeTruthy();
  });

  /*
   * 옮긴 자리에 커서가 없으면 어디에 적히는지 화면이 말하지 않는다. 숫자판을 누르면 값은
   * 들어가는데 테두리는 앞 줄에 남아 있어, 잘못 적고도 모른다.
   */
  it('다음 라인으로 옮기면 포커스도 그 칸으로 간다', async () => {
    const user = userEvent.setup();
    mount({ twoItems: true });
    await openUnit(user);
    scanUnit(LOT_NO_2);

    await waitFor(() => {
      expect(screen.getAllByLabelText(/실물 수량/)).toHaveLength(2);
    });
    const fields = screen.getAllByLabelText(/실물 수량/);
    await user.click(fields[0] as HTMLInputElement);

    await user.click(screen.getByRole('button', { name: '다음 라인' }));

    await waitFor(() => {
      expect(document.activeElement).toBe(fields[1]);
    });
  });

  /* 기기를 허리에 매단 채 읽는다. 화면에만 적으면 통과한 줄 알고 다음 동작으로 넘어간다. */
  it('LOT 을 찾지 못한 것을 소리로도 알린다', async () => {
    const user = userEvent.setup();
    mount();
    await pickWarehouse(user);

    scanUnit('FG-2026-999999');

    await screen.findByText('FG-2026-999999 에 맞는 LOT을 찾지 못했습니다');
    expect(tone.played).toBeGreaterThan(0);
  });

  /* 담은 줄의 품목이 여럿이면 전부 보관 품목이어야 한다. */
  it('FR-017b·T058 담은 LOT 의 품목 중 하나라도 보관 품목이 아니면 확인을 묻는다', async () => {
    const user = userEvent.setup();
    mount({ twoItems: true });
    await openUnit(user);
    scanUnit(LOT_NO_2);
    await waitFor(() => {
      expect(screen.getAllByLabelText(/실물 수량/)).toHaveLength(2);
    });
    await pickLocation(user);

    /* T058 — 옵션이 꺼진 위치라 막지 않고 확인을 묻는다. 확인 전에는 입고하지 않는다. */
    expect(await screen.findByText('지정된 위치가 아닙니다. 정말 적치합니까?')).toBeTruthy();
    expect(screen.getByRole('button', { name: '입고·적치 완료' })).toBeDisabled();
  });

  /* LOT 상세를 못 받으면 줄을 지어내지 않는다 — 대리키가 LOT 번호인 척하면 라벨과 견줄 것처럼 보인다. */
  it('LOT 을 불러오지 못하면 담지 않고 그 사실을 말한다', async () => {
    const user = userEvent.setup();
    mount({ lotFailed: true });
    await pickWarehouse(user);

    scanUnit(LOT_NO);

    expect(await screen.findByRole('region', { name: '추가 안 됨' })).toBeTruthy();
    expect(screen.queryByLabelText(/실물 수량/)).toBeNull();
    expect(screen.queryByText(/8201/)).toBeNull();
  });

  /* ⛔ 서버가 포장(HU) 경로를 지운다(사용자 결정 2026-12-03) — 조회가 남으면 404 로 입고가 막힌다. */
  it('⛔ 상자(HU) 조회 없이 생산 LOT 으로 바로 찾는다', async () => {
    const user = userEvent.setup();
    const asked: string[] = [];
    mount({ asked });
    await openUnit(user);

    expect(asked.some((url) => url.includes('/inventory/handling-units'))).toBe(false);
    expect(asked.some((url) => url.includes('/trace/lots'))).toBe(true);
  });

  /*
   * 포장을 없애 상자가 생기지 않는다 — 제품은 생산 LOT 라벨로 들어온다(omf-all-around#293).
   */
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

      /* 담은 LOT 상세(검사 상태 · 제조 일시)는 LOT 마다 한 번 — 스캔 확인용 진척 조회(withProgress)는 따로 센다. */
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

      /* 전에는 소리도 알림도 없이 넘어갔다(사용자 지시 2026-11-20). */
      const already = within(await screen.findByRole('region', { name: '이미 추가된 LOT입니다' }));
      expect(already.getByText('인수 대상 No 1에 있습니다')).toBeTruthy();
      expect(screen.getAllByLabelText(/실물 수량/)).toHaveLength(1);
      expect(screen.getByLabelText(/실물 수량/).closest('tr')).toHaveAttribute(
        'data-duplicate',
        'true',
      );
    });

    it('생산 LOT 은 양품 실적을 수량으로 채운다', async () => {
      const user = userEvent.setup();
      mount({ scanLot: {} });
      await scanLotLabel(user);

      const field = (await findLotField()) as HTMLInputElement;

      expect(field.value).toBe('480');
      /* 결과 칸 초록 「담음」, 양품 실적은 줄을 눌러 연 시트에(사용자 결정 2026-11-20). */
      expect(await screen.findByRole('region', { name: '추가됨' })).toBeTruthy();
      await user.click(await screen.findByRole('button', { name: /FG-2026-000311 열기$/ }));
      const sheet = await screen.findByRole('dialog', { name: '인수 대상' });
      expect(within(sheet).getByText('양품 실적')).toBeTruthy();
      expect(within(sheet).getByText('480')).toBeTruthy();
    });

    it('양품 실적과 다르면 말하되 막지 않는다', async () => {
      const user = userEvent.setup();
      mount({ scanLot: {} });
      await scanLotLabel(user);

      const field = await findLotField();
      await user.clear(field);
      await user.type(field, '470');
      await pickLocation(user);

      expect(await screen.findByText(/양품 실적과 다릅니다/)).toBeTruthy();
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

      await user.click(screen.getByRole('button', { name: '입고·적치 완료' }));

      expect(await screen.findByText('입고하고 적치했습니다')).toBeTruthy();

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

      expect(await screen.findByText(`${LOT_NO} 은(는) 제품 LOT이 아닙니다`)).toBeTruthy();
      expect(screen.queryByLabelText(/실물 수량/)).toBeNull();
    });

    it('US1-3 · Q4 반제품 LOT 은 받지 않고 다음 공정 투입을 안내한다(피처 016)', async () => {
      const user = userEvent.setup();
      mount({ scanLot: { lotTypeCode: 'WIP', operationSeq: 10 } });
      await scanLotLabel(user);

      expect(await screen.findByText('반제품 LOT 은 제품 입고할 수 없습니다')).toBeTruthy();
      expect(
        screen.getByText(
          `${LOT_NO} · 공정 10 반제품 — 다음 공정에서 POP 자재 투입으로 투입해 주세요.`,
        ),
      ).toBeTruthy();
      expect(screen.queryByLabelText(/실물 수량/)).toBeNull();
    });

    it('양품 실적이 없는 LOT 은 받지 않는다', async () => {
      const user = userEvent.setup();
      mount({ scanLot: { goodQty: 0 } });
      await scanLotLabel(user);

      expect(await screen.findByText(`${LOT_NO} 은(는) 양품 실적이 없습니다`)).toBeTruthy();
      expect(screen.queryByLabelText(/실물 수량/)).toBeNull();
    });

    it('이미 입고한 LOT 은 줄에 남기지 않고 거절한다 — 남으면 같이 읽은 다른 LOT 까지 못 보낸다', async () => {
      const user = userEvent.setup();
      mount({ scanLot: {}, alreadyStocked: true });
      await scanLotLabel(user);

      expect(await screen.findByText(`${LOT_NO} 은(는) 이미 입고한 LOT입니다`)).toBeTruthy();
      await waitFor(() => {
        expect(screen.queryByLabelText(/실물 수량/)).toBeNull();
      });

      scanUnit(LOT_NO);

      expect(await screen.findByText(`${LOT_NO} 은(는) 이미 입고한 LOT입니다`)).toBeTruthy();
      expect(screen.queryByLabelText(/실물 수량/)).toBeNull();
    });

    it('이미 입고한 LOT 을 함께 읽어도 앞서 읽은 LOT 은 남아 보낼 수 있고, 다시 읽어도 거절한다', async () => {
      const user = userEvent.setup();
      const seen: Request[] = [];
      mount({ scanLot: {}, secondLot: true, stockedLotIds: [8202], seen });
      await scanLotLabel(user);
      await findLotField();

      scanUnit(LOT_NO_2);
      expect(await screen.findByText(`${LOT_NO_2} 은(는) 이미 입고한 LOT입니다`)).toBeTruthy();

      /* 다른 번호를 거친 뒤 다시 읽어도 줄이 되살아나지 않는다. */
      scanUnit(LOT_NO);
      await waitFor(() => {
        expect(screen.queryByText(`${LOT_NO_2} 은(는) 이미 입고한 LOT입니다`)).toBeNull();
      });
      scanUnit(LOT_NO_2);
      expect(await screen.findByText(`${LOT_NO_2} 은(는) 이미 입고한 LOT입니다`)).toBeTruthy();
      expect(screen.getAllByLabelText(/실물 수량/)).toHaveLength(1);

      await pickLocation(user);
      await readyToSubmit();
      await user.click(screen.getByRole('button', { name: '입고·적치 완료' }));
      expect(await screen.findByText('입고하고 적치했습니다')).toBeTruthy();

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

      expect(screen.queryByText(`${LOT_NO} 은(는) 이미 입고한 LOT입니다`)).toBeNull();

      await pickLocation(user);
      await readyToSubmit();
      await user.click(screen.getByRole('button', { name: '입고·적치 완료' }));
      expect(await screen.findByText('입고하고 적치했습니다')).toBeTruthy();

      const receipt = seen.find(
        (each) => new URL(each.url).pathname === '/logistics/goods-receipts',
      );
      const body = (await receipt?.json()) as { lines: { lotId: number }[] };

      expect(body.lines.map((line) => line.lotId)).toEqual([8201]);
    });
  });
});
