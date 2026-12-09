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
import { StockTransferScreen } from './screen';

/* 기기 토큰 — 이 PDA 에 지정된 창고를 묻는 단말 번호가 여기서 나온다. 기본은 없음(창고 모름). */
const token = vi.hoisted(() => ({ value: null as string | null }));
vi.mock('../../patterns/device-token', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../patterns/device-token')>();

  return { ...original, currentDeviceToken: () => token.value ?? original.currentDeviceToken() };
});

/** 단말 번호(sub)만 든 합성 토큰. 서명은 보지 않는다. */
const tokenFor = (terminalId: number): string =>
  `x.${btoa(JSON.stringify({ sub: String(terminalId) })).replaceAll('=', '')}.y`;

const store = vi.hoisted(() => new Map<string, string>());
/** 단말 보관소가 거절하는 상황을 만든다. 담기지 못한 것을 화면이 말하는지 보기 위해서다. */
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
/** 자재 LOT 이 아닌 라벨. */
const UNKNOWN_CODE = 'NOPE-0001';
/** 스캔 칸 하나 — 자재 LOT 라벨을 받는다. 도착 위치는 받는 쪽이 정한다(QC 2026-12-09). */
const SCAN = '자재 LOT 라벨 스캔';
/** 창고마다 서버가 두는 「창고 전체」 자리. */
const wholeIdOf = (warehouseId: number) => 3900 + (warehouseId % 100);

interface Options {
  /** 이 LOT 이 보류 중이라고 답한다. */
  lotHeld?: boolean;
  /** 재고를 비워 답한다 - 옮길 것이 없는 자리다. */
  noStock?: boolean;
  /** LOT 의 생애 — 대기 · 폐기 자재 관리 LOT 을 흉내 낸다(US1-6). */
  lifecycle?: 'WAITING' | 'VOIDED';
  /** LOT 재고가 도착 창고(불량창고)에 있다고 답한다. */
  sameWarehouse?: boolean;
  /** 스캔한 위치가 LOT 이 지금 있는 위치라고 답한다. */
  sameSpot?: boolean;
  /** 스캔한 위치가 하위 위치를 둔 위치(구역)라고 답한다 — 재고를 둘 수 없다. */
  upperPlace?: boolean;
  /** 둘째 LOT 이 스캔할 위치(TO_CODE)에 이미 있다고 답한다. */
  otherLotAtPlace?: boolean;
  /** 이 PDA 에 지정된 창고. null 이면 창고 지정이 없는 PDA, 주지 않으면 단말을 묻지 않는다(창고 모름). */
  myWarehouse?: number | null;
  /** 도착 창고가 위치를 나누지 않았다고 답한다 — 구역은 「창고 전체」 · 「적치 대기」뿐이다. */
  undividedTo?: boolean;
  /** 반출됐으나 도착하지 않은 이동을 하나 답한다. */
  unfinished?: boolean;
  /** 보낸 요청을 모은다. 한 건인지는 요청 수가 아니라 멱등키가 하나인지로 잰다. */
  seen?: Request[];
  /** 조회가 어떤 축을 실었는지 보려면 응답이 아니라 요청을 봐야 한다. */
  asked?: string[];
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
          },
          {
            warehouseId: 1003,
            plantId: 1001,
            businessUnitId: 1001,
            warehouseCode: 'WH-03',
            warehouseName: '불량창고',
            isActive: true,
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
      /* 위치 코드는 모든 창고를 통틀어 유일하다 — 창고 없이 코드로 물으면 그 위치의 창고(불량창고)로 답한다. */
      const url = new URL(req.url);
      const asked = url.searchParams.get('warehouseId');
      const code = url.searchParams.get('locationCode');
      const warehouseId = asked === null ? 1003 : Number(asked);

      /* 구역 — 「창고 전체」 · 「적치 대기」, 위치를 나눈 창고면 사람이 만든 구역 하나 더. */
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

        return jsonResponse({
          items: [
            zone(
              wholeIdOf(warehouseId) - 50,
              `W${String(warehouseId)}-SYS-STAGING`,
              '적치 대기',
              'PUTAWAY_STAGING',
            ),
            zone(
              wholeIdOf(warehouseId),
              `W${String(warehouseId)}-SYS-WHOLE`,
              '창고 전체',
              'WAREHOUSE_WHOLE',
            ),
            ...(options.undividedTo === true ? [] : [zone(3004, 'R-01', '반품 구역', null)]),
          ],
          page,
        });
      }

      /* 스캔 칸 하나가 두 라벨을 받는다 — 위치가 아닌 코드(자재 LOT)는 0건. */
      if (code !== null && code !== TO_CODE) {
        return jsonResponse({ items: [], page: { ...page, total: 0 } });
      }

      return jsonResponse({
        items: [
          {
            locationId: options.sameSpot === true ? 3001 : 3005,
            warehouseId,
            locationCode: TO_CODE,
            locationName: '반품 구역 02',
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
    match: (req) => new URL(req.url).pathname === '/trace/lots',
    respond: (req) => {
      /* 물어본 번호로 답한다. 한 번호만 답하면 둘째 스캔이 같은 LOT 이 되어 줄이 하나로 남는다. */
      const lotNo = new URL(req.url).searchParams.get('lotNo') ?? LOT_NO;

      /* 위치 라벨 · 모르는 라벨은 자재 LOT 이 아니다. */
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
    respond: (req) =>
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
        ],
        page,
      }),
  },
  {
    match: (req) => /\/logistics\/stock-transfers\/\d+:arrive$/.test(new URL(req.url).pathname),
    respond: (req) => {
      options.seen?.push(req.clone());
      return jsonResponse({ stockTransferId: 7001 });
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

const mount = (options: Options = {}) => {
  token.value = options.myWarehouse === undefined ? null : tokenFor(55);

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

/** 도착 창고를 고른다 — 보내는 쪽은 창고만 고른다(QC 2026-12-09). */
const pickDestination = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('combobox', { name: '도착 창고' }));
  await user.click(await screen.findByRole('option', { name: 'WH-03 불량창고' }));
};

/*
 * 뒤로가기 단계는 화면을 그린 뒤에 걸린다. 방금 바뀐 화면에서는 한 박자 늦을 수 있어, 물음 창이 뜰 때까지
 * 뒤로가기를 다시 보낸다. 창이 이미 떠 있으면 보내지 않는다 - 그때의 뒤로가기는 창을 닫는다.
 */
const backUntilAsked = async (title: string) => {
  await waitFor(() => {
    if (screen.queryByRole('dialog', { name: title }) === null) {
      runBackStep();
    }

    expect(screen.getByRole('dialog', { name: title })).toBeTruthy();
  });
};

/** 받기 탭을 연다 — 도착이 남은 이동은 이 탭에 있다(사용자 결정 2026-12-02, 시안 A). */
const openReceive = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('tab', { name: '받기' }));
};

