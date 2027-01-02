import { fireEvent, act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { messages } from '@omf-mes/i18n';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { scanLikeDevice } from '../../test/scanner-keys';
import { runBackStep } from '../../patterns/back-step';
import { useWorkerSession } from '../../patterns/worker-session';
import { signal } from '../../patterns/scan-feedback';
import { OUTBOX_REJECTED_KEY } from '../../patterns/outbox';
import { HandledElsewhereNotice } from './handled-elsewhere-notice';
import { MaterialPickingScreen } from './screen';

const t = messages.materialPicking;

vi.mock('../../patterns/scan-feedback', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/scan-feedback')>()),
  signal: vi.fn(),
}));

const signals = (): string[] => vi.mocked(signal).mock.calls.map(([kind]) => kind);

const store = vi.hoisted(() => new Map<string, string>());

const held = vi.hoisted(() => ({
  key: null as string | null,
  release: null as (() => void) | null,
  failWrite: null as string | null,
}));

vi.mock('../../patterns/local-store', () => ({
  readLocal: (key: string) => {
    if (held.key !== key) {
      return Promise.resolve(store.get(key) ?? null);
    }

    return new Promise<string | null>((resolve) => {
      held.release = () => {
        held.key = null;
        resolve(store.get(key) ?? null);
      };
    });
  },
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

const page = { page: 1, size: 20, total: 1 };

const LOT_NO = '0001234500000012002607310001230007';

const WORKER_NO = '100027';

const line = (overrides: Record<string, unknown> = {}) => ({
  pickingLineId: 41,
  pickingOrderId: 7,
  lineNo: 1,
  itemId: 31,
  lotId: 4,
  locationId: 21,
  plannedQty: 200,
  pickedQty: 0,
  uomId: 9,
  statusCode: 'ASSIGNED',
  held: false,
  itemCode: 'ABC-123',
  itemName: '하우징 커버 A',
  lotNo: LOT_NO,
  locationCode: 'A-01-03',
  pickSequenceRank: 1,
  ...overrides,
});

const order = (overrides: Record<string, unknown> = {}) => ({
  pickingOrderId: 7,
  pickingOrderNo: 'PK-2026-000077',
  pickingTypeCode: 'MATERIAL',
  sourceDocumentTypeCode: 'MATERIAL_ISSUE_REQUEST',
  sourceDocumentId: 3,
  warehouseId: 11,
  statusCode: 'REGISTERED',
  ...overrides,
});

const codeValue = (code: string, nameKo: string, displayOrder: number) => ({
  code,
  codeName: code,
  nameKo,
  displayOrder,
  isActive: true,
});

const secondLine = () =>
  line({
    pickingLineId: 42,
    lineNo: 2,
    itemId: 32,
    itemCode: 'ABC-124',
    itemName: '하우징 커버 B',
    pickSequenceRank: 2,
  });

type Behaviour = 'ok' | 'offline' | 'rejected' | 'taken' | 'held';

interface Options {
  scannedLots?: Record<string, unknown>[];
  splitLot?: boolean;
  detailFails?: boolean;
  issueErrors?: { scope: string; field: string; code: string; message: string }[];
  lines?: ReturnType<typeof line>[];
  pick?: Behaviour;
  issue?: Behaviour;
  issueTypes?: unknown[];
  pickingTypes?: unknown[];
  order?: ReturnType<typeof order>;
  orders?: ReturnType<typeof order>[];
  destination?: 'ok' | 'missing' | 'offline';
  holdReasons?: unknown[];
  holdReasonsFail?: boolean;
  orderCount?: number;
  issueLines?: unknown[];
  lineLocationAlias?: string;
  stockByLot?: Record<number, number>;
  /** 서버의 대체 LOT 규칙을 흉내 낸다 — 안 집은 줄은 LOT 을 바꾸고, 집은 줄은 남은 양을 새 줄로 나눈다. */
  bagLots?: boolean;
  /** 이 약속이 풀릴 때까지 재고 조회 응답을 붙잡는다 — 자동 입력 전에 다음 봉지를 찍는 경우. */
  stockGate?: Promise<void>;
  lotGate?: { lotNo: string; until: Promise<void> };
}

const rest = (options: Options, serverPicked: Map<number, number>): StubRoute[] => [
  {
    match: (req) => new URL(req.url).pathname === '/trace/lots',
    respond: async (req) => {
      const code = new URL(req.url).searchParams.get('lotNo');
      if (options.lotGate?.lotNo === code) await options.lotGate.until;
      const target = (options.scannedLots ?? options.lines ?? [line()]).find(
        (each) => each.lotNo === code,
      );
      return jsonResponse({
        items: target ? [{ ...target, statusCode: 'NORMAL', lifecycleStatusCode: 'ACTIVE' }] : [],
        page,
      });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/inventory/balances',
    respond: async (req) => {
      await options.stockGate;
      return jsonResponse({
        items: [
          {
            lotId: Number(new URL(req.url).searchParams.get('lotId')),
            onHandQty:
              options.stockByLot?.[Number(new URL(req.url).searchParams.get('lotId'))] ?? 10000,
          },
        ],
        page,
      });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/logistics/picking-orders',
    respond: (req) => {
      const count = options.orderCount;

      if (count === undefined) {
        const items = options.orders ?? [options.order ?? order()];

        return jsonResponse({ items, page: { ...page, total: items.length } });
      }

      const query = new URL(req.url).searchParams;
      const at = Number(query.get('page') ?? '1');
      const size = Number(query.get('size') ?? '100');
      const all = Array.from({ length: count }, (each, index) =>
        order({
          pickingOrderId: 1000 + index,
          pickingOrderNo: `PK-2026-${String(index + 1).padStart(6, '0')}`,
          ...(index === 0
            ? { pickingTypeCode: 'SHIPMENT', sourceDocumentTypeCode: 'SHIPMENT_REQUEST' }
            : {}),
        }),
      );

      return jsonResponse({
        items: all.slice((at - 1) * size, at * size),
        page: { page: at, size, total: count },
      });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/logistics/picking-orders/7',
    respond: () =>
      options.detailFails
        ? jsonResponse({ errors: [] }, { status: 500 })
        : jsonResponse({
            pickingOrder: options.order ?? order(),
            lines: (options.lines ?? [line()]).map((each) => ({
              ...each,
              pickedQty: serverPicked.get(each.pickingLineId) ?? each.pickedQty,
            })),
          }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/logistics/material-issue-requests/3',
    respond: () => {
      if (options.destination === 'offline') {
        throw new TypeError('Failed to fetch');
      }

      if (options.destination === 'missing') {
        return jsonResponse({ message: 'not found' }, { status: 404 });
      }

      return jsonResponse({
        materialIssueRequest: {
          materialIssueRequestId: 3,
          issueRequestNo: 'MIR-2026-000088',
          workOrderId: 21,
          destinationLocationId: 55,
          statusCode: 'REGISTERED',
        },
        lines: [],
      });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/warehouses',
    respond: () =>
      jsonResponse({
        items: [
          {
            warehouseId: 12,
            warehouseCode: 'WH21',
            warehouseName: '생산창고',
            warehouseTypeCode: 'PRODUCTION',
            isDefect: false,
          },
        ],
        page,
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/locations/21',
    respond: () =>
      jsonResponse({
        location: {
          locationId: 21,
          warehouseId: 12,
          locationCode: 'A-01-03',
          locationName: 'A-01-03',
          aliasName: options.lineLocationAlias ?? null,
          locationLevelCode: 'CELL',
          isLeaf: true,
          systemRoleCode: null,
          hasItemRestriction: false,
          isActive: true,
        },
        editability: {},
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/locations/55',
    respond: () =>
      jsonResponse({
        location: {
          locationId: 55,
          warehouseId: 12,
          locationCode: 'L1-STG',
          locationName: '사출 1호 라인사이드',
          aliasName: null,
          locationLevelCode: 'CELL',
          isLeaf: true,
          systemRoleCode: null,
          hasItemRestriction: false,
          isActive: true,
        },
        editability: {},
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/code-values',
    respond: (req) => {
      const group = new URL(req.url).searchParams.get('codeGroupCode');

      if (group === 'PICKING_TYPE') {
        return jsonResponse({
          items: options.pickingTypes ?? [codeValue('MATERIAL', '자재 피킹', 1)],
          page,
        });
      }

      if (group === 'LOT_HOLD_REASON') {
        if (options.holdReasonsFail === true) {
          return jsonResponse({ message: '실패' }, { status: 500 });
        }

        return jsonResponse({
          items: options.holdReasons ?? [codeValue('INSPECTION_PENDING', '수입검사 대기', 1)],
          page,
        });
      }

      return jsonResponse({
        items: options.issueTypes ?? [
          codeValue('SCRAP', '폐기 출고', 1),
          codeValue('PRODUCTION', '생산 투입', 2),
        ],
        page,
      });
    },
  },
];

const respondWith = (behaviour: Behaviour, body: unknown, seen: Request[], request: Request) => {
  seen.push(request.clone());

  if (behaviour === 'offline') {
    throw new TypeError('Failed to fetch');
  }

  if (behaviour === 'taken' || behaviour === 'held') {
    return jsonResponse(
      {
        conflictCause: 'user',
        code: 'LOT_NOT_PICKABLE',
        message: '피킹할 수 없는 LOT 입니다.',
        meta: { reasonCode: behaviour === 'taken' ? 'NO_STOCK' : 'HOLD' },
      },
      { status: 409 },
    );
  }

  return behaviour === 'rejected'
    ? jsonResponse({ code: 'INVALID_STATE', message: '보류' }, { status: 400 })
    : jsonResponse(body, { status: 201 });
};

const ISSUE_NO = 'GI-20260916-0001';

const PICK_LINE = /\/lines\/(\d+):pick$/;

const SignedIn = ({ children }: { children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();

  useEffect(() => {
    if (worker === null) {
      signIn({ workerNo: WORKER_NO, workerName: '홍길동' });
    }
  }, [signIn, worker]);

  return worker === null ? null : children;
};

interface Mounted {
  asked: string[];
  picks: Request[];
  issues: Request[];
  unpicks: Request[];
  set: (next: {
    pick?: Behaviour;
    issue?: Behaviour;
    unpick?: Behaviour;
    rejectNextPicks?: number;
  }) => void;
  holdNextPick: () => void;
  releasePick: () => void;
  holdNextIssue: () => void;
  releaseIssue: () => void;
}

const mount = (options: Options = {}): Mounted => {
  const picks: Request[] = [];
  const issues: Request[] = [];
  const unpicks: Request[] = [];
  const serverPicked = new Map<number, number>();
  const current = {
    pick: options.pick ?? 'ok',
    issue: options.issue ?? 'ok',
    unpick: 'ok' as Behaviour,
    rejectNextPicks: 0,
    hold: false,
    holdIssue: false,
  };
  let release: (() => void) | null = null;
  let releaseIssue: (() => void) | null = null;

  const answerPick = async (req: Request): Promise<Response> => {
    const held = current.hold ? new Promise<void>((resolve) => (release = resolve)) : null;

    current.hold = false;

    const lineId = Number(PICK_LINE.exec(new URL(req.url).pathname)?.[1] ?? Number.NaN);
    const body = (await req.clone().json()) as {
      pickedQty: number;
      lotId: number;
      expectedPickedQty: number;
    };
    const behaviour =
      current.rejectNextPicks > 0 ? ('rejected' as Behaviour) : (current.pick as Behaviour);

    if (current.rejectNextPicks > 0) {
      current.rejectNextPicks -= 1;
    }

    if (held !== null) {
      await held;
    }

    if (behaviour === 'ok' && options.splitLot && lineId === 41 && body.lotId === 5) {
      const target = line({
        pickingLineId: 42,
        lotId: 5,
        lotNo: 'LOT-B',
        locationId: 22,
        plannedQty: 6,
        pickedQty: body.pickedQty - 4,
      });
      options.lines = [line({ plannedQty: 4, pickedQty: 4 }), target];
      return respondWith('ok', target, picks, req);
    }
    if (behaviour === 'ok' && options.bagLots) {
      const all = options.lines ?? [line()];
      const source = all.find((each) => each.pickingLineId === lineId);
      const picked = serverPicked.get(lineId) ?? source?.pickedQty ?? 0;
      const lotNo = String(
        (options.scannedLots ?? []).find((each) => each.lotId === body.lotId)?.lotNo ?? '',
      );
      if (source !== undefined && body.lotId !== source.lotId) {
        if (picked === 0) {
          const swapped = { ...source, lotId: body.lotId, lotNo, pickedQty: body.pickedQty };
          options.lines = all.map((each) => (each.pickingLineId === lineId ? swapped : each));
          serverPicked.set(lineId, body.pickedQty);
          return respondWith('ok', swapped, picks, req);
        }
        const nextId = Math.max(...all.map((each) => each.pickingLineId)) + 1;
        const split = line({
          ...source,
          pickingLineId: nextId,
          lotId: body.lotId,
          lotNo,
          plannedQty: source.plannedQty - picked,
          pickedQty: body.pickedQty - picked,
        });
        options.lines = [
          ...all.map((each) =>
            each.pickingLineId === lineId
              ? { ...each, plannedQty: picked, pickedQty: picked }
              : each,
          ),
          split,
        ];
        serverPicked.delete(lineId);
        return respondWith('ok', split, picks, req);
      }
    }
    if (behaviour === 'ok') {
      serverPicked.set(lineId, body.pickedQty);
    }

    return respondWith(behaviour, line({ pickingLineId: lineId }), picks, req);
  };

  const routes: StubRoute[] = [
    {
      match: (req) => PICK_LINE.test(new URL(req.url).pathname) && req.method === 'POST',
      respond: (req) => answerPick(req),
    },
    {
      match: (req) => new URL(req.url).pathname.endsWith(':unpick-lots') && req.method === 'POST',
      respond: (req) => respondWith(current.unpick, line(), unpicks, req),
    },
    {
      match: (req) =>
        new URL(req.url).pathname === '/logistics/goods-issues' && req.method === 'POST',
      respond: async (req) => {
        const waiting = current.holdIssue
          ? new Promise<void>((resolve) => (releaseIssue = resolve))
          : null;

        current.holdIssue = false;

        if (waiting !== null) {
          await waiting;
        }

        if (options.issueErrors !== undefined) {
          issues.push(req.clone());
          return jsonResponse({ errors: options.issueErrors }, { status: 400 });
        }
        return respondWith(
          current.issue,
          {
            goodsIssue: {
              goodsIssueId: 900,
              goodsIssueNo: ISSUE_NO,
              issueTypeCode: 'PRODUCTION',
              sourceDocumentTypeCode: 'PICKING_ORDER',
              sourceDocumentId: 1,
              sourceWarehouseId: 5,
              issuedAt: '2026-09-16T09:00:00+09:00',
              statusCode: 'POSTED',
            },
            lines: options.issueLines ?? [],
          },
          issues,
          req,
        );
      },
    },
    ...rest(options, serverPicked),
  ];

  const asked: string[] = [];
  const recording: StubRoute[] = routes.map((route) => ({
    match: (req) => {
      if (route.match(req)) {
        asked.push(req.url);
        return true;
      }

      return false;
    },
    respond: route.respond,
  }));

  renderWithProviders(
    <MemoryRouter>
      <HandledElsewhereNotice />
      <SignedIn>
        <MaterialPickingScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch: createStubFetch(recording) },
  );

  return {
    asked,
    picks,
    issues,
    unpicks,
    set: (next) => {
      Object.assign(current, next);
    },
    holdNextPick: () => {
      current.hold = true;
    },
    releasePick: () => {
      release?.();
      release = null;
    },
    holdNextIssue: () => {
      current.holdIssue = true;
    },
    releaseIssue: () => {
      releaseIssue?.();
      releaseIssue = null;
    },
  };
};

/** 스캔하면 자동 값이 먼저 들어온다(#2594) — 그 값이 들어온 뒤 지우고 넣는다. */
const typeQty = async (user: ReturnType<typeof userEvent.setup>, value: string) => {
  const field = (await screen.findByLabelText(/피킹 수량/)) as HTMLInputElement;
  // 자동 값이 들어오거나, 이미 찍은 LOT 이라 채우지 않는다는 알림이 뜰 때까지 기다린다(#2594).
  await waitFor(() =>
    expect(field.value !== '' || screen.queryByText(/이미 스캔한 자재입니다/) !== null).toBe(true),
  );
  await user.clear(field);
  await user.type(field, value);
};

const chooseOrder = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: /^PK-2026-000077 피킹 요청/ }));
  await screen.findByRole('button', { name: /ABC-123(?!.*취소)/ });
};

const backToOrders = async () => {
  for (
    let tries = 0;
    tries < 2 && screen.queryByRole('button', { name: /^PK-2026-000077 피킹 요청/ }) === null;
    tries += 1
  ) {
    act(() => {
      runBackStep();
    });
  }
  await screen.findByRole('button', { name: /^PK-2026-000077 피킹 요청/ });
};

const pickLine = async (user: ReturnType<typeof userEvent.setup>, qty: string) => {
  await user.click(screen.getByRole('button', { name: /ABC-123/ }));

  await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
  await user.keyboard('{Enter}');
  await screen.findByLabelText(/피킹 수량/);
  await typeQty(user, qty);
  await user.click(screen.getByRole('button', { name: '피킹 기록' }));
};

beforeEach(() => {
  store.clear();
  held.key = null;
  held.release = null;
  held.failWrite = null;
  vi.mocked(signal).mockClear();
});

describe('자재 출고·피킹 화면', () => {
  it('지시 목록은 줄 어디를 눌러도 그 지시를 연다', async () => {
    const user = userEvent.setup();
    mount();

    const button = await screen.findByRole('button', { name: /PK-2026-000077/ });
    const go = button.closest('tr')?.querySelector('.pick-table__go');
    expect(go).toBeTruthy();
    await user.click(go as HTMLElement);

    expect(await screen.findByRole('button', { name: /ABC-123/ })).toBeTruthy();
  });

  it('LOT 을 찍기 전에는 수량 칸과 숫자판을 세우지 않는다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await screen.findByLabelText(/LOT 번호/);

    expect(screen.queryByLabelText(/피킹 수량/)).toBeNull();
    expect(screen.queryByRole('button', { name: '7' })).toBeNull();

    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');
    await screen.findByLabelText(/피킹 수량/);

    expect(await screen.findByLabelText(/피킹 수량/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '7' })).toBeNull();

    await user.click(screen.getByLabelText(/피킹 수량/));
    expect(await screen.findByRole('button', { name: '7' })).toBeTruthy();
  });

  it('라인과 다른 LOT 을 찍으면 숫자판과 아래 여백이 함께 걷힌다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');
    await user.click(await screen.findByLabelText(/피킹 수량/));

    expect(await screen.findByRole('button', { name: '7' })).toBeTruthy();
    expect(document.querySelector('.docked-pad-open')).not.toBeNull();

    const field = screen.getByLabelText(/LOT 번호/) as HTMLInputElement;
    field.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
      field,
      '0001234500000012002607310001230099',
    );
    field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: '7' })).toBeNull();
    });
    expect(document.querySelector('.docked-pad-open')).toBeNull();
  });

  it('집으면 라인 경로로 사번과 멱등키를 실어 보낸다', async () => {
    const user = userEvent.setup();
    const sent = mount();
    await chooseOrder(user);
    await pickLine(user, '50');

    expect(await screen.findByText('피킹했습니다')).toBeTruthy();
    await waitFor(() => {
      expect(sent.picks).toHaveLength(1);
    });
    expect(sent.picks[0]?.headers.get('X-Worker-No')).toBe(WORKER_NO);
    expect(sent.picks[0]?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(await sent.picks[0]?.json()).toMatchObject({ pickedQty: 50, lotId: 4 });
    expect(signals()).toEqual(['confirm', 'confirm']);
  });

  it('오프라인에서 집으면 미확정으로 보이고 남은 요청이 준다', async () => {
    const user = userEvent.setup();
    mount({ pick: 'offline' });
    await chooseOrder(user);
    await pickLine(user, '50');

    expect(await screen.findByText('전송 대기에 저장했습니다')).toBeTruthy();
    expect(await screen.findByText('50 전송 대기 (미반영)')).toBeTruthy();
    expect(within(screen.getByRole('table')).getByText('50/200')).toBeTruthy();
    expect(signals()).toEqual(['confirm', 'warn']);
  });

  it('담아 둔 것까지 계획을 채웠으면 그 라인을 다시 피킹할 수 없다', async () => {
    const user = userEvent.setup();
    mount({ pick: 'offline' });
    await chooseOrder(user);
    await pickLine(user, '200');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /ABC-123/ }).closest('tr')).toHaveAttribute(
        'data-done',
        'true',
      );
    });
    expect(screen.getByRole('button', { name: /ABC-123/ }).hasAttribute('disabled')).toBe(true);
  });

  it('피킹이 거부되면 사유를 말하고 전송 실패한 기록으로 가는 길을 낸다', async () => {
    const user = userEvent.setup();
    mount({ pick: 'rejected' });
    await chooseOrder(user);
    await pickLine(user, '50');

    expect(await screen.findByText(/피킹을 전송하지 못했습니다$/)).toBeTruthy();
    expect(await screen.findByText('이 요청의 전송 실패 1건')).toBeTruthy();
    expect(screen.getByRole('link', { name: '전송 실패 기록 보기' })).toBeTruthy();
    expect(screen.queryByText('피킹했습니다')).toBeNull();
  });

  it('피킹이 거부되면 서버가 준 사유 문구를 그대로 보인다', async () => {
    const user = userEvent.setup();
    mount({ pick: 'rejected' });
    await chooseOrder(user);
    await pickLine(user, '50');

    expect(await screen.findByText('보류')).toBeTruthy();
    expect(screen.queryByText('전송했지만 등록되지 않았습니다.')).toBeNull();
  });

  it('보류 라인이 있으면 몇이 잠겼는지 머리에 함께 말한다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [
        line(),
        secondLine(),
        line({ pickingLineId: 43, lineNo: 3, itemId: 33, itemCode: 'ABC-125', held: true }),
      ],
    });
    await chooseOrder(user);

    expect(await screen.findByText('완료 0/3')).toBeTruthy();
    expect(screen.getByText('보류 1')).toBeTruthy();
  });

  it('보류 사유를 표시명으로 보인다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [line({ held: true, holdReasonCode: 'INSPECTION_PENDING' })],
    });
    await chooseOrder(user);

    expect(await screen.findByText(/보류 사유 수입검사 대기/)).toBeTruthy();
    expect(screen.queryByText(/INSPECTION_PENDING/)).toBeNull();
  });

  it('표시명 조회가 실패하면 표시명이 없다고 말하지 않는다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [line({ held: true, holdReasonCode: 'INSPECTION_PENDING' })],
      holdReasonsFail: true,
    });
    await chooseOrder(user);

    expect(await screen.findByText(/보류 사유를 확인하지 못했습니다/)).toBeTruthy();
    expect(screen.queryByText(/사유명 없음/)).toBeNull();
  });

  it('표시명을 못 받으면 코드를 보이되 그 사실을 함께 말한다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [line({ held: true, holdReasonCode: 'INSPECTION_PENDING' })],
      holdReasons: [],
    });
    await chooseOrder(user);

    expect(await screen.findByText(/보류 사유 INSPECTION_PENDING \(사유명 없음\)/)).toBeTruthy();
  });

  it('보류 라인이 없으면 보류를 말하지 않는다', async () => {
    const user = userEvent.setup();
    mount({ lines: [line(), secondLine()] });
    await chooseOrder(user);

    expect(await screen.findByText('완료 0/2')).toBeTruthy();
    expect(screen.queryByText(/^보류/)).toBeNull();
  });

  it('일부 출고한 줄은 피킹 중으로 표시하고 이미 출고한 양은 보이지 않는다', async () => {
    const user = userEvent.setup();
    mount({ lines: [line({ plannedQty: 400, pickedQty: 100, issuedQty: 100 })] });
    await chooseOrder(user);

    const table = await screen.findByRole('table');
    expect(table.querySelector('tr[data-picking="true"]')).not.toBeNull();
    expect(table.querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it('지시 목록 줄은 첫 품목 · 도착 창고를 한 줄로 보이고 유형은 되풀이하지 않는다', async () => {
    mount({
      orders: [
        order({
          itemCount: 3,
          leadItem: { itemId: 20, itemCode: 'RM-2210', itemName: '실리콘 패드' },
          toWarehouse: { warehouseId: 51, warehouseCode: 'WH51', warehouseName: '1라인 재공창고' },
          requestedQty: 1250,
          uomCode: 'EA',
        }),
      ],
    });

    const pick = await screen.findByRole('button', { name: /PK-2026-000077/ });
    const row = pick.closest('tr') as HTMLElement;

    expect(row.querySelector('.pick-table__no')?.textContent).toBe('1');
    expect(pick.textContent).toBe('RM-2210외 2종');
    expect(row.querySelector('.pick-table__to')?.textContent).toBe('WH51');
    expect(row).not.toHaveTextContent('자재 피킹');
  });

  it('요청 목록은 날짜가 이른 묶음부터 놓고 묶음마다 날짜와 건수를 보인다', async () => {
    mount({
      orders: [
        order({ pickingOrderId: 9, pickingOrderNo: 'PK-LATE', issueWorkDate: '2026-12-21' }),
        order({
          pickingOrderId: 8,
          pickingOrderNo: 'PK-EARLY',
          planDate: '2026-12-16',
          plannedStartAt: '2026-12-16T06:00:00+07:00',
          plannedShift: {
            shiftId: 1,
            shiftCode: 'DAY',
            shiftName: 'DAY',
            startTime: '06:00:00',
            endTime: '18:00:00',
          },
        }),
      ],
    });

    const early = await screen.findByRole('button', { name: /PK-EARLY/ });
    const late = screen.getByRole('button', { name: /PK-LATE/ });

    expect(early.compareDocumentPosition(late) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(early.closest('tbody')).toHaveTextContent('12-16 (수) DAY');
    expect(early.closest('tbody')).toHaveTextContent('1건');
    expect(late.closest('tbody')).toHaveTextContent('12-21 (월)');
    expect(early.closest('tr')?.querySelector('.pick-table__no')?.textContent).toBe('1');
    expect(late.closest('tr')?.querySelector('.pick-table__no')?.textContent).toBe('2');
  });

  it('도착 기한이 이른 요청부터 보이고 긴급과 지난 날수는 표시하지 않는다', async () => {
    const DAY_MS = 86_400_000;
    mount({
      orders: [
        order({
          pickingOrderId: 9,
          pickingOrderNo: 'PK-AHEAD',
          issueWorkDate: '2026-12-01',
          requiredAt: new Date(Date.now() + DAY_MS).toISOString(),
        }),
        order({
          pickingOrderId: 8,
          pickingOrderNo: 'PK-OVERDUE',
          urgent: true,
          requiredAt: new Date(Date.now() - 2 * DAY_MS).toISOString(),
        }),
      ],
    });

    const overdue = await screen.findByRole('button', { name: /PK-OVERDUE/ });
    const ahead = screen.getByRole('button', { name: /PK-AHEAD/ });

    expect(overdue.compareDocumentPosition(ahead) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(overdue.closest('tbody')).not.toHaveTextContent(/긴급|지남/);
  });

  it('같은 품목이 여러 LOT 에 나뉘어 있으면 카드 수량은 품목 합계로 보인다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [
        line({ plannedQty: 120, pickedQty: 120, statusCode: 'PICKED' }),
        line({ pickingLineId: 43, lineNo: 2, lotId: 5, lotNo: 'LOT-2', plannedQty: 80 }),
      ],
    });
    await chooseOrder(user);
    await user.click(await screen.findByRole('button', { name: /ABC-123/ }));

    expect(
      await within(screen.getByRole('region', { name: '지금 피킹하는 라인' })).findByText(
        '120/200',
      ),
    ).toBeTruthy();
  });

  it('서버가 새 칸을 싣지 않으면 지시 번호를 보이고 도착은 비워 둔다', async () => {
    mount();

    const pick = await screen.findByRole('button', { name: /PK-2026-000077/ });

    const row = pick.closest('tr') as HTMLElement;

    expect(pick.textContent).toBe('PK-2026-000077');
    expect(row.querySelector('.pick-table__to')?.textContent).toBe('—');
  });

  it('단위를 모르면 피킹 수량에 숫자만 보인다', async () => {
    const user = userEvent.setup();
    mount({ lines: [line({ uomId: 777, plannedQty: 200 })] });
    await chooseOrder(user);

    const header = await screen.findByRole('columnheader', { name: '피킹 수량' });
    const table = header.closest('table') as HTMLTableElement;
    const amount = table.querySelector('td.pick-table__num');

    expect(amount).toHaveTextContent(/^0\/200$/);
  });

  it.each([
    ['제품이 하나면 자재 종류 수를', ['FS-540'], 'FS-540자재 646종'],
    ['제품이 여럿이면 제품과 자재 종류 수를', ['FS-540', 'FS-541'], 'FS-540제품 2종, 자재 646종'],
  ])('생산 제품이 있는 요청은 %s 보인다', async (_, products, text) => {
    mount({
      orders: [
        order({
          itemCount: 646,
          leadItem: { itemId: 20, itemCode: 'RM-2210', itemName: '실리콘 패드' },
          demandWorkOrders: products.map((itemName, index) => ({
            workOrderId: 80 + index,
            workOrderNo: `WO-${String(index)}`,
            planDate: null,
            plannedStartAt: null,
            productionLine: null,
            item: { itemId: 90 + index, itemCode: itemName, itemName, nameVi: null },
          })),
        }),
      ],
    });

    const pick = await screen.findByRole('button', { name: /PK-2026-000077/ });

    expect(pick.textContent).toBe(text);
  });

  it('품목이 하나면 「외 n종」을 붙이지 않는다', async () => {
    mount({
      orders: [
        order({
          itemCount: 1,
          leadItem: { itemId: 20, itemCode: 'RM-2210', itemName: '실리콘 패드' },
          toWarehouse: null,
          requestedQty: null,
          uomCode: null,
        }),
      ],
    });

    const pick = await screen.findByRole('button', { name: /PK-2026-000077/ });

    expect(pick.textContent).toBe('RM-2210');
  });

  it('입고지 없이 작업지시로 바로 나가는 요청은 도착을 「작업지시」로 보인다', async () => {
    mount({
      orders: [
        order({
          itemCount: 1,
          leadItem: { itemId: 20, itemCode: 'RM-2210', itemName: '실리콘 패드' },
          toWarehouse: null,
          workOrderNo: 'WO-20261215-0002',
          requestedQty: 250,
          uomCode: 'EA',
        }),
      ],
    });

    const pick = await screen.findByRole('button', { name: /PK-2026-000077/ });
    const row = pick.closest('tr') as HTMLElement;

    expect(row.querySelector('.pick-table__to')?.textContent).toBe('W/O');
  });

  it('받을 생산라인이 있으면 도착에 창고 · 작업지시 대신 라인 이름을 보인다', async () => {
    mount({
      orders: [
        order({
          pickingOrderId: 7,
          itemCount: 1,
          leadItem: { itemId: 20, itemCode: 'RM-2210', itemName: '실리콘 패드' },
          toWarehouse: { warehouseId: 53, warehouseCode: 'S530', warehouseName: '생산창고' },
          productionLine: {
            productionLineId: 90,
            lineCode: 'OP3',
            lineName: 'SD-51x',
            nameVi: null,
          },
          requestedQty: 250,
          uomCode: 'EA',
        }),
        order({
          pickingOrderId: 8,
          pickingOrderNo: 'PK-2026-000078',
          itemCount: 1,
          leadItem: { itemId: 21, itemCode: 'RM-2211', itemName: '실리콘 캡' },
          toWarehouse: null,
          workOrderNo: 'WO-20261215-0002',
          productionLine: {
            productionLineId: 12,
            lineCode: 'INJ-07',
            lineName: '사출 7호',
            nameVi: null,
          },
          requestedQty: 100,
          uomCode: 'EA',
        }),
      ],
    });

    const toOf = async (orderNo: string) =>
      (await screen.findByRole('button', { name: new RegExp(orderNo) }))
        .closest('tr')
        ?.querySelector('.pick-table__to')?.textContent;

    expect(await toOf('PK-2026-000077')).toBe('SD-51x');
    expect(await toOf('PK-2026-000078')).toBe('사출 7호');
  });

  it('수량을 숫자판으로 넣는다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');
    await screen.findByLabelText(/피킹 수량/);

    const field = (await screen.findByLabelText(/피킹 수량/)) as HTMLInputElement;
    await waitFor(() => expect(field.value).toBe('200'));
    await user.clear(field);
    await user.click(field);
    await user.click(await screen.findByRole('button', { name: '5' }));
    await user.click(screen.getByRole('button', { name: '0' }));

    expect((screen.getByLabelText(/피킹 수량/) as HTMLInputElement).value).toBe('50');
  });

  it('유효기한이 없는 품목은 제조일을 보인다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [line({ expiryDate: null, manufacturedAt: '2026-07-31T09:00:00+09:00' })],
    });
    await chooseOrder(user);
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');

    expect(await screen.findByText(/제조 2026-07-31/)).toBeTruthy();
  });

  it('셸이 스스로 큐를 비우면 화면이 서버 값으로 갱신된다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText('50 전송 대기 (미반영)');

    sent.set({ pick: 'ok' });
    window.dispatchEvent(new Event('online'));

    await waitFor(() => {
      expect(within(screen.getByRole('table')).getByText('50/200')).toBeTruthy();
      expect(screen.queryByText('50 전송 대기 (미반영)')).toBeNull();
    });
  });

  it('목록으로 나가 있는 사이 큐가 비어도 다시 열면 서버 값을 보인다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText('50 전송 대기 (미반영)');

    await backToOrders();
    await screen.findByRole('button', { name: /PK-2026-000077/ });

    const picksOf41 = () => sent.picks.filter((each) => each.url.includes('/lines/41:pick'));
    const offlineTries = picksOf41().length;
    sent.set({ pick: 'ok' });
    window.dispatchEvent(new Event('online'));

    await waitFor(() => {
      expect(picksOf41().length).toBeGreaterThan(offlineTries);
    });

    await chooseOrder(user);

    await waitFor(() => {
      expect(within(screen.getByRole('table')).getByText('50/200')).toBeTruthy();
    });
    expect(screen.queryByText('50 전송 대기 (미반영)')).toBeNull();
  });

  it('요청 목록에 완료한 자재 수를 보이고, 목록으로 돌아오면 새로 받는다', async () => {
    const orders = [order({ itemCount: 4, pickedItemCount: 1 })];
    mount({ orders });

    expect(await screen.findByRole('img', { name: '완료 1/4' })).toHaveTextContent('1/4');

    await chooseOrder(userEvent.setup());
    orders[0] = order({ itemCount: 4, pickedItemCount: 3 });
    await backToOrders();

    expect(await screen.findByRole('img', { name: '완료 3/4' })).toBeInTheDocument();
  });

  it('보내는 도중에 집어도 그 건이 실제로 나간다', async () => {
    const user = userEvent.setup();
    const sent = mount({
      pick: 'offline',
      lines: [line(), { ...secondLine(), lotId: 5, lotNo: 'LOT-2' }],
    });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText('전송 대기에 저장했습니다');

    sent.set({ pick: 'ok' });
    sent.holdNextPick();
    window.dispatchEvent(new Event('online'));

    await user.click(screen.getByRole('button', { name: /ABC-124/ }));
    await user.type(await screen.findByLabelText(/LOT 번호/), 'LOT-2');
    await user.keyboard('{Enter}');
    await screen.findByLabelText(/피킹 수량/);
    await typeQty(user, '30');
    await user.click(screen.getByRole('button', { name: '피킹 기록' }));

    sent.releasePick();

    await waitFor(() => {
      expect(sent.picks.filter((each) => each.url.includes('/lines/42:pick'))).toHaveLength(1);
    });
  });

  it('큐를 아직 읽지 못했으면 피킹할 수 없다', async () => {
    const user = userEvent.setup();
    held.key = 'outbox';
    mount();
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');
    await screen.findByLabelText(/피킹 수량/);
    await typeQty(user, '50');

    expect(screen.getByRole('button', { name: '피킹 기록' }).hasAttribute('disabled')).toBe(true);

    held.release?.();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '피킹 기록' }).hasAttribute('disabled')).toBe(
        false,
      );
    });
  });

  it('보내는 동안 같은 단추를 다시 눌러도 한 건만 나간다', async () => {
    const user = userEvent.setup();
    const sent = mount();
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');
    await screen.findByLabelText(/피킹 수량/);
    await typeQty(user, '50');

    sent.holdNextPick();

    const button = screen.getByRole('button', { name: '피킹 기록' });

    await user.click(button);
    await user.click(button);
    await user.click(button);

    sent.releasePick();

    await screen.findByText('피킹했습니다');
    expect(sent.picks).toHaveLength(1);
  });

  it('피킹이 거부된 뒤 다시 집으면 그 건은 서버까지 간다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'rejected' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText(/피킹을 전송하지 못했습니다$/);

    expect(screen.queryByRole('button', { name: '피킹 기록' })).toBeNull();

    sent.set({ pick: 'ok' });
    await pickLine(user, '50');

    expect(await screen.findByText('피킹했습니다')).toBeTruthy();
    expect(sent.picks.filter((each) => each.url.includes('/lines/41:pick'))).toHaveLength(2);
    await waitFor(() => {
      expect(screen.queryByText('이 요청의 전송 실패 1건')).toBeNull();
    });
    expect(recorded()).toHaveLength(0);
  });

  const recorded = () =>
    JSON.parse(store.get(OUTBOX_REJECTED_KEY) ?? '[]') as {
      entry: { itemCode?: string; qtyText?: string };
    }[];

  it('다른 기기에서 먼저 처리해 거절되면 그 사실만 알리고 실패 기록에 남기지 않는다', async () => {
    const user = userEvent.setup();
    mount({ pick: 'taken' });
    await chooseOrder(user);
    await pickLine(user, '50');

    expect(await screen.findByText(t.pickDone.handledElsewhere('ABC-123'))).toBeTruthy();
    expect(screen.queryByText(t.pickDone.rejected('ABC-123'))).toBeNull();
    expect(recorded()).toHaveLength(0);
  });

  it('보류된 LOT이라 거절되면 사유를 알리고 실패 기록에 남긴다', async () => {
    const user = userEvent.setup();
    mount({ pick: 'held' });
    await chooseOrder(user);
    await pickLine(user, '50');

    expect(await screen.findByText(t.pickDone.rejected('ABC-123'))).toBeTruthy();
    expect(screen.getByText('피킹할 수 없는 LOT 입니다.')).toBeTruthy();
    expect(recorded()).toHaveLength(1);
    expect(recorded()[0]?.entry).toMatchObject({ itemCode: 'ABC-123' });
    expect(recorded()[0]?.entry.qtyText).toMatch(/^50/);
  });

  it('전송 대기에 두었던 피킹이 다른 기기에서 먼저 처리됐으면 닫을 때까지 알리고 기록에 남기지 않는다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText(t.pickDone.queued);

    sent.set({ pick: 'taken' });
    fireEvent(window, new Event('online'));

    expect(await screen.findByText(/^ABC-123 50.*이미 다른 기기에서 처리되었습니다$/)).toBeTruthy();
    expect(screen.getByText(t.waitedElsewhere.putBack)).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(t.pickDone.queued)).toBeNull());
    expect(recorded()).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: t.pickDone.close }));
    expect(screen.queryByText(t.waitedElsewhere.putBack)).toBeNull();
  });

  it('전송 대기에 둔 피킹이 연결된 뒤 전송되면 전송 대기 안내를 결과로 바꾼다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText(t.pickDone.queued);

    sent.set({ pick: 'ok' });
    fireEvent(window, new Event('online'));

    expect(await screen.findByText(t.pickDone.sent)).toBeTruthy();
    expect(screen.queryByText(t.pickDone.queued)).toBeNull();
  });

  it('전송 대기에 둔 피킹이 연결된 뒤 거부되면 전송 대기 안내를 없애고 거부를 알린다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText(t.pickDone.queued);

    sent.set({ pick: 'rejected' });
    fireEvent(window, new Event('online'));

    expect(await screen.findByText(t.pickDone.rejected('ABC-123'))).toBeTruthy();
    expect(screen.queryByText(t.pickDone.queued)).toBeNull();
  });

  it('다 나간 요청에는 모두 피킹했다는 안내를 겹쳐 보이지 않는다', async () => {
    mount({
      order: order({ statusCode: 'POSTED' }),
      lines: [line({ plannedQty: 120, pickedQty: 120 })],
    });
    await chooseOrder(userEvent.setup());

    expect(await screen.findByText(t.orders.closed)).toBeInTheDocument();
    expect(screen.queryByText(t.allIssued)).toBeNull();
    expect(screen.queryByText(t.allPicked)).toBeNull();
  });

  it('이미 출고가 끝난 요청으로 들어오면 그 사실을 알린다', async () => {
    const user = userEvent.setup();
    mount({ order: order({ statusCode: 'POSTED' }), lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);

    expect(
      await screen.findByText('이미 출고 완료된 요청입니다. 다시 출고할 수 없습니다.'),
    ).toBeTruthy();
  });

  it('내 지시 목록은 아직 출고할 수 있는 것만 묻는다', async () => {
    const sent = mount();
    await screen.findByRole('button', { name: /PK-2026-000077/ });

    const url = sent.asked.find((each) => each.includes('/logistics/picking-orders?'));

    expect(url).toBeTruthy();
    expect(new URL(url!).searchParams.get('statusCode')).toBe('REGISTERED');
  });

  it('FR-020 · US1-4 목록은 wholeLot=false(LOT 통째 지시서 밖)만 묻고 지시를 고르는 흐름은 그대로다(회귀)', async () => {
    const user = userEvent.setup();
    const sent = mount();
    const button = await screen.findByRole('button', { name: /PK-2026-000077/ });

    const url = sent.asked.find((each) => each.includes('/logistics/picking-orders?'));

    expect(url).toBeTruthy();
    expect(new URL(url!).searchParams.get('wholeLot')).toBe('false');
    expect(new URL(url!).searchParams.get('statusCode')).toBe('REGISTERED');

    expect(new URL(url!).searchParams.has('issueWaiting')).toBe(false);
    await user.click(button);
    expect(await screen.findByRole('button', { name: /ABC-123 .*피킹$/ })).toBeTruthy();
  });

  it('출하 요청에서 나온 지시는 목록에 세우지 않는다', async () => {
    mount({
      orders: [
        order(),
        order({
          pickingOrderId: 8,
          pickingOrderNo: 'PK-2026-000078',
          pickingTypeCode: 'SHIPMENT',
          sourceDocumentTypeCode: 'SHIPMENT_REQUEST',
        }),
      ],
    });

    expect(await screen.findByRole('button', { name: /PK-2026-000077/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /PK-2026-000078/ })).toBeNull();
  });

  it('목록을 담당자로 좁히지 않는다', async () => {
    const sent = mount();
    await screen.findByRole('button', { name: /PK-2026-000077/ });

    const url = sent.asked.find((each) => each.includes('/logistics/picking-orders?'));

    expect(url).toBeTruthy();
    expect(new URL(url!).searchParams.get('assignedWorkerId')).toBeNull();
  });

  it('한 쪽에 담기지 않는 지시도 끝까지 받는다', async () => {
    mount({ orderCount: 101 });

    expect(await screen.findByRole('button', { name: /PK-2026-000101/ })).toBeTruthy();
  });

  it('거른 만큼 없는 쪽을 더 묻지 않는다', async () => {
    const sent = mount({ orderCount: 101 });
    await screen.findByRole('button', { name: /PK-2026-000101/ });

    await waitFor(() => {
      expect(sent.asked.filter((each) => each.includes('/logistics/picking-orders?'))).toHaveLength(
        2,
      );
    });
  });

  it('스캔한 줄을 다시 눌러도 기록하지 않은 수량을 지우지 않는다', async () => {
    const user = userEvent.setup();
    const sent = mount();
    await chooseOrder(user);
    await user.type(await screen.findByLabelText(/LOT 번호/), `${LOT_NO}{Enter}`);
    await screen.findByLabelText(/피킹 수량/);
    await typeQty(user, '50');

    await user.click(
      within(screen.getByRole('table')).getByRole('button', { name: /ABC-123.* 피킹$/ }),
    );
    await user.click(screen.getByRole('button', { name: '피킹 기록' }));

    await screen.findByText('피킹했습니다');
    expect(sent.picks).toHaveLength(1);
  });

  it('같은 틱에 피킹을 세 번 눌러도 한 건만 나간다', async () => {
    const user = userEvent.setup();
    const sent = mount();
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');
    await screen.findByLabelText(/피킹 수량/);
    await typeQty(user, '50');

    const button = screen.getByRole('button', { name: '피킹 기록' });

    button.click();
    button.click();
    button.click();

    await screen.findByText('피킹했습니다');
    expect(sent.picks).toHaveLength(1);
  });

  it('피킹을 담지 못하면 그 사실을 말한다', async () => {
    const user = userEvent.setup();
    const sent = mount();
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');
    await screen.findByLabelText(/피킹 수량/);
    await typeQty(user, '50');

    held.failWrite = 'outbox';
    await user.click(screen.getByRole('button', { name: '피킹 기록' }));

    expect(
      await screen.findByText(
        '이 기기에 저장하지 못했습니다. 저장 공간을 확인하고 다시 시도해 주세요.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText('피킹했습니다')).toBeNull();
    expect(sent.picks).toHaveLength(0);
  });

  it('LOT 이 맞으면 수량 구획의 꼬리를 화면 안으로 들인다', async () => {
    const user = userEvent.setup();
    const pulled: { card: boolean; block: string | undefined }[] = [];
    const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');

    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: Element, options?: ScrollIntoViewOptions) {
        pulled.push({ card: this.matches('.work-card'), block: options?.block });
      },
    });

    try {
      mount();
      await chooseOrder(user);
      await user.click(screen.getByRole('button', { name: /ABC-123/ }));
      await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
      await user.keyboard('{Enter}');
      await screen.findByLabelText(/피킹 수량/);

      const entry = await waitFor(() => {
        const hit = pulled.find((each) => each.card);

        expect(hit, '수량 구획을 화면 안으로 들인다').toBeTruthy();
        return hit;
      });

      expect(entry?.block, '꼬리를 맞춘다').toBe('end');
    } finally {
      if (original === undefined) {
        delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
      } else {
        Object.defineProperty(Element.prototype, 'scrollIntoView', original);
      }
    }
  });

  it('피킹 라인 줄마다 보관 위치를 별칭으로 보이고 별칭이 없으면 위치 코드를 보인다', async () => {
    const user = userEvent.setup();
    mount({
      lineLocationAlias: 'K-42-2-07',
      lines: [line(), secondLine()].map((each, index) =>
        index === 1 ? { ...each, locationId: 22, locationCode: 'B-02-01' } : each,
      ),
    });
    await chooseOrder(user);

    const places = () =>
      [...document.querySelectorAll('.pick-table td.pick-table__place')].map((cell) =>
        cell.textContent?.replaceAll('\u2011', '-'),
      );
    await waitFor(() => {
      expect(places()).toEqual(['K-42-2-07', 'B-02-01']);
    });
  });

  it('피킹 라인은 품목 칸 밖을 눌러도 그 줄을 고른다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseOrder(user);

    const open = screen.getByRole('button', { name: /ABC-123/ });
    const qtyCell = open.closest('tr')?.querySelector('.pick-table__num');
    expect(qtyCell).toBeTruthy();
    await user.click(qtyCell as HTMLElement);

    expect(await screen.findByRole('region', { name: '지금 피킹하는 라인' })).toBeTruthy();
    expect(open.getAttribute('aria-pressed')).toBe('true');
  });

  it('줄을 고르면 카드에 피킹한 수량과 요청 수량을 보인다', async () => {
    const user = userEvent.setup();
    mount({ pick: 'offline' });
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: /ABC-123/ }));

    const card = await screen.findByRole('region', { name: '지금 피킹하는 라인' });
    expect(await within(card).findByText('0/200')).toBeTruthy();

    await pickLine(user, '50');
    await screen.findByText('50 전송 대기 (미반영)');
    await user.click(screen.getByRole('button', { name: /ABC-123/ }));

    const again = await screen.findByRole('region', { name: '지금 피킹하는 라인' });
    expect(await within(again).findByText('50/200')).toBeTruthy();
  });

  it('카드의 위치는 별칭만 보이고 별칭이 없으면 위치코드를 보인다', async () => {
    const user = userEvent.setup();
    mount({ lineLocationAlias: '사출 원료 랙 1단' });
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: /ABC-123/ }));

    const card = await screen.findByRole('region', { name: '지금 피킹하는 라인' });

    expect(await within(card).findByText('사출 원료 랙 1단')).toBeTruthy();
    expect(within(card).queryByText(/A-01-03/)).toBeNull();

    cleanup();
    mount();
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: /ABC-123/ }));

    const plain = await screen.findByRole('region', { name: '지금 피킹하는 라인' });

    expect(within(plain).getByText('A-01-03')).toBeTruthy();
  });

  it('스캔한 LOT 카드와 경고는 목록보다 위, 스캔 칸 바로 아래에 나온다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await user.type(await screen.findByLabelText(/LOT 번호/), '0001234500000012002607310001230099');
    await user.keyboard('{Enter}');

    const list = screen.getByRole('table');
    const notice = (await screen.findAllByRole('alert'))[0]!;

    expect(
      notice.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING,
      '경고가 목록 위',
    ).toBeTruthy();

    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');
    await screen.findByLabelText(/피킹 수량/);

    const card = screen.getByRole('region', { name: '지금 피킹하는 라인' });

    expect(
      card.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING,
      '카드가 목록 위',
    ).toBeTruthy();
  });
});

describe('패키징 입력(005 US6 · M-01-08)', () => {
  const BAG = { uomId: 77, uomCode: 'BAG', uomName: '봉지', count: 10, qtyPerPackage: 100 };

  const scannedLot = (overrides: Record<string, unknown> = {}) => ({
    lotId: 4,
    lotNo: LOT_NO,
    itemId: 31,
    lotTypeCode: 'MATERIAL',
    plantId: 1,
    initialQty: 1000,
    uomId: 9,
    sourceTypeCode: 'INBOUND_RECEIPT_LINE',
    sourceId: 1,
    statusCode: 'NORMAL',
    lifecycleStatusCode: 'ACTIVE',
    inboundLotId: 61,
    inboundLotNo: 'IL-261112-0001',
    package: BAG,
    ...overrides,
  });

  const mountPackaged = (lot: ReturnType<typeof scannedLot>, stock = 1000) => {
    const picks: Request[] = [];
    const stockUrls: URL[] = [];
    const serverPicked = new Map<number, number>();
    const routes: StubRoute[] = [
      {
        match: (req) => PICK_LINE.test(new URL(req.url).pathname) && req.method === 'POST',
        respond: async (req) => {
          const lineId = Number(PICK_LINE.exec(new URL(req.url).pathname)?.[1] ?? Number.NaN);
          const body = (await req.clone().json()) as {
            pickedQty: number;
            lotId: number;
            expectedPickedQty: number;
          };

          serverPicked.set(lineId, body.pickedQty);

          return respondWith('ok', line({ pickingLineId: lineId }), picks, req);
        },
      },
      {
        match: (req) =>
          new URL(req.url).pathname === '/logistics/goods-issues' && req.method === 'POST',
        respond: (req) =>
          respondWith(
            'ok',
            {
              goodsIssue: {
                goodsIssueId: 901,
                goodsIssueNo: ISSUE_NO,
                issueTypeCode: 'PRODUCTION',
                sourceDocumentTypeCode: 'PICKING_ORDER',
                sourceDocumentId: 7,
                sourceWarehouseId: 11,
                issuedAt: '2026-11-12T09:00:00+09:00',
                statusCode: 'POSTED',
              },
              lines: [],
            },
            [],
            req,
          ),
      },
      {
        match: (req) => new URL(req.url).pathname === '/trace/lots',
        respond: () => jsonResponse({ items: [lot], page }),
      },
      {
        match: (req) => new URL(req.url).pathname === '/inventory/balances',
        respond: (req) => {
          stockUrls.push(new URL(req.url));
          return jsonResponse({
            items: [
              {
                groupBy: 'LOT',
                itemId: 31,
                lotId: 4,
                ownershipTypeCode: 'OWN',
                onHandQty: stock,
                reservedQty: 0,
                pickedQty: 0,
                blockedQty: 0,
                availableQty: stock,
                uomId: 9,
              },
            ],
            page,
          });
        },
      },
      {
        match: (req) => new URL(req.url).pathname === '/mdm/uoms',
        respond: () =>
          jsonResponse({
            items: [{ uomId: 9, uomCode: 'EA', uomName: '개', isActive: true }],
            page,
          }),
      },
      ...rest({ lines: [line({ plannedQty: 400 })] }, serverPicked),
    ];

    renderWithProviders(
      <MemoryRouter>
        <SignedIn>
          <MaterialPickingScreen />
        </SignedIn>
      </MemoryRouter>,
      { fetch: createStubFetch(routes) },
    );

    return { picks, stockUrls };
  };

  const scanLot = async (user: ReturnType<typeof userEvent.setup>) => {
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');
    await screen.findByLabelText(/피킹 수량/);
  };

  it('재고가 0인 LOT 을 찍으면 칸을 비워 두고 이유를 알린다 — 「0 BAG」만 보이지 않게', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot(), 0);
    await scanLot(user);

    expect(await screen.findByText(t.bag.emptyFill.noStock(LOT_NO))).toBeTruthy();
    expect((screen.getByLabelText(/피킹 수량/) as HTMLInputElement).value).toBe('');
  });

  it('재고가 있는 LOT 을 찍으면 이유 안내 없이 자동 값이 들어온다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot());
    await scanLot(user);

    await waitFor(() =>
      expect((screen.getByLabelText(/피킹 수량/) as HTMLInputElement).value).toBe('4'),
    );
    expect(screen.queryByText(t.bag.emptyFill.noStock(LOT_NO))).toBeNull();
    expect(screen.queryByText(t.bag.emptyFill.lineDone(LOT_NO))).toBeNull();
  });

  it('자동 값을 사람이 지우면 이유 안내를 띄우지 않는다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot());
    await scanLot(user);

    const field = screen.getByLabelText(/피킹 수량/) as HTMLInputElement;
    await waitFor(() => expect(field.value).toBe('4'));
    await user.clear(field);
    expect(field.value).toBe('');
    expect(screen.queryByText(t.bag.emptyFill.noStock(LOT_NO))).toBeNull();
    expect(screen.queryByText(t.bag.emptyFill.lineDone(LOT_NO))).toBeNull();
  });

  it('G2 M-a LOT 재고는 피킹 위치(지시의 출발 창고 · 라인의 위치)만 센다 — 모든 위치를 더하지 않는다', async () => {
    const user = userEvent.setup();
    const { stockUrls } = mountPackaged(scannedLot());
    await scanLot(user);

    const lotStockUrl = () => stockUrls.find((url) => url.searchParams.has('lotId'));
    await waitFor(() => expect(lotStockUrl()).toBeDefined());
    expect(Object.fromEntries(lotStockUrl()?.searchParams ?? [])).toMatchObject({
      lotId: '4',
      groupBy: 'LOCATION',
      warehouseId: '11',
    });
  });

  it('시안 B 시작 단위 = 소포장 — 재고 「10 BAG」를 보이고 봉지로 열린다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot());
    await scanLot(user);

    expect(await screen.findByText(t.card.stock('10 BAG'))).toBeTruthy();
    expect(await screen.findByRole('button', { name: '낱개(EA)로 입력' })).toBeTruthy();
    // 스캔하면 남은 요청 4 BAG가 자동으로 들어온다(#2594).
    await waitFor(() =>
      expect((screen.getByLabelText(/피킹 수량/) as HTMLInputElement).value).toBe('4'),
    );
    const card = screen.getByRole('region', { name: '지금 피킹하는 라인' });
    expect(within(card).getByText('/4')).toBeTruthy();
    expect(within(card).getByText('BAG')).toBeTruthy();
    expect(within(card).getByText('1 BAG 100 EA')).toBeTruthy();
    expect(within(screen.getByRole('table')).getByText('4/4')).toBeTruthy();
  });

  it('시안 B − / + 로 봉지 수를 고친다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot());
    await scanLot(user);
    const field = screen.getByLabelText(/피킹 수량/) as HTMLInputElement;
    await waitFor(() => expect(field.value).toBe('4'));
    await user.clear(field);

    await user.click(await screen.findByRole('button', { name: '수량 1 증가' }));
    await user.click(screen.getByRole('button', { name: '수량 1 증가' }));
    await user.click(screen.getByRole('button', { name: '수량 1 감소' }));

    expect((screen.getByLabelText(/피킹 수량/) as HTMLInputElement).value).toBe('1');
    expect(within(screen.getByRole('table')).getByText('1/4')).toBeTruthy();
  });

  it('US6-1 「BAG」 골라 3 → 확정 전 「3/4 BAG」, 본문 300, 남은 「7 BAG (700 EA)」', async () => {
    const user = userEvent.setup();
    const { picks } = mountPackaged(scannedLot());
    await scanLot(user);

    await screen.findByRole('button', { name: '낱개(EA)로 입력' });
    await typeQty(user, '3');

    await waitFor(() => expect(within(screen.getByRole('table')).getByText('3/4')).toBeTruthy());

    await user.click(screen.getByRole('button', { name: '피킹 기록' }));

    await waitFor(() => {
      expect(picks).toHaveLength(1);
    });
    const body = (await picks[0]!.json()) as {
      pickedQty: number;
      lotId: number;
      expectedPickedQty: number;
    };
    expect(body.pickedQty).toBe(300);
    const band = (await screen.findByText('피킹했습니다')).closest('.work-result');
    expect(band?.textContent).toContain('ABC-123 3\u00a0BAG');
    expect(band?.closest('.work-card')).toBeNull();

    await user.type(screen.getByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(screen.queryByText('피킹했습니다')).toBeNull();
    });
  });

  it('US6-4 피킹을 기록하면 칸을 비우고 다시 소포장 단위로 연다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot());
    await scanLot(user);

    await screen.findByRole('button', { name: '낱개(EA)로 입력' });
    await typeQty(user, '3');
    await user.click(screen.getByRole('button', { name: '피킹 기록' }));
    await screen.findByText('피킹했습니다');

    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');

    expect(await screen.findByRole('button', { name: '낱개(EA)로 입력' })).toBeTruthy();
    // 이번에 집은 LOT 을 다시 찍으면 알리기만 하고 칸은 비워 둔다 — 더 집을 양은 손으로 넣는다(#2594).
    expect(await screen.findByText(t.bag.duplicate(LOT_NO))).toBeTruthy();
    expect((screen.getByLabelText(/피킹 수량/) as HTMLInputElement).value).toBe('');
  });

  it('US6-2 EA로 50을 피킹하면 결과도 EA로 보인다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot(), 700);
    await scanLot(user);

    await user.click(await screen.findByRole('button', { name: '낱개(EA)로 입력' }));
    expect(screen.getByRole('button', { name: 'BAG 단위로 입력' })).toBeTruthy();
    await user.type(screen.getByLabelText(/피킹 수량/), '50');

    expect(within(screen.getByRole('table')).getByText('50/400')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '피킹 기록' }));
    expect(
      (await screen.findByText('피킹했습니다')).closest('.work-result')?.textContent,
    ).toContain('ABC-123 50 EA');
  });

  it('US6-3 패키징 없는 LOT 은 단위 선택이 없고 재고에 봉지 표기도 없다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot({ package: null }), 25);
    await scanLot(user);

    expect(await screen.findByText(t.card.stock('25 EA'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: /로 입력$/ })).toBeNull();
    expect(screen.queryByText(/BAG/)).toBeNull();
  });

  it('남은 재고보다 많은 봉지는 막는다 — 남은 온전한 봉지 수 기준', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot(), 250);
    await scanLot(user);

    const field = await screen.findByLabelText(/피킹 수량/);
    await waitFor(() => expect(field).toHaveValue('2'));
    await user.clear(field);
    await user.type(field, '3');

    expect(screen.queryByText(/까지 입력할 수 있습니다/)).toBeNull();
    expect(screen.getByRole('button', { name: '피킹 기록' })).toBeDisabled();
  });

  it('LOT 재고가 한 봉지보다 적어도 BAG 칸에 숫자가 들어가고, 누른 뒤에도 수량 칸에 남는다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot(), 50);
    await scanLot(user);

    await waitFor(() => expect(screen.getByLabelText(/피킹 수량/)).toHaveValue('50'));
    await user.click(await screen.findByRole('button', { name: 'BAG 단위로 입력' }));
    const field = screen.getByLabelText(/피킹 수량/);
    await user.click(field);
    await user.click(await screen.findByRole('button', { name: '1' }));

    expect(field).toHaveValue('1');
    expect(document.activeElement).toBe(field);
  });

  it('남은 요청을 넘는 봉지는 EA 로 환산해 막는다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot());
    await scanLot(user);

    await screen.findByRole('button', { name: '낱개(EA)로 입력' });
    await typeQty(user, '5');

    expect(await screen.findByText('요청 잔량 400 EA (4 BAG)까지 입력할 수 있습니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: '피킹 기록' })).toBeDisabled();
  });

  it('US1-6 라인의 LOT 번호라도 생애가 대기면 「아직 입하되지 않은 LOT」 로 막는다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot({ lifecycleStatusCode: 'WAITING' }));
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');

    expect(await screen.findByText('아직 입하되지 않은 LOT')).toBeTruthy();
    expect(screen.queryByLabelText(/피킹 수량/)).toBeNull();
  });
});