beforeEach(() => {
  token.value = null;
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

  it('위치 라벨을 찍어도 도착이 되지 않는다 — 자재 LOT 이 아니라고 말한다', async () => {
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, TO_CODE);

    expect(await screen.findByText('등록되지 않은 라벨입니다')).toBeTruthy();
  });

  /*
   * 전에는 자재가 있는 창고를 도착 창고로 고를 수 없어, 같은 창고 안에서 위치를 바로잡을 길이 없었다.
   */
  it('자재가 있는 창고를 도착 창고로 선택하면 도착 위치를 스캔하라고 알리고 단추가 [위치 이동]이 된다', async () => {
    const user = userEvent.setup();
    mount({ myWarehouse: 1001 });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/반출 수량/);
    await user.click(screen.getByRole('combobox', { name: '도착 창고' }));
    await user.click(await screen.findByRole('option', { name: 'WH-01 자재창고' }));

    expect(await screen.findByText('위치 라벨을 스캔해 주세요')).toBeTruthy();
    /* 위치를 스캔하기 전에는 옮길 수 없다. */
    expect(screen.getByRole('button', { name: '위치 이동 (1건)' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /^반출/ })).toBeNull();
  });

  it('스캔 칸은 하나이고, 탭은 보내기 · 받기 둘이다', async () => {
    mount({ unfinished: true });
    await screen.findByLabelText(SCAN);

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['보내기', '받기']);
    expect(screen.queryByLabelText('반출 LOT 스캔')).toBeNull();
    /* 아무것도 담지 않았으면 반출 단추는 잠겨 있다. */
    expect(screen.getByRole('combobox', { name: '도착 창고' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '반출' })).toBeDisabled();
  });

  it('자재 LOT 이 아닌 라벨은 등록되지 않은 라벨이라고 말하고 ✕ 로 닫는다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, UNKNOWN_CODE);

    expect(await screen.findByText('등록되지 않은 라벨입니다')).toBeTruthy();
    expect(screen.getByText(UNKNOWN_CODE)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '알림 닫기' }));
    expect(screen.queryByText('등록되지 않은 라벨입니다')).toBeNull();
  });

  it('자재 LOT 을 스캔하면 「품목코드 수량 반출 목록에 추가했습니다」로 알린다', async () => {
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);

    expect(await screen.findByText('ABC-123 120 EA 반출 목록에 추가했습니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: '반출 (1건)' })).toBeDisabled();
  });

  /* 재고보다 많이 내보내면 반출이 되돌아오는데, 그때 물건은 이미 옮겨진 뒤다. */
  it('담으면 수량을 재고 전량으로 채우고 같은 LOT 을 또 찍으면 회색으로 몇 번 줄인지 알린다', async () => {
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);

    /* 수량은 재고 전량으로 채워 둔다(사용자 결정 2026-11-20). */
    expect(await screen.findByText('ABC-123 120 EA 반출 목록에 추가했습니다')).toBeTruthy();
    expect(await screen.findByLabelText(/반출 수량/)).toHaveValue('120');

    scanInto(SCAN, LOT_NO);

    expect(await screen.findByText('이미 추가된 자재입니다 (No 1)')).toBeTruthy();
    expect(screen.getAllByLabelText(/반출 수량/)).toHaveLength(1);
    expect(screen.getByLabelText(/반출 수량/).closest('tr')).toHaveAttribute(
      'data-duplicate',
      'true',
    );
  });

  it('줄을 누르면 시트가 서고 [목록에서 삭제]로 뺀다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(SCAN);
    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/반출 수량/);

    await user.click(await screen.findByRole('button', { name: `ABC-123 ${LOT_NO} 열기` }));

    const sheet = await screen.findByRole('dialog', { name: '반출 LOT' });
    expect(within(sheet).getByText('하우징')).toBeTruthy();
    await user.click(within(sheet).getByRole('button', { name: '목록에서 삭제' }));

    await waitFor(() => {
      expect(screen.queryByLabelText(/반출 수량/)).toBeNull();
    });
  });

  it('재고보다 많이 내보내지 못한다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await user.type(await screen.findByLabelText(/ABC-123 · MLOT-2026-0001 반출 수량/), '121');

    expect(await screen.findByText(/재고 120 을\(를\) 넘을 수 없습니다/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /^반출/ })).toBeDisabled();
  });

  /* 결정 14 — 보류는 막지 않고 알린다. 막으면 현장이 물건을 못 옮긴다. */
  it('보류 중인 LOT 은 알리되 막지 않는다', async () => {
    const user = userEvent.setup();
    mount({ lotHeld: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    /* 수량은 재고 전량으로 채워져 온다 — 덜 옮길 때만 고친다(사용자 결정 2026-11-20). */
    await user.clear(await screen.findByLabelText(/반출 수량/));
    await user.type(screen.getByLabelText(/반출 수량/), '80');
    await pickDestination(user);

    expect(await screen.findByText('보류 중인 자재가 1건 있습니다')).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^반출/ })).not.toBeDisabled();
    });
  });

  it('옮길 재고가 없으면 그 사실을 말한다', async () => {
    mount({ noStock: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);

    expect(await screen.findByText('옮길 재고가 없는 자재입니다')).toBeTruthy();
  });

  it('G2 L16 대기 자재 관리 LOT 은 「아직 입하되지 않은 LOT」로 알리고 담지 않는다', async () => {
    mount({ lifecycle: 'WAITING', noStock: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);

    expect(await screen.findByText('아직 입하되지 않은 LOT')).toBeTruthy();
    expect(screen.queryByText('옮길 재고가 없는 자재입니다')).toBeNull();
    expect(screen.queryByLabelText(/반출 수량/)).toBeNull();
  });

  it('G2 L16 폐기 자재 관리 LOT 은 「폐기된 LOT」로 알린다', async () => {
    mount({ lifecycle: 'VOIDED', noStock: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);

    expect(await screen.findByText('폐기된 LOT')).toBeTruthy();
  });

  /*
   * 같은 창고 안은 반출 · 도착으로 나누지 않는다. 받는 쪽이 따로 없어 도착 위치까지 스캔하고 한 번에 끝낸다.
   */
  it('같은 창고 안에서는 도착 위치를 스캔해 한 번에 옮긴다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ sameWarehouse: true, myWarehouse: 1003, seen });
    await screen.findByLabelText(SCAN);

    await pickDestination(user);
    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/반출 수량/);
    expect(await screen.findByRole('button', { name: '위치 이동 (1건)' })).toBeDisabled();

    scanInto(SCAN, TO_CODE);

    expect(await screen.findByText(`${TO_CODE} 위치가 도착 위치로 선택되었습니다`)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '위치 이동 (1건)' }));

    expect(await screen.findByText('이동을 마쳤습니다')).toBeTruthy();
    expect(seen).toHaveLength(1);

    const sent = seen[0] as Request;

    expect(new URL(sent.url).pathname).toBe('/logistics/location-moves');
    expect(sent.headers.get('X-Worker-No')).toBe('100028');
    const body = (await sent.json()) as { warehouseId: number; lines: unknown[] };

    expect(body.warehouseId).toBe(1003);
    /* 줄에 품질 · 재고 상태를 싣지 않는다 — 서버가 잔고에서 읽는다(omf-mes-server#1316). 실으면 재고를 못 찾는다. */
    expect(body.lines).toEqual([
      { lotId: 8001, fromLocationId: 3001, toLocationId: 3005, qty: 120 },
    ]);
  });

  /* 도착 창고를 고르지 않았어도, 자재가 있는 창고의 위치 라벨을 스캔하면 그 창고 안 위치 이동이다. */
  it('자재를 스캔한 뒤 그 창고의 위치 라벨을 스캔하면 도착 창고와 도착 위치가 함께 정해진다', async () => {
    mount({ sameWarehouse: true, myWarehouse: 1003 });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/반출 수량/);
    scanInto(SCAN, TO_CODE);

    expect(await screen.findByRole('button', { name: '위치 이동 (1건)' })).toBeEnabled();
    expect(screen.getByRole('combobox', { name: '도착 창고' })).toHaveTextContent('WH-03 불량창고');
    expect(screen.getByText(TO_CODE)).toBeTruthy();
  });

  /*
   * 위치 이동은 이 PDA 에 지정된 창고 안에서만 한다(사용자 결정 2026-12-09) — 다른 창고 재고의 위치를 바꾸면 안 된다.
   */
  it('이 PDA 의 창고가 아닌 창고의 자재는 그 창고를 도착 창고로 선택할 수 없다', async () => {
    const user = userEvent.setup();
    mount({ myWarehouse: 1003 });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/반출 수량/);
    await user.click(screen.getByRole('combobox', { name: '도착 창고' }));

    expect(await screen.findByRole('option', { name: 'WH-01 자재창고' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('이 PDA 의 창고가 아닌 창고에서는 그 창고의 위치 라벨을 스캔해도 받지 않는다', async () => {
    mount({ sameWarehouse: true, myWarehouse: 1001 });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/반출 수량/);
    scanInto(SCAN, TO_CODE);

    expect(await screen.findByText('다른 창고의 자재는 위치를 옮길 수 없습니다')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^위치 이동/ })).toBeNull();
  });

  it('창고가 지정되지 않은 PDA 는 위치 라벨을 스캔해도 받지 않고 그렇다고 알린다', async () => {
    mount({ sameWarehouse: true, myWarehouse: null });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/반출 수량/);
    scanInto(SCAN, TO_CODE);

    expect(await screen.findByText('이 기기에는 창고가 지정되어 있지 않습니다')).toBeTruthy();
    expect(screen.queryByText('다른 창고의 자재는 위치를 옮길 수 없습니다')).toBeNull();
    expect(screen.queryByRole('button', { name: /^위치 이동/ })).toBeNull();
  });

  /* 도착 창고를 먼저 고르고 그 창고의 자재를 스캔한 경우 — 고른 뒤라 선택지로는 막지 못한다. */
  it('도착 창고를 먼저 선택한 뒤 그 창고의 자재를 스캔하면, 이 PDA 의 창고가 아닐 때 막고 그렇다고 알린다', async () => {
    const user = userEvent.setup();
    mount({ sameWarehouse: true, myWarehouse: 1001 });
    await screen.findByLabelText(SCAN);

    await pickDestination(user);
    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/반출 수량/);

    expect(await screen.findByText('다른 창고의 자재는 위치를 옮길 수 없습니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^반출/ })).toBeDisabled();
  });

  /* 다른 창고로 보낼 때는 받는 쪽이 위치를 정한다(QC 2026-12-09) — 보내는 쪽이 스캔한 위치는 받지 않는다. */
  it('다른 창고의 위치 라벨은 도착 위치로 받지 않고 그렇다고 알린다', async () => {
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/반출 수량/);
    scanInto(SCAN, TO_CODE);

    expect(await screen.findByText('다른 창고의 위치입니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^반출/ })).toBeDisabled();
  });

  it('목록의 자재가 이미 있는 위치는 도착 위치로 받지 않고 몇 번 자재인지 알린다', async () => {
    mount({ sameWarehouse: true, myWarehouse: 1003, sameSpot: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/반출 수량/);
    scanInto(SCAN, TO_CODE);

    expect(await screen.findByText('이미 이 위치에 있는 자재입니다 (No 1)')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^위치 이동/ })).toBeNull();
  });

  it('도착 위치를 정한 뒤, 이미 그 위치에 있는 자재를 스캔하면 목록에 넣지 않는다', async () => {
    mount({ sameWarehouse: true, myWarehouse: 1003, otherLotAtPlace: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/반출 수량/);
    scanInto(SCAN, TO_CODE);
    await screen.findByRole('button', { name: '위치 이동 (1건)' });

    scanInto(SCAN, OTHER_LOT_NO);

    expect(await screen.findByText('이미 도착 위치에 있는 자재입니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: '위치 이동 (1건)' })).toBeEnabled();
  });

  /* 하위 위치를 둔 위치에는 재고가 들어가지 않는다 — 서버가 되돌리기 전에 화면이 받지 않는다. */
  it('자재를 둘 수 없는 위치 라벨은 도착 위치로 받지 않는다', async () => {
    mount({ sameWarehouse: true, myWarehouse: 1003, upperPlace: true });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/반출 수량/);
    scanInto(SCAN, TO_CODE);

    expect(await screen.findByText('자재를 둘 수 없는 위치입니다')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^위치 이동/ })).toBeNull();
  });

  /*
   * 반출과 도착 사이에 그만두면 반쪽만 저장된 이동이 남는데 데이터베이스가 막지 않는다.
   * 진입에서 보이지 않으면 작업자는 같은 물건을 또 반출한다.
   */
  it('반출됐으나 도착하지 않은 이동을 받기 탭에서 보인다', async () => {
    const user = userEvent.setup();
    mount({ unfinished: true });
    await openReceive(user);

    expect(await screen.findByText('ST-2026-000001 (1건)')).toBeTruthy();
    expect(screen.getByRole('button', { name: '이어서 하기' })).toBeTruthy();
  });

  it('도착이 남은 이동이 없으면 없다고 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await openReceive(user);

    expect(await screen.findByText('도착이 남은 이동이 없습니다')).toBeTruthy();
  });

  /*
   * 축을 빼면 이미 끝난 이동까지 이어할 것으로 보인다. 작업자가 그것을 또 도착시키면
   * 서버가 되돌리는데, 그 사이 화면은 할 일이 있는 것처럼 말한다.
   */
  it('도착이 남은 이동은 아직 도착하지 않은 것만 묻는다', async () => {
    const user = userEvent.setup();
    const asked: string[] = [];
    mount({ asked, unfinished: true });
    await openReceive(user);

    await screen.findByText('ST-2026-000001 (1건)');

    expect(asked.some((url) => url.includes('inTransitOnly=true'))).toBe(true);
  });

  it('이어하면 도착만 남는다', async () => {
    const user = userEvent.setup();
    mount({ unfinished: true });
    await openReceive(user);

    await user.click(await screen.findByRole('button', { name: '이어서 하기' }));

    expect(await screen.findByRole('button', { name: '이동 완료' })).toBeTruthy();
    expect(screen.queryByLabelText(SCAN)).toBeNull();
  });

  /*
   * 반출할 때 찍는 것은 「어디로 보낼지」이고, 이어서 할 때 찍는 것은 「물건을 놓은 자리」다.
   * 한 이름으로 부르면 반출 단계에서 벌써 도착한 것으로 읽힌다.
   */
  it('도착 화면은 무엇을 옮기는 중인지 — 이동 번호 · 출발 → 도착 · 도착할 LOT 표를 보인다', async () => {
    const user = userEvent.setup();
    mount({ unfinished: true });
    await openReceive(user);

    await user.click(await screen.findByRole('button', { name: '이어서 하기' }));

    /* 전에는 도착 화면에 옮기는 것이 없었다(사용자 지시 2026-11-20). */
    expect(await screen.findByRole('region', { name: 'ST-2026-000001' })).toBeTruthy();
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

    /* 반출 단계 - 아직 가지 않았다. */
    expect(await screen.findByLabelText(SCAN)).toBeTruthy();
    expect(screen.queryByLabelText('도착 위치 스캔')).toBeNull();

    await openReceive(user);
    await user.click(await screen.findByRole('button', { name: '이어서 하기' }));

    /* 도착 단계 - 놓고 찍는다. */
    expect(await screen.findByLabelText('도착 위치 스캔')).toBeTruthy();
    expect(screen.queryByLabelText(SCAN)).toBeNull();
  });

  /*
   * 장갑을 끼고 한 손으로 조작한다. 단말 키보드는 키가 촘촘하고, 올라오면 라인 목록과 기록
   * 단추를 덮는다. 다른 열두 화면이 화면 안 숫자판을 쓴다.
   */
  it('수량 칸을 누르면 화면 숫자판이 선다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    const qty = await screen.findByLabelText(/반출 수량/);

    /* 기기 키보드를 막지 않으면 둘이 함께 떠 화면을 두 겹으로 덮는다. */
    expect(qty.getAttribute('inputmode')).toBe('none');

    await user.click(qty);

    const key = await screen.findByRole('button', { name: '7' });

    /* 목록 밖에 선다 - 줄 사이에 끼면 그 아래 줄이 화면 밖으로 밀린다. */
    expect(key.closest('.stock-transfer__line')).toBeNull();
  });

  /*
   * 옮긴 자리에 커서가 없으면 어디에 적히는지 화면이 말하지 않는다. 숫자판을 누르면 값은
   * 들어가는데 테두리는 앞 라인에 남아 있어, 잘못 적고도 모른다.
   */
  it('다음 라인으로 옮기면 포커스도 그 칸으로 간다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    const first = await screen.findByLabelText(new RegExp(`${LOT_NO} 반출 수량`));
    scanInto(SCAN, OTHER_LOT_NO);
    const second = await screen.findByLabelText(new RegExp(`${OTHER_LOT_NO} 반출 수량`));

    await user.click(first);

    await user.click(screen.getByRole('button', { name: '다음 라인' }));

    await waitFor(() => {
      expect(document.activeElement).toBe(second);
    });
  });

  /*
   * 라우터 이력에는 이 화면 하나뿐이다. 화면 안 단계를 되돌리지 않으면 이어서 하던 이동을
   * 놓치고 작업 목록까지 나가, 미완 목록에서 다시 찾아 들어와야 한다.
   */
  it('이어하던 이동에서 뒤로가기는 미완 목록으로 되돌린다', async () => {
    const user = userEvent.setup();
    mount({ unfinished: true });
    await openReceive(user);

    await user.click(await screen.findByRole('button', { name: '이어서 하기' }));
    await screen.findByRole('button', { name: '이동 완료' });

    expect(runBackStep()).toBe(true);

    /* 미완 목록으로 돌아온다 - 화면 밖으로 나가지 않는다. */
    expect(await screen.findByRole('button', { name: '이어서 하기' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '이동 완료' })).toBeNull();
  });

  /*
   * 전에는 뒤로가기 한 번에 스캔해 둔 자재가 묻지 않고 전부 비워져, 처음부터 다시 스캔해야 했다.
   */
  it('스캔해 둔 자재가 있으면 뒤로가기가 바로 비우지 않고 먼저 묻는다', async () => {
    const user = userEvent.setup();
    const discard = messages.taskFlow.discard;
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/반출 수량/);

    await backUntilAsked(discard.title);
    /* 아직 비우지 않았다. 「취소」를 누르면 그대로 남는다. */
    expect(screen.getByLabelText(/반출 수량/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: discard.cancel }));
    expect(screen.getByLabelText(/반출 수량/)).toBeTruthy();

    await backUntilAsked(discard.title);
    await user.click(screen.getByRole('button', { name: discard.proceed }));

    await waitFor(() => {
      expect(screen.queryByLabelText(/반출 수량/)).toBeNull();
    });
  });

  it('반출은 도착 창고의 「창고 전체」를 라인마다 싣는다 — 위치는 받는 쪽이 정한다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    /* 수량은 재고 전량으로 채워져 온다 — 덜 옮길 때만 고친다(사용자 결정 2026-11-20). */
    await user.clear(await screen.findByLabelText(/반출 수량/));
    await user.type(screen.getByLabelText(/반출 수량/), '80');
    await pickDestination(user);
    await user.click(screen.getByRole('button', { name: /^반출/ }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    const body = (await seen[0]?.json()) as {
      fromWarehouseId: number;
      toWarehouseId: number;
      lines: { toLocationId: number; requestedQty: number }[];
    };

    expect(body.fromWarehouseId).toBe(1001);
    expect(body.toWarehouseId).toBe(1003);
    expect(body.lines[0]?.toLocationId).toBe(wholeIdOf(1003));
    expect(body.lines[0]?.requestedQty).toBe(80);
  });

  it('위치를 나눈 창고에 도착하면 놓은 자리를 스캔해 그 위치로 받는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ unfinished: true, seen });
    await openReceive(user);
    await user.click(await screen.findByRole('button', { name: '이어서 하기' }));

    scanInto('도착 위치 스캔', TO_CODE);
    expect(await screen.findByText(`도착 위치 ${TO_CODE}`)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '이동 완료' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    const body = (await seen[0]?.json()) as { lines: { toLocationId: number }[] };
    expect(body.lines[0]?.toLocationId).toBe(3005);
  });

  it('위치를 나누지 않은 창고에 도착하면 스캔 없이 「창고 전체」로 받는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ unfinished: true, undividedTo: true, seen });
    await openReceive(user);
    await user.click(await screen.findByRole('button', { name: '이어서 하기' }));

    expect(await screen.findByText('도착 위치 창고 전체')).toBeTruthy();
    expect(screen.queryByLabelText('도착 위치 스캔')).toBeNull();
    await user.click(screen.getByRole('button', { name: '이동 완료' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    const body = (await seen[0]?.json()) as { lines: { toLocationId: number }[] };
    expect(body.lines[0]?.toLocationId).toBe(wholeIdOf(1003));
  });

  /* 반출이 서버에 닿으면 표만 비우지 않고 띠로 알린다 — 다음 스캔에서 걷힌다(omf-all-around#345). */
  it('#345 반출이 보내지면 「반출했습니다」 띠를 띄우고 다음 스캔에서 걷는다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    await screen.findByLabelText(/반출 수량/);
    await pickDestination(user);
    await user.click(screen.getByRole('button', { name: /^반출/ }));

    expect(await screen.findByText('반출했습니다')).toBeTruthy();

    scanInto(SCAN, LOT_NO);

    await waitFor(() => {
      expect(screen.queryByText('반출했습니다')).toBeNull();
    });
  });

  /*
   * 연타는 button.click() 을 연속으로 불러야 갈린다. await user.click() 세 번은 클릭 사이에
   * 다시 그리기가 끼어 결함이 있어도 통과한다. 요청 수가 아니라 멱등키가 하나인지로 잰다.
   */
  it('연타해도 한 건만 담는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ seen });
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    /* 수량은 재고 전량으로 채워져 온다 — 덜 옮길 때만 고친다(사용자 결정 2026-11-20). */
    await user.clear(await screen.findByLabelText(/반출 수량/));
    await user.type(screen.getByLabelText(/반출 수량/), '80');
    await pickDestination(user);

    const button = screen.getByRole('button', { name: /^반출/ });
    button.click();
    button.click();
    button.click();

    await waitFor(() => {
      expect(seen.length).toBeGreaterThan(0);
    });

    const keys = new Set(seen.map((each) => each.headers.get('Idempotency-Key')));

    expect(keys.size).toBe(1);
  });

  /* 담기지 못하면 적은 것이 어디에도 없다. 말하지 않으면 사람은 옮긴 줄 안다. */
  it('단말 보관소가 거절하면 기록되지 않았다고 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByLabelText(SCAN);

    scanInto(SCAN, LOT_NO);
    /* 수량은 재고 전량으로 채워져 온다 — 덜 옮길 때만 고친다(사용자 결정 2026-11-20). */
    await user.clear(await screen.findByLabelText(/반출 수량/));
    await user.type(screen.getByLabelText(/반출 수량/), '80');
    await pickDestination(user);

    held.failWrite = 'outbox';
    await user.click(screen.getByRole('button', { name: /^반출/ }));

    expect(await screen.findByText('이동을 저장하지 못했습니다')).toBeTruthy();
  });
});