describe('포커스가 스캔 칸에 없을 때의 스캔', () => {
  const LOT_A = 'ABC-123|200|261210|100129|0001';
  const LOT_B = '0092060200|16000|261123|100129|0001';

  const mountTwo = () =>
    mount({
      lines: [
        line({ lotNo: LOT_A }),
        line({
          pickingLineId: 42,
          lineNo: 2,
          lotId: 5,
          itemId: 32,
          itemCode: 'ABC-124',
          itemName: '하우징 커버 B',
          lotNo: LOT_B,
          pickSequenceRank: 2,
        }),
      ],
    });

  const pad = () => {
    const node = document.querySelector<HTMLElement>('.docked-pad');

    if (node === null) {
      throw new Error('숫자판이 떠 있지 않다');
    }

    return within(node);
  };

  const scanFirst = async (user: ReturnType<typeof userEvent.setup>) => {
    await chooseOrder(user);
    await user.keyboard(`${LOT_A}{Enter}`);
    const qty = (await screen.findByLabelText(/피킹 수량/)) as HTMLInputElement;
    await waitFor(() => expect(qty.value).toBe('200'));
    await user.clear(qty);
    await user.click(qty);
    await user.click(pad().getByRole('button', { name: '5' }));
    expect(qty).toHaveValue('5');

    return qty;
  };

  it('칸에 값이 있으면 다음 LOT 스캔이 앞 줄을 저장하고 새 LOT 의 줄로 넘어간다(#2594)', async () => {
    const user = userEvent.setup();
    const sent = mountTwo();
    const qty = await scanFirst(user);

    await user.click(qty);
    expect(qty).toHaveFocus();
    scanLikeDevice(LOT_B);

    await waitFor(() => expect(sent.picks).toHaveLength(1));
    expect(sent.picks[0]?.url).toContain('/lines/41:pick');
    expect(await sent.picks[0]?.clone().json()).toMatchObject({ pickedQty: 5 });
    const card = await screen.findByRole('region', { name: '지금 피킹하는 라인' });
    await waitFor(() => {
      expect(within(card).getByText('ABC-124')).toBeTruthy();
    });
    expect(screen.queryByText(/이 라인의 LOT이 아닙니다/)).toBeNull();
  });

  it('숫자판을 닫으면 스캔 칸이 포커스를 되찾는다', async () => {
    const user = userEvent.setup();
    mountTwo();
    await scanFirst(user);

    await user.click(pad().getByRole('button', { name: '닫기' }));

    expect(document.querySelector('.docked-pad')).toBeNull();
    expect(screen.getByLabelText(/LOT 번호/)).toHaveFocus();
  });

  it('피킹을 기록하면 스캔 칸이 포커스를 되찾는다', async () => {
    const user = userEvent.setup();
    mountTwo();
    await scanFirst(user);

    await user.click(pad().getByRole('button', { name: '닫기' }));
    await user.click(screen.getByRole('button', { name: '피킹 기록' }));

    await waitFor(() => {
      expect(screen.queryByLabelText(/피킹 수량/)).toBeNull();
    });
    expect(screen.getByLabelText(/LOT 번호/)).toHaveFocus();
  });

  it('단추를 누른 뒤에도 스캔이 스캔 칸으로 간다', async () => {
    const user = userEvent.setup();
    mountTwo();
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: /ABC-124/ }));
    await user.keyboard(`${LOT_B}{Enter}`);

    const card = await screen.findByRole('region', { name: '지금 피킹하는 라인' });
    expect(within(card).getByText('ABC-124')).toBeTruthy();
    await waitFor(async () => expect(await screen.findByLabelText(/피킹 수량/)).toHaveValue('200'));
  });
});

describe('동일 품목 대체 LOT', () => {
  const lotB = { lotId: 5, lotNo: 'LOT-B', itemId: 31, uomId: 9, statusCode: 'NORMAL' };
  const scanB = async (user: ReturnType<typeof userEvent.setup>, qty: string) => {
    await user.type(screen.getByLabelText(/LOT 번호/), 'LOT-B');
    await user.keyboard('{Enter}');
    await typeQty(user, qty);
    await user.click(screen.getByRole('button', { name: '피킹 기록' }));
  };
  it('A 4개 뒤 B 3개를 분할하고 후속 B 피킹은 새 라인 ID를 쓴다', async () => {
    const user = userEvent.setup();
    const sent = mount({
      lines: [line({ plannedQty: 10, pickedQty: 4 })],
      scannedLots: [lotB],
      splitLot: true,
    });
    await chooseOrder(user);
    await scanB(user, '3');
    await screen.findByText('피킹했습니다');
    expect(await sent.picks[0]?.clone().json()).toMatchObject({
      lotId: 5,
      pickedQty: 7,
      expectedPickedQty: 4,
    });
    await scanB(user, '2');
    await waitFor(() => expect(sent.picks).toHaveLength(2));
    expect(sent.picks[1]?.url).toContain('/lines/42:pick');
    expect(await sent.picks[1]?.clone().json()).toMatchObject({
      lotId: 5,
      pickedQty: 5,
      expectedPickedQty: 3,
    });
  });
  it('대체 LOT 큐가 온라인 복구로 비워지면 분할 상세를 다시 읽는다', async () => {
    const user = userEvent.setup();
    const sent = mount({
      pick: 'offline',
      lines: [line({ plannedQty: 10, pickedQty: 4 })],
      scannedLots: [lotB],
      splitLot: true,
    });
    await chooseOrder(user);
    await scanB(user, '3');
    await screen.findByText('전송 대기에 저장했습니다');
    expect(within(screen.getByRole('table')).getByText('4/10')).toBeTruthy();
    expect(screen.queryByText('7/10')).toBeNull();
    sent.set({ pick: 'ok' });
    window.dispatchEvent(new Event('online'));
    await within(screen.getByRole('table')).findByText('7/10');
  });
  it('다른 품목과 단위의 LOT은 입력을 열지 않는다', async () => {
    const user = userEvent.setup();
    const sent = mount({ scannedLots: [{ ...lotB, itemId: 99 }] });
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await user.type(screen.getByLabelText(/LOT 번호/), 'LOT-B');
    await user.keyboard('{Enter}');
    await screen.findByText('이 요청의 품목이 아닙니다');
    expect(screen.queryByLabelText(/피킹 수량/)).toBeNull();
    expect(sent.picks).toHaveLength(0);
  });
  it('전송 대기 대체 LOT은 후속 피킹을 막는다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline', scannedLots: [lotB] });
    await chooseOrder(user);
    await scanB(user, '3');
    await screen.findByText('전송 대기에 저장했습니다');
    await scanB(user, '2');
    expect(screen.getByRole('button', { name: '피킹 기록' })).toBeDisabled();
    expect(new Set(sent.picks.map((request) => request.headers.get('Idempotency-Key'))).size).toBe(
      1,
    );
    expect(sent.issues).toHaveLength(0);
  });
});

describe('소포장 확인', () => {
  const bag = (n: number, overrides: Record<string, unknown> = {}) => ({
    lotId: 100 + n,
    lotNo: `${LOT_NO}-S${String(n)}`,
    qty: 25,
    issuedQty: 0,
    splitFromLot: { lotId: 4, lotNo: LOT_NO },
    locationId: 21,
    locationCode: 'A-01-03',
    locationAliasName: null,
    ...overrides,
  });

  const holdItem = async (name: RegExp) => {
    fireEvent.pointerDown(await screen.findByRole('button', { name }), {
      button: 0,
      isPrimary: true,
    });
  };

  const bagLine = (bags: Record<string, unknown>[]) =>
    line({ plannedQty: 75, pickedQty: 75, pickedLots: bags, lotRemainingQty: 925 });

  const scanCode = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
    const field = await screen.findByLabelText(/LOT 번호/);
    await user.clear(field);
    await user.type(field, code);
    await user.keyboard('{Enter}');
  };

  it('품목을 길게 누르면 고른 LOT 만 그 LOT 의 줄에서 뺀다', async () => {
    const user = userEvent.setup();
    const whole = (n: number, overrides = {}) =>
      bag(n, { lotId: 200 + n, lotNo: `BAG-${String(n)}`, splitFromLot: null, ...overrides });
    const mounted = mount({
      lines: [
        { ...bagLine([whole(1)]), lotId: 201 },
        { ...bagLine([whole(2)]), pickingLineId: 42, lotId: 202 },
        {
          ...bagLine([whole(3, { issuedQty: 25 })]),
          pickingLineId: 43,
          lotId: 203,
          itemId: 33,
          itemCode: 'ABC-125',
        },
      ],
    });
    await user.click(await screen.findByRole('button', { name: /PK-2026-000077/ }));
    await holdItem(/ABC-123.* 피킹$/);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: t.unpick.proceed })).toBeDisabled();
    const all = within(dialog).getByRole('button', { name: new RegExp(t.unpick.chooseAll) });
    expect(all).toHaveTextContent(t.unpick.chosen(0, 2));
    await user.click(all);
    expect(all).toHaveTextContent(t.unpick.chosen(2, 2));
    await user.click(all);
    expect(within(dialog).getByRole('button', { name: t.unpick.proceed })).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: /BAG-2/ }));
    expect(all).toHaveTextContent(t.unpick.chosen(1, 2));
    expect(mounted.unpicks).toHaveLength(0);
    expect(within(dialog).getByText(t.unpick.effect('A‑01‑03'))).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole('button', { name: `${t.unpick.proceed} ${t.unpick.count(1)}` }),
    );

    await waitFor(() => expect(mounted.unpicks).toHaveLength(1));
    expect(new URL(mounted.unpicks[0]!.url).pathname).toContain('/lines/42:unpick-lots');
    expect(((await mounted.unpicks[0]!.json()) as { lotIds: number[] }).lotIds).toEqual([202]);
    expect(mounted.issues).toHaveLength(0);
  });

  it.each([
    ['모두', [], t.unpick.alreadyDone],
    ['일부', [2], t.unpick.partlyDone],
    ['하나도 안', [1, 2], '보류'],
  ])(
    '고른 소포장을 다른 작업자가 %s 취소했을 때 거부된 까닭을 맞게 알린다',
    async (_, left, message) => {
      const user = userEvent.setup();
      const whole = (n: number) =>
        bag(n, { lotId: 200 + n, lotNo: `BAG-${String(n)}`, splitFromLot: null });
      const options: Options = { lines: [{ ...bagLine([whole(1), whole(2)]), lotId: 201 }] };
      const mounted = mount(options);
      await user.click(await screen.findByRole('button', { name: /PK-2026-000077/ }));
      await holdItem(/ABC-123.* 피킹$/);
      const dialog = await screen.findByRole('dialog');
      await user.click(
        within(dialog).getByRole('button', { name: new RegExp(t.unpick.chooseAll) }),
      );
      mounted.set({ unpick: 'rejected' });
      options.lines = [{ ...bagLine(left.map(whole)), lotId: 201 }];
      await user.click(
        within(dialog).getByRole('button', { name: `${t.unpick.proceed} ${t.unpick.count(2)}` }),
      );

      expect(await screen.findByText(message)).toBeInTheDocument();
    },
  );

  it.each([
    [2, 2, null],
    [3, 1, t.lines.morePlaces(2)],
  ])('위치가 %i곳이면 정해진 줄만 보인다', async (count, names, more) => {
    const user = userEvent.setup();
    mount({
      lines: ['A-01', 'B-02', 'C-03'].slice(0, count).map((locationCode, index) =>
        line({
          pickingLineId: 41 + index,
          lineNo: 1 + index,
          lotId: 4 + index,
          locationId: 21 + index,
          locationCode,
        }),
      ),
    });
    await user.click(await screen.findByRole('button', { name: /PK-2026-000077/ }));
    const cell = (await screen.findByRole('table')).querySelector('.pick-table__at-name');

    expect(cell?.querySelectorAll(':scope > :not(small)')).toHaveLength(names);
    expect(cell?.querySelector('small')?.textContent ?? null).toBe(more);
  });

  it('짧게 누르거나 누른 채 움직이면 피킹 취소 창을 열지 않는다', async () => {
    const user = userEvent.setup();
    mount({ lines: [bagLine([bag(1)])] });
    await user.click(await screen.findByRole('button', { name: /PK-2026-000077/ }));
    const item = await screen.findByRole('button', { name: /ABC-123.* 피킹$/ });

    await user.click(item);
    fireEvent.pointerDown(item, { button: 0, isPrimary: true, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(item, { clientX: 10, clientY: 40 });
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.queryByRole('dialog')).toBeNull();

    await holdItem(/ABC-123.* 피킹$/);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('피킹 취소 창은 긴 LOT 번호를 라벨의 짧은 번호로 보이고 번호 전체를 함께 둔다', async () => {
    const user = userEvent.setup();
    const first = 'M00000120261216000105SYN0000000001';
    const split = 'M00000120261216000106SYN0000000002-S1';
    mount({
      lines: [
        {
          ...bagLine([
            bag(1, { lotNo: first, splitFromLot: null }),
            bag(2, { lotNo: split, splitFromLot: null }),
          ]),
        },
      ],
    });
    await user.click(await screen.findByRole('button', { name: /PK-2026-000077/ }));
    await holdItem(/ABC-123.* 피킹$/);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('1216-105')).toHaveAttribute('data-full-lot', first);
    expect(within(dialog).getByText('1216-106-S1')).toHaveAttribute('data-full-lot', split);
  });

  it('품목을 누른 뒤 같은 품목의 다른 줄 LOT 을 찍으면 그 LOT 의 줄에 피킹한다', async () => {
    const user = userEvent.setup();
    const mounted = mount({
      lines: [line(), line({ pickingLineId: 42, lineNo: 2, lotId: 5, lotNo: 'LOT-2' })],
    });
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await scanCode(user, 'LOT-2');
    await waitFor(async () => expect(await screen.findByLabelText(/피킹 수량/)).toHaveValue('200'));
    await user.click(screen.getByRole('button', { name: '피킹 기록' }));

    await waitFor(() => expect(mounted.picks).toHaveLength(1));
    expect(mounted.picks[0]!.url).toContain('/lines/42:pick');
  });

  it('이미 피킹한 소포장 라벨을 스캔하면 자재 출고에서 스캔하라고 알린다', async () => {
    const user = userEvent.setup();
    const mounted = mount({ lines: [bagLine([bag(1), bag(2)])] });
    await chooseOrder(user);
    expect(await screen.findByText(t.allPicked)).toBeTruthy();

    await scanCode(user, `${LOT_NO}-S1`);

    expect(await screen.findByText(t.bag.picked)).toBeTruthy();
    expect(mounted.picks).toHaveLength(0);
  });
});

describe('카드 상태 띠', () => {
  it('스캔 전에는 다음 품목만 보이고 LOT 과 안내문은 보이지 않는다', async () => {
    const user = userEvent.setup();
    mount({ lines: [line(), secondLine()] });
    await chooseOrder(user);

    const card = await screen.findByRole('region', { name: '지금 피킹하는 라인' });
    expect(within(card).queryByRole('status')).toBeNull();
    expect(card).not.toHaveTextContent(LOT_NO);
    expect(within(card).getByText('ABC-123')).toBeTruthy();
    expect(within(card).queryByRole('button', { name: '수량 1 증가' })).toBeNull();
    expect(within(card).queryByLabelText(/피킹 수량/)).toBeNull();
  });
});

describe('봉지 연속 스캔(#2594)', () => {
  const bagB = { lotId: 5, lotNo: 'LOT-B', itemId: 31, uomId: 9, statusCode: 'NORMAL' };
  const scanCode = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
    await user.type(screen.getByLabelText(/LOT 번호/), code);
    await user.keyboard('{Enter}');
  };
  const qtyField = () => screen.getByLabelText(/피킹 수량/) as HTMLInputElement;

  it('봉지를 찍으면 남은 요청과 봉지 재고 중 작은 값이 수량 칸에 들어간다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [line({ plannedQty: 30, lotNo: 'LOT-A' })],
      scannedLots: [bagB],
      stockByLot: { 5: 100 },
    });
    await chooseOrder(user);
    await scanCode(user, 'LOT-B');
    await screen.findByLabelText(/피킹 수량/);
    await waitFor(() => expect(qtyField().value).toBe('30'));
  });

  it('자동 값을 지운 뒤에는 다시 채우지 않는다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [line({ plannedQty: 30, lotNo: 'LOT-A' })],
      scannedLots: [bagB],
      stockByLot: { 5: 100 },
    });
    await chooseOrder(user);
    await scanCode(user, 'LOT-B');
    await waitFor(() => expect(qtyField().value).toBe('30'));
    await user.clear(qtyField());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(qtyField().value).toBe('');
  });

  describe('다음 봉지로 넘어가기', () => {
    const bagC = { lotId: 6, lotNo: 'LOT-C', itemId: 31, uomId: 9, statusCode: 'NORMAL' };
    const mountBags = (overrides: Options = {}) =>
      mount({
        lines: [line({ plannedQty: 300, lotNo: 'LOT-A' })],
        scannedLots: [bagB, bagC],
        stockByLot: { 5: 100, 6: 100 },
        bagLots: true,
        ...overrides,
      });
    const bodyOf = async (request: Request | undefined) =>
      (await request?.clone().json()) as { lotId: number; pickedQty: number };

    it('다음 봉지를 찍으면 앞 봉지를 자동 값으로 저장하고 새 봉지 값을 채운다', async () => {
      const user = userEvent.setup();
      const sent = mountBags();
      await chooseOrder(user);
      await scanCode(user, 'LOT-B');
      await waitFor(() => expect(qtyField().value).toBe('100'));
      await scanCode(user, 'LOT-C');
      await waitFor(() => expect(sent.picks).toHaveLength(1));
      expect(await bodyOf(sent.picks[0])).toMatchObject({ lotId: 5, pickedQty: 100 });
      await waitFor(() => expect(qtyField().value).toBe('100'));
    });

    it('고친 값으로 앞 봉지를 저장한다', async () => {
      const user = userEvent.setup();
      const sent = mountBags();
      await chooseOrder(user);
      await scanCode(user, 'LOT-B');
      await waitFor(() => expect(qtyField().value).toBe('100'));
      await user.clear(qtyField());
      await user.type(qtyField(), '80');
      await scanCode(user, 'LOT-C');
      await waitFor(() => expect(sent.picks).toHaveLength(1));
      expect(await bodyOf(sent.picks[0])).toMatchObject({ lotId: 5, pickedQty: 80 });
    });

    it('앞 봉지 수량이 남은 요청보다 많으면 저장하지 않고 앞 봉지에 머문다', async () => {
      const user = userEvent.setup();
      const sent = mountBags();
      await chooseOrder(user);
      await scanCode(user, 'LOT-B');
      await waitFor(() => expect(qtyField().value).toBe('100'));
      await user.clear(qtyField());
      await user.type(qtyField(), '999');
      await scanCode(user, 'LOT-C');
      expect(await screen.findByText(t.bag.heldBack)).toBeTruthy();
      expect(sent.picks).toHaveLength(0);
      expect(qtyField().value).toBe('999');
    });

    it('앞 봉지 저장이 거부되면 앞 봉지를 비우고 다시 스캔한 새 봉지를 받는다', async () => {
      const user = userEvent.setup();
      const sent = mountBags({ pick: 'rejected' });
      await chooseOrder(user);
      await scanCode(user, 'LOT-B');
      await waitFor(() => expect(qtyField().value).toBe('100'));
      await scanCode(user, 'LOT-C');
      expect(await screen.findByText(t.bag.dropped('LOT-C'))).toBeTruthy();
      expect(sent.picks).toHaveLength(1);
      expect(screen.queryByLabelText(/피킹 수량/)).toBeNull();

      sent.set({ pick: 'ok' });
      await scanCode(user, 'LOT-C');
      await waitFor(() => expect(qtyField().value).toBe('100'));
      await user.click(screen.getByRole('button', { name: '피킹 기록' }));
      await waitFor(() => expect(sent.picks).toHaveLength(2));
      expect(await bodyOf(sent.picks[1])).toMatchObject({ lotId: 6, pickedQty: 100 });
    });

    it('같은 봉지를 다시 찍으면 더하지 않고 알린다', async () => {
      const user = userEvent.setup();
      const sent = mountBags();
      await chooseOrder(user);
      await scanCode(user, 'LOT-B');
      await waitFor(() => expect(qtyField().value).toBe('100'));
      await scanCode(user, 'LOT-B');
      expect(await screen.findByText(t.bag.duplicate('LOT-B'))).toBeTruthy();
      expect(sent.picks).toHaveLength(0);
      await scanCode(user, 'LOT-C');
      await waitFor(() => expect(sent.picks).toHaveLength(1));
      await waitFor(() => expect(qtyField().value).toBe('100'));
      await scanCode(user, 'LOT-B');
      await waitFor(() => expect(sent.picks).toHaveLength(2));
      expect(await screen.findByText(t.bag.duplicate('LOT-B'))).toBeTruthy();
      expect(sent.picks).toHaveLength(2);
    });

    const bagD = { lotId: 7, lotNo: 'LOT-D', itemId: 31, uomId: 9, statusCode: 'NORMAL' };
    const threeBags: Options = {
      scannedLots: [bagB, bagC, bagD],
      stockByLot: { 5: 100, 6: 100, 7: 100 },
    };

    it('수량이 채워지기 전에 찍은 봉지는 기다렸다가 차례로 받는다', async () => {
      const user = userEvent.setup();
      let open = () => {};
      const stockGate = new Promise<void>((resolve) => {
        open = resolve;
      });
      const sent = mountBags({ ...threeBags, stockGate });
      await chooseOrder(user);
      await scanCode(user, 'LOT-B');
      await screen.findByText(t.scan.checking);
      expect(screen.queryByLabelText(/피킹 수량/)).toBeNull();
      expect(screen.queryByRole('button', { name: '피킹 기록' })).toBeNull();
      await scanCode(user, 'LOT-C');
      await scanCode(user, 'LOT-D');
      expect(await screen.findByText(t.bag.waiting(2))).toBeTruthy();
      expect(sent.picks).toHaveLength(0);
      open();
      await waitFor(() => expect(sent.picks).toHaveLength(2));
      expect(await bodyOf(sent.picks[0])).toMatchObject({ lotId: 5, pickedQty: 100 });
      expect(await bodyOf(sent.picks[1])).toMatchObject({
        lotId: 6,
        expectedPickedQty: 100,
        pickedQty: 200,
      });
      const card = await screen.findByRole('region', { name: '지금 피킹하는 라인' });
      await waitFor(() => expect(within(card).getAllByText(t.card.lot('LOT-D'))).toHaveLength(1));
      await waitFor(() => expect(qtyField().value).toBe('100'));
    });

    it('앞 봉지를 저장하는 동안 찍은 마지막 봉지를 잃지 않는다', async () => {
      const user = userEvent.setup();
      const sent = mountBags(threeBags);
      await chooseOrder(user);
      await scanCode(user, 'LOT-B');
      await waitFor(() => expect(qtyField().value).toBe('100'));
      sent.holdNextPick();
      await scanCode(user, 'LOT-C');
      await scanCode(user, 'LOT-D');
      expect(await screen.findByText(t.bag.waiting(1))).toBeTruthy();
      sent.releasePick();
      await waitFor(() => expect(sent.picks).toHaveLength(2));
      await waitFor(() => expect(qtyField().value).toBe('100'));
      await user.click(screen.getByRole('button', { name: '피킹 기록' }));
      await waitFor(() => expect(sent.picks).toHaveLength(3));
      const lots = await Promise.all(sent.picks.map(async (each) => (await bodyOf(each)).lotId));
      expect(lots).toEqual([5, 6, 7]);
    });

    it('앞 봉지 저장이 거부되면 기다리던 봉지를 알리고 받지 않는다', async () => {
      const user = userEvent.setup();
      const sent = mountBags({ ...threeBags, pick: 'rejected' });
      await chooseOrder(user);
      await scanCode(user, 'LOT-B');
      await waitFor(() => expect(qtyField().value).toBe('100'));
      sent.holdNextPick();
      await scanCode(user, 'LOT-C');
      await scanCode(user, 'LOT-D');
      sent.releasePick();
      expect(await screen.findByText(t.bag.dropped('LOT-C, LOT-D'))).toBeTruthy();
      expect(sent.picks).toHaveLength(1);
    });

    it('요청을 나갔다가 다시 열면 앞 스캔의 오류가 남지 않는다', async () => {
      const user = userEvent.setup();
      mountBags(threeBags);
      await chooseOrder(user);
      await scanCode(user, 'LOT-X');
      expect(await screen.findByText(t.scan.lookupFailed)).toBeTruthy();
      await backToOrders();
      await chooseOrder(user);
      expect(screen.queryByText(t.scan.lookupFailed)).toBeNull();
    });

    it('찾지 못한 봉지가 있으면 멈추고 뒤에 찍은 봉지를 알린다', async () => {
      const user = userEvent.setup();
      let open = () => {};
      const stockGate = new Promise<void>((resolve) => {
        open = resolve;
      });
      mountBags({ ...threeBags, stockGate });
      await chooseOrder(user);
      await scanCode(user, 'LOT-B');
      await screen.findByText(t.scan.checking);
      await scanCode(user, 'LOT-X');
      await scanCode(user, 'LOT-C');
      open();
      expect(await screen.findByText(t.scan.lookupFailed)).toBeTruthy();
      expect(await screen.findByText(t.bag.dropped('LOT-C'))).toBeTruthy();
      await scanCode(user, 'LOT-C');
      await waitFor(() => expect(qtyField().value).toBe('100'));
    });

    it('수량을 비운 채 다른 품목을 찍으면 그 품목의 줄로 옮긴다', async () => {
      const user = userEvent.setup();
      mountBags({
        lines: [
          line({ plannedQty: 300, lotNo: 'LOT-A' }),
          { ...secondLine(), itemId: 32, lotId: 8, lotNo: 'LOT-E' },
        ],
        scannedLots: [
          bagB,
          { lotId: 8, lotNo: 'LOT-E', itemId: 32, uomId: 9, statusCode: 'NORMAL' },
        ],
      });
      await chooseOrder(user);
      await scanCode(user, 'LOT-B');
      await waitFor(() => expect(qtyField().value).toBe('100'));
      await user.clear(qtyField());
      await scanCode(user, 'LOT-E');
      const card = await screen.findByRole('region', { name: '지금 피킹하는 라인' });
      await waitFor(() => expect(within(card).getByText('ABC-124')).toBeTruthy());
    });

    it('자동 값이 든 칸은 숫자판 첫 숫자로 바꿔 쓴다(검토 3)', async () => {
      const user = userEvent.setup();
      mountBags();
      await chooseOrder(user);
      await scanCode(user, 'LOT-B');
      await waitFor(() => expect(qtyField().value).toBe('100'));
      await user.click(qtyField());
      await user.click(await screen.findByRole('button', { name: '2' }));
      await user.click(screen.getByRole('button', { name: '5' }));
      expect(qtyField().value).toBe('25');
    });

    it('이미 저장한 봉지를 다시 찍으면 알리고 수량을 채우지 않는다(검토 4)', async () => {
      const user = userEvent.setup();
      const sent = mountBags();
      await chooseOrder(user);
      await scanCode(user, 'LOT-B');
      await waitFor(() => expect(qtyField().value).toBe('100'));
      await user.clear(qtyField());
      await user.type(qtyField(), '50');
      await scanCode(user, 'LOT-C');
      await waitFor(() => expect(sent.picks).toHaveLength(1));
      await waitFor(() => expect(qtyField().value).toBe('100'));
      await scanCode(user, 'LOT-B');
      await waitFor(() => expect(sent.picks).toHaveLength(2));
      expect(await screen.findByText(t.bag.duplicate('LOT-B'))).toBeTruthy();
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(qtyField().value).toBe('');
    });

    it('총 피킹 수량은 저장된 양과 지금 칸의 양을 더해 보인다', async () => {
      const user = userEvent.setup();
      mountBags();
      await chooseOrder(user);
      await scanCode(user, 'LOT-B');
      await waitFor(() => expect(qtyField().value).toBe('100'));
      await scanCode(user, 'LOT-C');
      await waitFor(() => expect(qtyField().value).toBe('100'));
      expect(await within(screen.getByRole('table')).findByText('200/300')).toBeTruthy();
    });

    it('저장 안 된 봉지를 두고 뒤로 가면 한 번 알리고, 다시 뒤로 가면 버린다', async () => {
      const user = userEvent.setup();
      const sent = mountBags();
      await chooseOrder(user);
      await scanCode(user, 'LOT-B');
      await waitFor(() => expect(qtyField().value).toBe('100'));
      act(() => {
        runBackStep();
      });
      expect(await screen.findByText(t.bag.unsaved)).toBeTruthy();
      expect(screen.getByLabelText(/피킹 수량/)).toBeTruthy();
      act(() => {
        runBackStep();
      });
      await waitFor(() => expect(screen.queryByLabelText(/피킹 수량/)).toBeNull());
      expect(sent.picks).toHaveLength(0);
    });

    it('다른 줄을 눌러도 저장 안 된 봉지를 먼저 알린다', async () => {
      const user = userEvent.setup();
      mountBags({
        lines: [line({ plannedQty: 300, lotNo: 'LOT-A' }), { ...secondLine(), itemId: 32 }],
      });
      await chooseOrder(user);
      await scanCode(user, 'LOT-B');
      await waitFor(() => expect(qtyField().value).toBe('100'));
      await user.click(screen.getByRole('button', { name: /ABC-124/ }));
      expect(await screen.findByText(t.bag.unsaved)).toBeTruthy();
      expect(qtyField().value).toBe('100');
      await user.click(screen.getByRole('button', { name: /ABC-124/ }));
      const card = await screen.findByRole('region', { name: '지금 피킹하는 라인' });
      await waitFor(() => expect(within(card).getByText('ABC-124')).toBeTruthy());
    });

    it('앞 봉지가 전송 대기로 가면 새 봉지는 적용되지만 피킹 기록은 막힌다', async () => {
      const user = userEvent.setup();
      mountBags({ pick: 'offline' });
      await chooseOrder(user);
      await scanCode(user, 'LOT-B');
      await waitFor(() => expect(qtyField().value).toBe('100'));
      await scanCode(user, 'LOT-C');
      await screen.findByText('전송 대기에 저장했습니다');
      await waitFor(() => expect(screen.getByRole('button', { name: '피킹 기록' })).toBeDisabled());
    });
  });
});

describe('피킹 요청 목록', () => {
  it('요청 목록은 피킹 중 표시 없이 필터로 좁힌다', async () => {
    const user = userEvent.setup();
    mount({
      orders: [order({ requestedQty: 100, uomCode: 'EA', pickedLotCount: 1 })],
      lines: [line({ pickedQty: 50, issuedQty: 30 })],
    });

    expect(await screen.findByRole('button', { name: /PK-2026-000077/ })).toBeTruthy();
    expect(screen.queryByText('피킹 중')).toBeNull();

    await user.click(screen.getByRole('button', { name: '필터' }));
    await user.type(screen.getByRole('searchbox'), '없는 품목');

    expect(screen.queryByRole('button', { name: /PK-2026-000077/ })).toBeNull();
  });

  it('「미완료」를 켜면 피킹을 모두 마친 요청이 빠지고, 요청에 다녀오거나 필터를 닫아도 켜져 있다', async () => {
    const user = userEvent.setup();
    mount({
      orders: [
        order({ itemCount: 4, pickedItemCount: 1 }),
        order({
          pickingOrderId: 8,
          pickingOrderNo: 'PK-2026-000078',
          itemCount: 2,
          pickedItemCount: 2,
        }),
      ],
    });
    const finished = () => screen.queryByRole('button', { name: /PK-2026-000078/ });
    await screen.findByRole('button', { name: /PK-2026-000077/ });
    expect(finished()).toBeTruthy();

    await user.click(screen.getByRole('button', { name: '필터' }));
    await user.click(screen.getByRole('button', { name: '미완료' }));
    expect(finished()).toBeNull();
    expect(screen.getByRole('heading', { name: '피킹 요청1' })).toBeTruthy();

    await user.type(screen.getByRole('searchbox'), '000078');
    expect(screen.getByText('검색된 품목이 없습니다')).toBeTruthy();
    await user.clear(screen.getByRole('searchbox'));

    await user.click(screen.getByRole('button', { name: '필터' }));
    expect(screen.getByRole('button', { name: '필터, 미완료' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /PK-2026-000077/ }));
    await backToOrders();
    await screen.findByRole('button', { name: /PK-2026-000077/ });
    expect(finished()).toBeNull();

    await user.click(screen.getByRole('button', { name: '필터, 미완료' }));
    await user.click(screen.getByRole('button', { name: '미완료' }));
    expect(finished()).toBeTruthy();
  });
});

describe('자재 목록 필터', () => {
  const rows = () => [
    line({ locationCode: 'A-01', plannedQty: 100 }),
    line({
      pickingLineId: 42,
      itemId: 32,
      itemCode: 'LBL-1',
      itemName: 'LABEL CAUTION',
      lotId: 5,
      lotNo: 'LOT-B',
      locationId: 22,
      locationCode: 'B-07',
    }),
    line({
      pickingLineId: 43,
      itemId: 33,
      itemCode: 'LBL-2',
      itemName: 'LABEL FS1',
      lotId: 6,
      lotNo: 'LOT-C',
      locationId: 23,
      locationCode: 'B-08',
    }),
  ];
  const itemRow = (code: string) =>
    within(screen.getByRole('table')).queryByRole('button', { name: new RegExp(code) });
  const openFilter = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: '필터' }));
    return screen.getByRole('searchbox', { name: '품목, 재고위치 검색' });
  };

  it('품목이나 재고위치로 좁히고, 자재를 골라도 걸러진 목록을 유지한다', async () => {
    const user = userEvent.setup();
    mount({ lines: rows() });
    await chooseOrder(user);

    const search = await openFilter(user);
    await user.type(search, 'label');
    expect(itemRow('ABC-123')).toBeNull();
    expect(itemRow('LBL-1')).toBeTruthy();

    await user.click(itemRow('LBL-2')!);
    expect(itemRow('LBL-1')).toBeTruthy();
    expect(itemRow('ABC-123')).toBeNull();

    await user.clear(search);
    await user.type(search, '없는 품목');
    expect(screen.getByText('검색된 품목이 없습니다')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: '필터' }));
    expect(itemRow('ABC-123')).toBeTruthy();
  });

  it('걸러진 목록에 없는 자재를 스캔하면 필터를 풀어 그 줄을 보인다', async () => {
    const user = userEvent.setup();
    mount({ lines: rows() });
    await chooseOrder(user);
    await user.type(await openFilter(user), 'label');
    expect(itemRow('ABC-123')).toBeNull();

    await user.type(screen.getByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(itemRow('ABC-123')).toBeTruthy();
    });
  });

  it('완료 단추를 누르면 완료된 자재만 보이고 필터를 닫으면 전체로 돌아온다', async () => {
    const user = userEvent.setup();
    const [first, second, third] = rows();
    mount({ lines: [first!, { ...second!, pickedQty: second!.plannedQty }, third!] });
    await chooseOrder(user);

    const search = await openFilter(user);
    const doneOnly = screen.getByRole('button', { name: '완료' });
    await user.click(doneOnly);
    expect(doneOnly).toHaveAttribute('aria-pressed', 'true');
    expect(itemRow('LBL-1')).toBeTruthy();
    expect(itemRow('LBL-2')).toBeNull();
    expect(itemRow('ABC-123')).toBeNull();

    await user.type(search, 'fs1');
    expect(screen.getByText('검색된 품목이 없습니다')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: '필터' }));
    expect(itemRow('ABC-123')).toBeTruthy();
    await openFilter(user);
    expect(screen.getByRole('button', { name: '완료' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('완료된 자재만 보는 중에 다른 자재를 스캔하면 전체 목록에서 그 줄을 보인다', async () => {
    const user = userEvent.setup();
    mount({ lines: rows() });
    await chooseOrder(user);
    await openFilter(user);
    await user.click(screen.getByRole('button', { name: '완료' }));
    expect(screen.getByText('완료된 자재가 없습니다')).toBeTruthy();

    await user.type(screen.getByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(itemRow('ABC-123')).toBeTruthy();
    });
  });
});
