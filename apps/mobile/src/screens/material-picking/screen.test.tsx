import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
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

type Behaviour = 'ok' | 'offline' | 'rejected';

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
  set: (next: { pick?: Behaviour; issue?: Behaviour; rejectNextPicks?: number }) => void;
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
      respond: (req) => respondWith('ok', line(), unpicks, req),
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
  const field = (await screen.findByLabelText(/출고 수량/)) as HTMLInputElement;
  // 자동 값이 들어오거나, 이미 찍은 LOT 이라 채우지 않는다는 알림이 뜰 때까지 기다린다(#2594).
  await waitFor(() =>
    expect(field.value !== '' || screen.queryByText(/이미 찍은 소포장입니다/) !== null).toBe(true),
  );
  await user.clear(field);
  await user.type(field, value);
};

const chooseOrder = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: /PK-2026-000077/ }));
  await screen.findByRole('button', { name: /ABC-123(?!.*취소)/ });
};

const backToOrders = async () => {
  for (
    let tries = 0;
    tries < 2 && screen.queryByRole('button', { name: /PK-2026-000077/ }) === null;
    tries += 1
  ) {
    act(() => {
      runBackStep();
    });
  }
  await screen.findByRole('button', { name: /PK-2026-000077/ });
};

const pickLine = async (user: ReturnType<typeof userEvent.setup>, qty: string) => {
  await user.click(screen.getByRole('button', { name: /ABC-123/ }));

  await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
  await user.keyboard('{Enter}');
  await screen.findByLabelText(/출고 수량/);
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

    expect(screen.queryByLabelText(/출고 수량/)).toBeNull();
    expect(screen.queryByRole('button', { name: '7' })).toBeNull();

    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');
    await screen.findByLabelText(/출고 수량/);

    expect(await screen.findByLabelText(/출고 수량/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '7' })).toBeNull();

    await user.click(screen.getByLabelText(/출고 수량/));
    expect(await screen.findByRole('button', { name: '7' })).toBeTruthy();
  });

  it('라인과 다른 LOT 을 찍으면 숫자판과 아래 여백이 함께 걷힌다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');
    await user.click(await screen.findByLabelText(/출고 수량/));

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

  it('오프라인에 담아 둔 것만 있어도 출고를 확정할 수 있다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline', issue: 'offline' });
    await chooseOrder(user);

    expect(screen.getByRole('button', { name: '출고 확정' }).hasAttribute('disabled')).toBe(true);

    await pickLine(user, '50');
    await screen.findByText('전송 대기에 저장했습니다');

    const submit = screen.getByRole('button', { name: '출고 확정' });

    expect(submit.hasAttribute('disabled')).toBe(false);

    await user.click(submit);

    expect(await screen.findByText('출고를 전송 대기에 저장했습니다')).toBeTruthy();
    expect(sent.issues).toHaveLength(0);
  });

  it('담아 둔 만큼을 출고에 합쳐 싣는다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText('전송 대기에 저장했습니다');

    sent.set({ pick: 'ok' });
    await user.click(screen.getByRole('button', { name: '출고 확정' }));

    await waitFor(() => {
      expect(sent.issues).toHaveLength(1);
    });
    expect(await sent.issues[0]?.json()).toMatchObject({
      issueTypeCode: 'PRODUCTION',
      lines: [{ pickingLineId: 41, issueQty: 50 }],
    });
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

  it('피킹이 거부되면 딸린 출고도 함께 되돌아간다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText('전송 대기에 저장했습니다');

    sent.set({ pick: 'rejected' });
    await user.click(screen.getByRole('button', { name: '출고 확정' }));

    expect(await screen.findByText('출고를 전송하지 못했습니다')).toBeTruthy();
    expect(sent.issues).toHaveLength(0);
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

  it('일부 출고한 줄은 피킹 중으로 표시하고 이미 출고한 양을 한 줄로 보인다', async () => {
    const user = userEvent.setup();
    mount({ lines: [line({ plannedQty: 400, pickedQty: 100, issuedQty: 100 })] });
    await chooseOrder(user);

    const row = (await screen.findByText('이미 출고')).closest('tr') as HTMLElement;
    expect(row.textContent).toContain('100');
    expect(screen.getByRole('table').querySelector('tr[data-picking="true"]')).not.toBeNull();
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
    const row = pick.closest('tr') as HTMLElement;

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
    await screen.findByLabelText(/출고 수량/);

    const field = (await screen.findByLabelText(/출고 수량/)) as HTMLInputElement;
    await waitFor(() => expect(field.value).toBe('200'));
    await user.clear(field);
    await user.click(field);
    await user.click(await screen.findByRole('button', { name: '5' }));
    await user.click(screen.getByRole('button', { name: '0' }));

    expect((screen.getByLabelText(/출고 수량/) as HTMLInputElement).value).toBe('50');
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

  it('출고 유형을 묻지 않고 생산 투입으로 둔다', async () => {
    const user = userEvent.setup();
    mount({ lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '출고 확정' })).not.toBeDisabled();
    });
    expect(screen.queryByRole('combobox', { name: '출고 유형' })).toBeNull();
  });

  it('생산 투입 유형이 없으면 선택 전에는 확정을 막는다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [line({ pickedQty: 120 })],
      issueTypes: [codeValue('SCRAP', '폐기 출고', 1)],
    });
    await chooseOrder(user);

    expect(screen.getByRole('button', { name: '출고 확정' })).toBeDisabled();

    await user.click(await screen.findByRole('combobox', { name: '출고 유형' }));
    await user.click(await screen.findByRole('option', { name: '폐기 출고' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '출고 확정' })).not.toBeDisabled();
    });
  });

  it('확정한 뒤 같은 지시를 다시 열어도 출고를 두 번 담지 않는다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline', issue: 'offline' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText('전송 대기에 저장했습니다');
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText('출고를 전송 대기에 저장했습니다');

    await user.click(screen.getByRole('button', { name: '다음 요청' }));
    await chooseOrder(user);

    expect(
      await screen.findByText(
        '이 요청의 출고가 이미 전송 대기 중입니다. 연결되면 자동 전송됩니다.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: '출고 확정' }).hasAttribute('disabled')).toBe(true);
    expect(sent.issues).toHaveLength(0);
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

    sent.set({ pick: 'ok' });
    window.dispatchEvent(new Event('online'));

    await waitFor(() => {
      expect(sent.picks.filter((each) => each.url.includes('/lines/41:pick'))).toHaveLength(2);
    });

    await chooseOrder(user);

    await waitFor(() => {
      expect(within(screen.getByRole('table')).getByText('50/200')).toBeTruthy();
    });
    expect(screen.queryByText('50 전송 대기 (미반영)')).toBeNull();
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
    await screen.findByLabelText(/출고 수량/);
    await typeQty(user, '30');
    await user.click(screen.getByRole('button', { name: '피킹 기록' }));

    sent.releasePick();

    await waitFor(() => {
      expect(sent.picks.filter((each) => each.url.includes('/lines/42:pick'))).toHaveLength(1);
    });
  });

  it('지시를 다시 연 뒤 확정해도 앞서 담긴 피킹과 한 묶음이다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline', issue: 'offline' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText('전송 대기에 저장했습니다');

    await backToOrders();
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText('출고를 전송 대기에 저장했습니다');

    sent.set({ pick: 'rejected', issue: 'ok' });
    window.dispatchEvent(new Event('online'));

    await waitFor(() => {
      expect(
        sent.picks.filter((each) => each.url.includes('/lines/41:pick')).length,
      ).toBeGreaterThan(1);
    });
    expect(sent.issues).toHaveLength(0);
  });

  it('큐를 아직 읽지 못했으면 피킹할 수 없다', async () => {
    const user = userEvent.setup();
    held.key = 'outbox';
    mount();
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');
    await screen.findByLabelText(/출고 수량/);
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
    await screen.findByLabelText(/출고 수량/);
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

  it('앞 회차에서 피킹이 거부됐으면 다음 회차의 출고도 나가지 않는다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline', issue: 'ok' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText('전송 대기에 저장했습니다');

    sent.set({ pick: 'rejected' });
    sent.holdNextPick();
    window.dispatchEvent(new Event('online'));

    await user.click(screen.getByRole('button', { name: '출고 확정' }));

    sent.releasePick();

    expect(await screen.findByText('출고를 전송하지 못했습니다')).toBeTruthy();
    expect(sent.issues).toHaveLength(0);
  });

  it('피킹이 거부된 뒤 다시 집으면 그 건은 서버까지 간다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'rejected' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText(/피킹을 전송하지 못했습니다$/);

    sent.set({ pick: 'ok' });
    await user.click(screen.getByRole('button', { name: '피킹 기록' }));

    expect(await screen.findByText('피킹했습니다')).toBeTruthy();
    expect(sent.picks.filter((each) => each.url.includes('/lines/41:pick'))).toHaveLength(2);
  });

  it('계획까지 다 집어 내보냈으면 「내보낼 것이 없다」로 끝을 말한다', async () => {
    const user = userEvent.setup();
    mount({ lines: [line({ plannedQty: 120, pickedQty: 120 })] });
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText(/출고 완료$/);

    await chooseOrder(user);

    expect(await screen.findByText('이 요청에는 더 출고할 자재가 없습니다.')).toBeTruthy();
    expect(screen.queryByText(/피킹한 수량은 모두 출고했습니다/)).toBeNull();
  });

  it('온라인으로 확정한 뒤 같은 지시를 다시 열어도 같은 수량이 다시 나가지 않는다', async () => {
    const user = userEvent.setup();
    const sent = mount({ lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText(/출고 완료$/);

    await backToOrders();
    await chooseOrder(user);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: '출고 확정' }).hasAttribute('disabled')).toBe(true),
    );
    expect(sent.issues).toHaveLength(1);
  });

  it('화면을 떠났다 돌아와도 이미 내보낸 지시는 다시 내보내지 않는다', async () => {
    const user = userEvent.setup();
    const first = mount({ lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText(/출고 완료$/);

    cleanup();

    const second = mount({ lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: '출고 확정' }).hasAttribute('disabled')).toBe(true),
    );
    expect(first.issues).toHaveLength(1);
    expect(second.issues).toHaveLength(0);
  });

  it('내보낸 기록을 저장하지 못해도 결과를 말한다', async () => {
    const user = userEvent.setup();
    const sent = mount({ lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);

    held.failWrite = 'material-picking-issued';

    await user.click(screen.getByRole('button', { name: '출고 확정' }));

    expect(await screen.findByText(/출고 완료$/)).toBeTruthy();
    expect(sent.issues).toHaveLength(1);
  });

  it('출고를 확정하면 서버가 매긴 출고번호를 보인다', async () => {
    const user = userEvent.setup();
    mount({ lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: '출고 확정' }));

    await screen.findByText(/출고 완료$/);
    expect(await screen.findByText(`출고번호 ${ISSUE_NO}`)).toBeTruthy();
  });

  it('묶음으로 출고하면 bundled 를 싣는다', async () => {
    const user = userEvent.setup();
    const sent = mount({ lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: '묶음으로 출고' }));

    await screen.findByText('묶음 출고를 확정했습니다');
    expect(sent.issues).toHaveLength(1);
    expect(await sent.issues[0]?.json()).toMatchObject({
      bundled: true,
      sourceDocumentTypeCode: 'PICKING_ORDER',
      lines: [{ pickingLineId: 41, issueQty: 120 }],
    });
  });

  it('출고 확정은 bundled 를 보내지 않는다', async () => {
    const user = userEvent.setup();
    const sent = mount({ lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: '출고 확정' }));

    await screen.findByText(/출고 완료$/);
    expect(await sent.issues[0]?.json()).not.toHaveProperty('bundled');
  });

  it('피킹한 것이 없으면 묶음으로도 출고할 수 없다', async () => {
    const user = userEvent.setup();
    mount({ lines: [line({ pickedQty: 0 })] });
    await chooseOrder(user);

    expect(screen.getByRole('button', { name: '묶음으로 출고' })).toBeDisabled();
  });

  it('전송 대기로 담긴 출고에는 출고번호를 보이지 않는다', async () => {
    const user = userEvent.setup();
    mount({ lines: [line({ pickedQty: 120 })], issue: 'offline' });
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: '출고 확정' }));

    await screen.findByText('출고를 전송 대기에 저장했습니다');
    expect(screen.queryByText(new RegExp('출고번호'))).toBeNull();
  });

  const SPLIT_LOT_NO = 'SYN-MAT-A|120|261117|100330|0001-S1';
  const ORIGINAL_LOT_NO = 'SYN-MAT-A|1000|261117|100330|0001';
  const issueLine = (overrides: Record<string, unknown> = {}) => ({
    goodsIssueLineId: 1,
    goodsIssueId: 900,
    lineNo: 1,
    pickingLineId: 41,
    itemId: 31,
    lotId: 12,
    lotNo: SPLIT_LOT_NO,
    splitFromLotId: 4,
    splitFromLotNo: ORIGINAL_LOT_NO,
    issueQty: 120,
    uomId: 9,
    ...overrides,
  });

  it('Q1 · US1-1 부분 출고로 분할 LOT 이 생기면 확정 배너에 개수와 원래 LOT → 분할 LOT 번호를 보인다', async () => {
    const user = userEvent.setup();
    mount({ lines: [line({ pickedQty: 120 })], issueLines: [issueLine()] });
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: '출고 확정' }));

    expect(await screen.findByText('소포장 1개, POP 에서 라벨을 인쇄해 주세요')).toBeTruthy();
    const block = screen.getByRole('group', { name: '꺼낸 박스 → 소포장' });
    expect(within(block).getByText(SPLIT_LOT_NO)).toBeTruthy();
    expect(within(block).getByText(ORIGINAL_LOT_NO)).toBeTruthy();
    expect(within(block).getByText('ABC-123')).toBeTruthy();
    expect(screen.queryByText(/출고 QR/u)).toBeNull();
  });

  it('Q4 · US1-6 전량 출고뿐이면(분할 없음) 라벨 안내를 붙이지 않는다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [line({ pickedQty: 120 })],
      issueLines: [
        issueLine({ lotNo: LOT_NO, lotId: 4, splitFromLotId: null, splitFromLotNo: null }),
      ],
    });
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: '출고 확정' }));

    await screen.findByText(`출고번호 ${ISSUE_NO}`);
    expect(screen.queryByText(/POP 에서 라벨을 인쇄해 주세요/u)).toBeNull();
  });

  it('Q1 전송 대기로 담긴 출고는 번호 없이 「전송된 뒤 POP 에서 분할 LOT 라벨」만 말한다', async () => {
    const user = userEvent.setup();
    mount({ lines: [line({ pickedQty: 120 })], issue: 'offline' });
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: '출고 확정' }));

    await screen.findByText('출고를 전송 대기에 저장했습니다');
    expect(
      screen.getByText(
        '부분 출고한 라인은 전송 후 소포장이 생성됩니다. 전송되면 POP 에서 소포장 라벨을 인쇄해 주세요.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(SPLIT_LOT_NO)).toBeNull();
  });

  const bundleLines = () => [
    line({ pickedQty: 200 }),
    line({ pickingLineId: 43, lineNo: 2, lotId: 5, itemCode: 'BOX-2', pickedQty: 200 }),
    line({
      pickingLineId: 44,
      lineNo: 3,
      lotId: 6,
      itemId: 32,
      itemCode: 'ABC-124',
      pickedQty: 200,
    }),
  ];
  const BUNDLE_NOTE = 'POP에서 묶음 라벨 2장을 인쇄해 대차에 부착해 주세요';

  it('묶음 출고는 분할 LOT 안내 대신 품목 수만큼 묶음 라벨을 안내한다', async () => {
    const user = userEvent.setup();
    mount({ lines: bundleLines(), issueLines: [issueLine()] });
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: '묶음으로 출고' }));

    expect(await screen.findByText(BUNDLE_NOTE)).toBeTruthy();
    expect(screen.queryByText(/POP 에서 라벨을 인쇄해 주세요/u)).toBeNull();
  });

  it('분할 LOT 이 없는 묶음 출고도 묶음 라벨을 안내한다', async () => {
    const user = userEvent.setup();
    mount({ lines: bundleLines() });
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: '묶음으로 출고' }));

    expect(await screen.findByText(BUNDLE_NOTE)).toBeTruthy();
  });

  it('전송 대기로 담긴 묶음 출고는 전송 뒤 묶음 라벨을 출력하라고 안내한다', async () => {
    const user = userEvent.setup();
    mount({ lines: bundleLines(), issue: 'offline' });
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: '묶음으로 출고' }));

    await screen.findByText('출고를 전송 대기에 저장했습니다');
    expect(screen.getByText(`전송되면 ${BUNDLE_NOTE}.`)).toBeTruthy();
    expect(screen.queryByText(/POP 에서 라벨을 인쇄해 주세요/u)).toBeNull();
  });

  it('보통 출고에는 묶음 라벨을 안내하지 않는다', async () => {
    const user = userEvent.setup();
    mount({ lines: bundleLines(), issueLines: [issueLine()] });
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: '출고 확정' }));

    expect(await screen.findByText('소포장 1개, POP 에서 라벨을 인쇄해 주세요')).toBeTruthy();
    expect(screen.queryByText(/묶음 라벨/u)).toBeNull();
  });

  it('이미 전기된 지시로 들어오면 확정을 막고 그 사실을 말한다', async () => {
    const user = userEvent.setup();
    const sent = mount({
      order: order({ statusCode: 'POSTED' }),
      lines: [line({ pickedQty: 120 })],
    });
    await chooseOrder(user);

    expect(
      await screen.findByText('이미 출고 완료된 요청입니다. 다시 출고할 수 없습니다.'),
    ).toBeTruthy();

    expect(screen.getByRole('button', { name: '출고 확정' }).hasAttribute('disabled')).toBe(true);
    expect(sent.issues).toHaveLength(0);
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

    await user.click(button);
    expect(await screen.findByRole('button', { name: '출고 확정' })).toBeTruthy();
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

  it('오프라인에서 담아 둔 출고가 셸을 통해 나간 뒤에도 다시 나가지 않는다', async () => {
    const user = userEvent.setup();
    const sent = mount({ issue: 'offline', lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText('출고를 전송 대기에 저장했습니다');

    sent.set({ issue: 'ok' });
    window.dispatchEvent(new Event('online'));

    await waitFor(() => {
      expect(sent.issues).toHaveLength(2);
    });

    await user.click(screen.getByRole('button', { name: '다음 요청' }));
    await chooseOrder(user);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: '출고 확정' }).hasAttribute('disabled')).toBe(true),
    );
  });

  it('담아 둔 출고가 거부되면 다시 확정할 때 전액이 실린다', async () => {
    const user = userEvent.setup();
    const sent = mount({ issue: 'offline', lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText('출고를 전송 대기에 저장했습니다');

    sent.set({ issue: 'rejected' });
    window.dispatchEvent(new Event('online'));

    await waitFor(() => {
      expect(sent.issues).toHaveLength(2);
    });

    await user.click(screen.getByRole('button', { name: '다음 요청' }));
    await chooseOrder(user);

    sent.set({ issue: 'ok' });
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText(/출고 완료$/);

    const last = sent.issues[sent.issues.length - 1];

    expect(await last?.json()).toMatchObject({ lines: [{ issueQty: 120 }] });
  });

  it('스캔한 줄을 다시 눌러도 기록하지 않은 수량을 지우지 않는다', async () => {
    const user = userEvent.setup();
    const sent = mount();
    await chooseOrder(user);
    await user.type(await screen.findByLabelText(/LOT 번호/), `${LOT_NO}{Enter}`);
    await screen.findByLabelText(/출고 수량/);
    await typeQty(user, '50');

    await user.click(
      within(screen.getByRole('table')).getByRole('button', { name: /ABC-123.* 피킹$/ }),
    );
    await user.click(screen.getByRole('button', { name: '피킹 기록' }));

    await screen.findByText('피킹했습니다');
    expect(sent.picks).toHaveLength(1);
  });

  it('더 집어서 또 확정하면 이번에 늘어난 만큼만 나간다', async () => {
    const user = userEvent.setup();
    const sent = mount();
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText('피킹했습니다');
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText(/출고 완료$/);

    await waitFor(() => {
      expect(within(screen.getByRole('table')).getByText('50/200')).toBeTruthy();
    });

    await pickLine(user, '70');
    await screen.findByText('피킹했습니다');
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText(/출고 완료$/);

    await waitFor(() => {
      expect(sent.issues).toHaveLength(2);
    });
    expect(await sent.issues[0]?.json()).toMatchObject({ lines: [{ issueQty: 50 }] });
    expect(await sent.issues[1]?.json()).toMatchObject({ lines: [{ issueQty: 70 }] });
  });

  it('G2 5차 보내는 동안에는 「이미 전송 대기 중」을 띄우지 않는다 — 큐에 잠깐 실린 것은 지금 보내는 그 출고다', async () => {
    const user = userEvent.setup();
    const sent = mount({ lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);

    sent.holdNextIssue();
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(
      screen.queryByText('이 요청의 출고가 이미 전송 대기 중입니다. 연결되면 자동 전송됩니다.'),
    ).toBeNull();

    sent.releaseIssue();
    await screen.findByText(/출고 완료$/);
  });

  it('보내는 동안 확정을 다시 눌러도 한 건만 나간다', async () => {
    const user = userEvent.setup();
    const sent = mount({ lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);

    sent.holdNextIssue();

    const button = screen.getByRole('button', { name: '출고 확정' });

    await user.click(button);
    await user.click(button);
    await user.click(button);

    sent.releaseIssue();

    await screen.findByText(/출고 완료$/);
    expect(sent.issues).toHaveLength(1);
  });

  it('담기에 실패하면 그 사실을 말하고 내보낸 것으로 세지 않는다', async () => {
    const user = userEvent.setup();
    const sent = mount({ lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);

    held.failWrite = 'outbox';
    await user.click(screen.getByRole('button', { name: '출고 확정' }));

    expect(
      await screen.findByText(
        '이 기기에 저장하지 못했습니다. 저장 공간을 확인하고 다시 시도해 주세요.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText('이 요청에는 더 출고할 자재가 없습니다.')).toBeNull();
    expect(screen.queryByText(/피킹한 수량은 모두 출고했습니다/)).toBeNull();
    expect(screen.getByRole('button', { name: '출고 확정' }).hasAttribute('disabled')).toBe(false);
    expect(sent.issues).toHaveLength(0);
  });

  it('같은 틱에 피킹을 세 번 눌러도 한 건만 나간다', async () => {
    const user = userEvent.setup();
    const sent = mount();
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');
    await screen.findByLabelText(/출고 수량/);
    await typeQty(user, '50');

    const button = screen.getByRole('button', { name: '피킹 기록' });

    button.click();
    button.click();
    button.click();

    await screen.findByText('피킹했습니다');
    expect(sent.picks).toHaveLength(1);
  });

  it('같은 틱에 확정을 세 번 눌러도 한 건만 나간다', async () => {
    const user = userEvent.setup();
    const sent = mount({ lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);

    const button = screen.getByRole('button', { name: '출고 확정' });

    button.click();
    button.click();
    button.click();

    await screen.findByText(/출고 완료$/);
    expect(sent.issues).toHaveLength(1);
  });

  it('피킹을 담지 못하면 그 사실을 말한다', async () => {
    const user = userEvent.setup();
    const sent = mount();
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.keyboard('{Enter}');
    await screen.findByLabelText(/출고 수량/);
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

  it('출고가 나가면 지시 목록과 상세를 다시 묻는다', async () => {
    const user = userEvent.setup();
    const sent = mount({ lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);

    const listAsks = () =>
      sent.asked.filter((each) => each.includes('/logistics/picking-orders?')).length;
    const detailAsks = () =>
      sent.asked.filter((each) => each.includes('/logistics/picking-orders/7')).length;
    const listBefore = listAsks();
    const detailBefore = detailAsks();

    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText(/출고 완료$/);

    await waitFor(() => {
      expect(listAsks()).toBeGreaterThan(listBefore);
    });
    expect(detailAsks()).toBeGreaterThan(detailBefore);
  });

  it('출고가 전송 대기에 남으면 목록을 다시 묻지 않는다', async () => {
    const user = userEvent.setup();
    const sent = mount({ issue: 'offline', lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);

    const listAsks = () =>
      sent.asked.filter((each) => each.includes('/logistics/picking-orders?')).length;
    const before = listAsks();

    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText('출고를 전송 대기에 저장했습니다');

    expect(listAsks()).toBe(before);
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
      await screen.findByLabelText(/출고 수량/);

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
    await screen.findByLabelText(/출고 수량/);

    const card = screen.getByRole('region', { name: '지금 피킹하는 라인' });

    expect(
      card.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING,
      '카드가 목록 위',
    ).toBeTruthy();
  });

  it('보낼 출고 유형이 없으면 그 사실을 말한다', async () => {
    const user = userEvent.setup();
    mount({ issueTypes: [], lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);

    expect(
      await screen.findByText('선택할 수 있는 출고 유형이 없습니다. 관리자에게 문의해 주세요.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: '출고 확정' }).hasAttribute('disabled')).toBe(true);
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
    await screen.findByLabelText(/출고 수량/);
  };

  it('재고가 0인 LOT 을 찍으면 칸을 비워 두고 이유를 알린다 — 「0 BAG」만 보이지 않게', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot(), 0);
    await scanLot(user);

    expect(await screen.findByText(t.bag.emptyFill.noStock(LOT_NO))).toBeTruthy();
    expect((screen.getByLabelText(/출고 수량/) as HTMLInputElement).value).toBe('');
  });

  it('재고가 있는 LOT 을 찍으면 이유 안내 없이 자동 값이 들어온다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot());
    await scanLot(user);

    await waitFor(() =>
      expect((screen.getByLabelText(/출고 수량/) as HTMLInputElement).value).toBe('4'),
    );
    expect(screen.queryByText(t.bag.emptyFill.noStock(LOT_NO))).toBeNull();
    expect(screen.queryByText(t.bag.emptyFill.lineDone(LOT_NO))).toBeNull();
  });

  it('자동 값을 사람이 지우면 이유 안내를 띄우지 않는다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot());
    await scanLot(user);

    const field = screen.getByLabelText(/출고 수량/) as HTMLInputElement;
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

    await waitFor(() => expect(stockUrls.length).toBeGreaterThan(0));
    expect(Object.fromEntries(stockUrls.at(-1)?.searchParams ?? [])).toMatchObject({
      lotId: '4',
      groupBy: 'LOCATION',
      warehouseId: '11',
    });
  });

  it('시안 B 시작 단위 = 소포장 — 재고 「10 BAG」를 보이고 봉지로 열린다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot());
    await scanLot(user);

    expect(await screen.findByText('10 BAG')).toBeTruthy();
    expect(await screen.findByRole('button', { name: '낱개(EA)로 입력' })).toBeTruthy();
    // 스캔하면 남은 요청 4 BAG가 자동으로 들어온다(#2594).
    await waitFor(() =>
      expect((screen.getByLabelText(/출고 수량/) as HTMLInputElement).value).toBe('4'),
    );
    const card = screen.getByRole('region', { name: '지금 피킹하는 라인' });
    expect(within(card).getByText('4/4')).toBeTruthy();
    expect(within(card).getByText('BAG')).toBeTruthy();
    expect(within(card).getByText('1 BAG 100 EA')).toBeTruthy();
    expect(within(screen.getByRole('table')).getByText('4/4')).toBeTruthy();
  });

  it('시안 B − / + 로 봉지 수를 고친다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot());
    await scanLot(user);
    const field = screen.getByLabelText(/출고 수량/) as HTMLInputElement;
    await waitFor(() => expect(field.value).toBe('4'));
    await user.clear(field);

    await user.click(await screen.findByRole('button', { name: '수량 1 증가' }));
    await user.click(screen.getByRole('button', { name: '수량 1 증가' }));
    await user.click(screen.getByRole('button', { name: '수량 1 감소' }));

    expect((screen.getByLabelText(/출고 수량/) as HTMLInputElement).value).toBe('1');
    expect(
      within(screen.getByRole('region', { name: '지금 피킹하는 라인' })).getByText('1/4'),
    ).toBeTruthy();
  });

  it('US6-1 「BAG」 골라 3 → 확정 전 「3/4 BAG」, 본문 300, 남은 「7 BAG (700 EA)」', async () => {
    const user = userEvent.setup();
    const { picks } = mountPackaged(scannedLot());
    await scanLot(user);

    await screen.findByRole('button', { name: '낱개(EA)로 입력' });
    await typeQty(user, '3');

    await waitFor(() =>
      expect(
        within(screen.getByRole('region', { name: '지금 피킹하는 라인' })).getByText('3/4'),
      ).toBeTruthy(),
    );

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
    expect((screen.getByLabelText(/출고 수량/) as HTMLInputElement).value).toBe('');
  });

  it('US6-2 EA로 50을 피킹하면 결과도 EA로 보인다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot(), 700);
    await scanLot(user);

    await user.click(await screen.findByRole('button', { name: '낱개(EA)로 입력' }));
    expect(screen.getByRole('button', { name: 'BAG 단위로 입력' })).toBeTruthy();
    await user.type(screen.getByLabelText(/출고 수량/), '50');

    expect(
      within(screen.getByRole('region', { name: '지금 피킹하는 라인' })).getByText('50/400'),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '피킹 기록' }));
    expect(
      (await screen.findByText('피킹했습니다')).closest('.work-result')?.textContent,
    ).toContain('ABC-123 50 EA');
  });

  it('US6-3 패키징 없는 LOT 은 단위 선택이 없고 재고에 봉지 표기도 없다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot({ package: null }), 25);
    await scanLot(user);

    expect(await screen.findByText('25 EA')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /로 입력$/ })).toBeNull();
    expect(screen.queryByText(/BAG/)).toBeNull();
  });

  it('남은 재고보다 많은 봉지는 막는다 — 남은 온전한 봉지 수 기준', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot(), 250);
    await scanLot(user);

    const field = await screen.findByLabelText(/출고 수량/);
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

    await waitFor(() => expect(screen.getByLabelText(/출고 수량/)).toHaveValue('50'));
    await user.click(await screen.findByRole('button', { name: 'BAG 단위로 입력' }));
    const field = screen.getByLabelText(/출고 수량/);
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
    expect(screen.queryByLabelText(/출고 수량/)).toBeNull();
  });

  it('US6-1 출고 확정 결과는 넣은 대로 「3 BAG」 · 「300 EA」와 LOT 남은 재고를 보인다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot());
    await scanLot(user);

    await screen.findByRole('button', { name: '낱개(EA)로 입력' });
    await typeQty(user, '3');
    await user.click(screen.getByRole('button', { name: '피킹 기록' }));
    await screen.findByText('피킹했습니다');

    await user.click(await screen.findByRole('button', { name: '출고 확정' }));

    expect(await screen.findByText('출고를 확정했습니다')).toBeTruthy();
    expect(screen.getByText('3 BAG')).toBeTruthy();
    expect(screen.getByText('300 EA')).toBeTruthy();
    expect(screen.getByText('LOT 잔여 재고')).toBeTruthy();
    expect(screen.getByText('7 BAG (700 EA)')).toBeTruthy();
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
    const qty = (await screen.findByLabelText(/출고 수량/)) as HTMLInputElement;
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
      expect(screen.queryByLabelText(/출고 수량/)).toBeNull();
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
    await waitFor(async () => expect(await screen.findByLabelText(/출고 수량/)).toHaveValue('200'));
  });
});

describe('확정 직전 최신 출고 대상 확인', () => {
  it('다른 PDA의 기출고를 반영하고 변경 내용을 확인한 뒤 새 수량만 보낸다', async () => {
    const user = userEvent.setup();
    const options: Options = {
      lines: [
        line({ pickedQty: 50, issuedQty: 0 }),
        line({ ...secondLine(), pickedQty: 40, issuedQty: 0 }),
      ],
    };
    const sent = mount(options);
    await chooseOrder(user);
    options.lines = [
      line({ pickedQty: 50, issuedQty: 50 }),
      line({ ...secondLine(), pickedQty: 40, issuedQty: 10 }),
    ];
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    expect(await screen.findByText('출고 대상이 변경되었습니다')).toBeTruthy();
    expect(screen.getByText(/50 → 0/)).toBeTruthy();
    expect(screen.getByText(/40 → 30/)).toBeTruthy();
    expect(sent.issues).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText(/출고 완료$/);
    expect((await sent.issues[0]!.json()).lines).toEqual([
      expect.objectContaining({ pickingLineId: 42, issueQty: 30 }),
    ]);
  });

  it('재확인 중 다시 바뀌면 다시 멈추고 최신 수량을 보여준다', async () => {
    const user = userEvent.setup();
    const options: Options = { lines: [line({ pickedQty: 50, issuedQty: 0 })] };
    const sent = mount(options);
    await chooseOrder(user);
    options.lines = [line({ pickedQty: 50, issuedQty: 30 })];
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText(/50 → 20/);
    options.lines = [line({ pickedQty: 50, issuedQty: 40 })];
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText(/20 → 10/);
    expect(sent.issues).toHaveLength(0);
  });

  it('재조회 결과 모두 출고됐으면 빈 출고 요청을 보내지 않는다', async () => {
    const user = userEvent.setup();
    const options: Options = { lines: [line({ pickedQty: 50, issuedQty: 0 })] };
    const sent = mount(options);
    await chooseOrder(user);
    options.lines = [line({ pickedQty: 50, issuedQty: 50 })];
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    expect(
      (await screen.findAllByText('이 요청에는 더 출고할 자재가 없습니다.')).length,
    ).toBeGreaterThan(0);
    expect(sent.issues).toHaveLength(0);
  });

  it('재조회에 실패하면 이전 수량으로 출고하지 않는다', async () => {
    const user = userEvent.setup();
    const options: Options = { lines: [line({ pickedQty: 50, issuedQty: 0 })] };
    const sent = mount(options);
    await chooseOrder(user);
    options.detailFails = true;
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    expect(
      await screen.findByText(
        '최신 출고 대상을 확인하지 못했습니다. 연결을 확인한 뒤 다시 확정해 주세요.',
      ),
    ).toBeTruthy();
    expect(sent.issues).toHaveLength(0);
  });

  it('확인 후 생긴 충돌은 서버의 줄 번호를 품목과 LOT으로 바꿔 표시한다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [line({ pickedQty: 50, issuedQty: 0 })],
      issueErrors: [
        {
          scope: 'field',
          field: 'lines[0].issueQty',
          code: 'RANGE',
          message: '이미 출고한 수량을 제외한 피킹 잔량을 넘습니다.',
        },
      ],
    });
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText('출고를 전송하지 못했습니다');
    expect(
      screen.getByText(`ABC-123 · ${LOT_NO}: 이미 출고한 수량을 제외한 피킹 잔량을 넘습니다.`),
    ).toBeTruthy();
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
  it('A 4개 뒤 B 3개를 분할하고 후속 B 피킹과 출고는 새 라인 ID를 쓴다', async () => {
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
    await waitFor(() => expect(screen.getByRole('button', { name: '출고 확정' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await waitFor(() => expect(sent.issues).toHaveLength(1));
    expect(await sent.issues[0]?.clone().json()).toMatchObject({
      lines: [
        { pickingLineId: 41, lotId: 4, sourceLocationId: 21, issueQty: 4 },
        { pickingLineId: 42, lotId: 5, sourceLocationId: 22, issueQty: 5 },
      ],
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
    await waitFor(() => expect(screen.getByRole('button', { name: '출고 확정' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await waitFor(() => expect(sent.issues).toHaveLength(1));
    expect(await sent.issues[0]?.clone().json()).toMatchObject({
      lines: [
        { pickingLineId: 41, lotId: 4, issueQty: 4 },
        { pickingLineId: 42, lotId: 5, sourceLocationId: 22, issueQty: 3 },
      ],
    });
  });
  it('다른 품목과 단위의 LOT은 입력을 열지 않는다', async () => {
    const user = userEvent.setup();
    const sent = mount({ scannedLots: [{ ...lotB, itemId: 99 }] });
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await user.type(screen.getByLabelText(/LOT 번호/), 'LOT-B');
    await user.keyboard('{Enter}');
    await screen.findByText(/품목과 단위가 같은 LOT/);
    expect(screen.queryByLabelText(/출고 수량/)).toBeNull();
    expect(sent.picks).toHaveLength(0);
  });
  it('전송 대기 대체 LOT은 후속 피킹과 출고를 막는다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline', scannedLots: [lotB] });
    await chooseOrder(user);
    await scanB(user, '3');
    await screen.findByText('전송 대기에 저장했습니다');
    expect(screen.getByRole('button', { name: '출고 확정' })).toBeDisabled();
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

  const bagLine = (bags: Record<string, unknown>[]) =>
    line({ plannedQty: 75, pickedQty: 75, pickedLots: bags, lotRemainingQty: 925 });

  const scanCode = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
    const field = await screen.findByLabelText(/LOT 번호/);
    await user.clear(field);
    await user.type(field, code);
    await user.keyboard('{Enter}');
  };

  const openCheck = async (user: ReturnType<typeof userEvent.setup>) => {
    await chooseOrder(user);
    await user.click(await screen.findByRole('button', { name: '소포장 확인' }));
    await screen.findByText('소포장 라벨을 하나씩 스캔해 주세요');
  };

  it('스캔한 소포장만 출고하고, 남는 소포장이 있으면 먼저 묻는다', async () => {
    const user = userEvent.setup();
    const mounted = mount({ lines: [bagLine([bag(1), bag(2), bag(3)])] });
    await openCheck(user);

    await scanCode(user, `${LOT_NO}-S1`);
    await scanCode(user, `${LOT_NO}-S2`);
    await user.click(await screen.findByRole('button', { name: '출고 확정 소포장 2개' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('소포장 1개는 이번에 나가지 않습니다')).toBeTruthy();
    expect(mounted.issues).toHaveLength(0);

    await user.click(within(dialog).getByRole('button', { name: '소포장 2개만 출고' }));

    await waitFor(() => {
      expect(mounted.issues).toHaveLength(1);
    });
    const body = (await mounted.issues[0]!.json()) as {
      lines: { pickingLineId: number; lotId: number; issueQty: number; sourceLocationId: number }[];
    };
    expect(body.lines).toEqual([
      expect.objectContaining({
        pickingLineId: 41,
        lotId: 101,
        issueQty: 25,
        sourceLocationId: 21,
      }),
      expect.objectContaining({
        pickingLineId: 41,
        lotId: 102,
        issueQty: 25,
        sourceLocationId: 21,
      }),
    ]);
    expect(await screen.findByText(/소포장 2개를 출고했습니다/)).toBeTruthy();
    expect(screen.getByText(/남은 소포장 1개는 다음에 스캔해서 출고해 주세요/)).toBeTruthy();
    expect(await screen.findByRole('button', { name: '소포장 확인' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /PK-2026-000077/ })).toBeNull();
  });

  it('요청 목록에 다녀와도 스캔한 소포장을 기억한다', async () => {
    const user = userEvent.setup();
    mount({ lines: [bagLine([bag(1), bag(2), bag(3)])] });
    await openCheck(user);
    await scanCode(user, `${LOT_NO}-S1`);
    await screen.findByRole('button', { name: '출고 확정 소포장 1개' });

    await backToOrders();
    await openCheck(user);

    expect(await screen.findByRole('button', { name: '출고 확정 소포장 1개' })).toBeTruthy();
  });

  it('모두 스캔하면 묻지 않고 출고한다', async () => {
    const user = userEvent.setup();
    const mounted = mount({ lines: [bagLine([bag(1), bag(2)])] });
    await openCheck(user);

    await scanCode(user, `${LOT_NO}-S1`);
    await scanCode(user, `${LOT_NO}-S2`);
    await user.click(await screen.findByRole('button', { name: '출고 확정 소포장 2개' }));

    await waitFor(() => {
      expect(mounted.issues).toHaveLength(1);
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('원래 LOT 라벨, 목록에 없는 소포장, 같은 소포장 두 번, 이미 나간 소포장을 가려 알린다', async () => {
    const user = userEvent.setup();
    mount({ lines: [bagLine([bag(1), bag(2, { issuedQty: 25 })])] });
    await openCheck(user);

    await scanCode(user, LOT_NO);
    expect(
      await screen.findByText(
        '이 자재는 소포장으로 나눠 두었습니다. 소포장에 붙은 라벨을 스캔하세요.',
      ),
    ).toBeTruthy();

    await scanCode(user, 'OTHER-LOT-S9');
    expect(
      await screen.findByText('이 출고 목록에 없는 소포장입니다. 라벨을 다시 확인하세요.'),
    ).toBeTruthy();

    await scanCode(user, `${LOT_NO}-S2`);
    expect(await screen.findByText('이미 출고한 소포장입니다')).toBeTruthy();

    await scanCode(user, `${LOT_NO}-S1`);
    await scanCode(user, `${LOT_NO}-S1`);
    expect(await screen.findByText('이미 확인한 소포장입니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: '출고 확정 소포장 1개' })).toBeTruthy();
  });

  it('소포장 수 고치기는 스캔한 소포장도 골라 라인 경로로 뺀다', async () => {
    const user = userEvent.setup();
    const mounted = mount({ lines: [bagLine([bag(1), bag(2), bag(3)])] });
    await openCheck(user);

    await scanCode(user, `${LOT_NO}-S1`);
    await user.click(await screen.findByRole('button', { name: '다른 작업' }));
    await user.click(await screen.findByRole('button', { name: '소포장 수 고치기' }));

    await user.click(screen.getByRole('button', { name: '230007-S1 확인함' }));
    await user.click(screen.getByRole('button', { name: '230007-S3 확인 전' }));
    await user.click(screen.getByRole('button', { name: '소포장 2개 빼기' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('소포장 2개를 뺍니다')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: '소포장 2개 빼기' }));

    await waitFor(() => {
      expect(mounted.unpicks).toHaveLength(1);
    });
    expect(new URL(mounted.unpicks[0]!.url).pathname).toBe(
      '/logistics/picking-orders/7/lines/41:unpick-lots',
    );
    expect(mounted.unpicks[0]!.headers.get('X-Worker-No')).toBe(WORKER_NO);
    expect(((await mounted.unpicks[0]!.json()) as { lotIds: number[] }).lotIds).toEqual([101, 103]);
    expect(await screen.findByText('소포장 2개를 뺐습니다')).toBeTruthy();
  });

  it('박스의 전체 단추는 그 박스의 소포장을 모두 고르고 다시 누르면 푼다', async () => {
    const user = userEvent.setup();
    mount({ lines: [bagLine([bag(1), bag(2)])] });
    await openCheck(user);
    await user.click(await screen.findByRole('button', { name: '다른 작업' }));
    await user.click(await screen.findByRole('button', { name: '소포장 수 고치기' }));
    await user.click(screen.getByRole('button', { name: '230007-S1 확인 전' }));

    const all = screen.getByRole('button', { name: /전체$/ });
    await user.click(all);
    expect(screen.getByRole('button', { name: '소포장 2개 빼기' })).toBeTruthy();
    await user.click(all);
    expect(screen.getByRole('button', { name: '소포장 빼기' })).toBeTruthy();
  });

  it('품목의 취소 단추는 고른 LOT 만 그 LOT 의 줄에서 뺀다', async () => {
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
    const cancel = await screen.findByRole('button', { name: /ABC-123.* 피킹 취소/ });
    expect(screen.queryByRole('button', { name: /ABC-125.* 피킹 취소/ })).toBeNull();
    await waitFor(() => expect(cancel).toBeEnabled());
    await user.click(cancel);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: t.unpick.proceed })).toBeDisabled();
    await user.click(within(dialog).getByRole('button', { name: /BAG-2/ }));
    expect(mounted.unpicks).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: t.unpick.proceedCount(1) }));

    await waitFor(() => expect(mounted.unpicks).toHaveLength(1));
    expect(new URL(mounted.unpicks[0]!.url).pathname).toContain('/lines/42:unpick-lots');
    expect(((await mounted.unpicks[0]!.json()) as { lotIds: number[] }).lotIds).toEqual([202]);
    expect(mounted.issues).toHaveLength(0);
  });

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

  it('다 채운 품목을 누르면 피킹한 LOT 과 수량을 보이고 닫을 수 있다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [
        bagLine([
          bag(1, { lotNo: 'BAG-1', qty: 50, splitFromLot: null }),
          bag(2, { lotNo: 'BAG-2', qty: 25, splitFromLot: null }),
        ]),
      ],
    });
    await user.click(await screen.findByRole('button', { name: /PK-2026-000077/ }));
    const item = await screen.findByRole('button', { name: /ABC-123.* 피킹$/ });
    expect(screen.queryByText('BAG-1')).toBeNull();

    await user.click(item);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('BAG-1').closest('li')).toHaveTextContent(/50$/);
    expect(within(dialog).getByText('BAG-2').closest('li')).toHaveTextContent(/25$/);

    await user.click(within(dialog).getByRole('button'));
    await waitFor(() => expect(screen.queryByText('BAG-1')).toBeNull());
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
    const cancel = await screen.findByRole('button', { name: /ABC-123.* 피킹 취소/ });
    await waitFor(() => expect(cancel).toBeEnabled());
    await user.click(cancel);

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
    await waitFor(async () => expect(await screen.findByLabelText(/출고 수량/)).toHaveValue('200'));
    await user.click(screen.getByRole('button', { name: '피킹 기록' }));

    await waitFor(() => expect(mounted.picks).toHaveLength(1));
    expect(mounted.picks[0]!.url).toContain('/lines/42:pick');
  });

  it('소포장으로 나뉜 피킹이 없으면 확인 단계 없이 원래 LOT 으로 출고한다', async () => {
    const user = userEvent.setup();
    const whole = bag(0, { lotId: 4, lotNo: LOT_NO, qty: 75, splitFromLot: null });
    const mounted = mount({ lines: [{ ...bagLine([whole]), lotId: 4 }] });
    await chooseOrder(user);

    await user.click(await screen.findByRole('button', { name: '출고 확정' }));

    await waitFor(() => {
      expect(mounted.issues).toHaveLength(1);
    });
    const body = (await mounted.issues[0]!.json()) as { lines: unknown[] };
    expect(body.lines).toEqual([expect.objectContaining({ lotId: 4, issueQty: 75 })]);
    expect(screen.queryByRole('button', { name: '소포장 확인' })).toBeNull();
  });

  it('피킹 화면에서 소포장 라벨을 스캔하면 바로 소포장 확인으로 가서 확인한 것으로 센다', async () => {
    const user = userEvent.setup();
    mount({ lines: [bagLine([bag(1), bag(2)])] });
    await chooseOrder(user);
    await screen.findByRole('button', { name: '소포장 확인' });

    await scanCode(user, `${LOT_NO}-S1`);

    expect(await screen.findByText('소포장 라벨을 하나씩 스캔해 주세요')).toBeTruthy();
    expect(screen.getByRole('button', { name: '출고 확정 소포장 1개' })).toBeTruthy();
  });

  it('나뉘지 않은 LOT 은 피킹할 때 스캔했으므로 다시 스캔하지 않아도 함께 나간다', async () => {
    const user = userEvent.setup();
    const whole = bag(9, { lotId: 9, lotNo: 'WHOLE-9', qty: 40, splitFromLot: null });
    const mounted = mount({
      lines: [
        bagLine([bag(1)]),
        line({
          ...secondLine(),
          plannedQty: 40,
          pickedQty: 40,
          pickedLots: [whole],
          lotRemainingQty: 0,
        }),
      ],
    });
    await openCheck(user);

    await scanCode(user, `${LOT_NO}-S1`);
    await user.click(await screen.findByRole('button', { name: '출고 확정 소포장 2개' }));

    await waitFor(() => {
      expect(mounted.issues).toHaveLength(1);
    });
    const body = (await mounted.issues[0]!.json()) as { lines: { lotId: number }[] };
    expect(body.lines.map((each) => each.lotId)).toEqual([101, 9]);
  });

  it('스캔해서 낸 소포장은 라벨을 다시 출력하라고 하지 않는다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [bagLine([bag(1)])],
      issueLines: [
        {
          pickingLineId: 41,
          lotId: 101,
          lotNo: `${LOT_NO}-S1`,
          splitFromLotNo: LOT_NO,
          issueQty: 25,
          uomId: 9,
        },
      ],
    });
    await openCheck(user);

    await scanCode(user, `${LOT_NO}-S1`);
    await user.click(await screen.findByRole('button', { name: '출고 확정 소포장 1개' }));

    expect(await screen.findByText(/소포장 1개를 출고했습니다/)).toBeTruthy();
    expect(screen.queryByRole('group', { name: '꺼낸 박스 → 소포장' })).toBeNull();
  });

  it('소포장도 묶음으로 출고할 수 있다', async () => {
    const user = userEvent.setup();
    const mounted = mount({ lines: [bagLine([bag(1), bag(2)])] });
    await openCheck(user);

    await scanCode(user, `${LOT_NO}-S1`);
    await user.click(await screen.findByRole('button', { name: '다른 작업' }));
    await user.click(await screen.findByRole('button', { name: '묶음으로 출고' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: '소포장 1개만 출고' }));

    await waitFor(() => {
      expect(mounted.issues).toHaveLength(1);
    });
    const body = (await mounted.issues[0]!.json()) as { bundled?: boolean; lines: unknown[] };
    expect(body.bundled).toBe(true);
    expect(body.lines).toHaveLength(1);
    expect(await screen.findByText('묶음 출고를 확정했습니다')).toBeTruthy();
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
    expect(within(card).getByRole('button', { name: '수량 1 증가' })).toBeDisabled();
    expect(within(card).queryByLabelText(/출고 수량/)).toBeNull();
  });
});

describe('봉지 연속 스캔(#2594)', () => {
  const bagB = { lotId: 5, lotNo: 'LOT-B', itemId: 31, uomId: 9, statusCode: 'NORMAL' };
  const scanCode = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
    await user.type(screen.getByLabelText(/LOT 번호/), code);
    await user.keyboard('{Enter}');
  };
  const qtyField = () => screen.getByLabelText(/출고 수량/) as HTMLInputElement;

  it('봉지를 찍으면 남은 요청과 봉지 재고 중 작은 값이 수량 칸에 들어간다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [line({ plannedQty: 30, lotNo: 'LOT-A' })],
      scannedLots: [bagB],
      stockByLot: { 5: 100 },
    });
    await chooseOrder(user);
    await scanCode(user, 'LOT-B');
    await screen.findByLabelText(/출고 수량/);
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

    it('앞 봉지 저장이 거부되면 새 봉지로 넘어가지 않는다', async () => {
      const user = userEvent.setup();
      const sent = mountBags({ pick: 'rejected' });
      await chooseOrder(user);
      await scanCode(user, 'LOT-B');
      await waitFor(() => expect(qtyField().value).toBe('100'));
      await scanCode(user, 'LOT-C');
      expect(await screen.findByText(t.bag.heldBack)).toBeTruthy();
      expect(sent.picks).toHaveLength(1);
      expect(qtyField().value).toBe('100');
      expect(screen.queryByText(t.bag.duplicate('LOT-C'))).toBeNull();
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
      await screen.findByLabelText(/출고 수량/);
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
      await waitFor(() => expect(within(card).getAllByText('Lot No. LOT-D')).toHaveLength(1));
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

    it('마지막 봉지를 조회하는 동안에는 앞 봉지만 출고할 수 없다', async () => {
      const user = userEvent.setup();
      let open = () => {};
      const until = new Promise<void>((resolve) => {
        open = resolve;
      });
      const sent = mountBags({ lotGate: { lotNo: 'LOT-C', until } });
      await chooseOrder(user);
      await scanCode(user, 'LOT-B');
      await waitFor(() => expect(qtyField().value).toBe('100'));
      await scanCode(user, 'LOT-C');
      await waitFor(() => expect(sent.picks).toHaveLength(1));
      const issue = await screen.findByRole('button', { name: '묶음으로 출고' });
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(issue).toBeDisabled();
      open();
      await waitFor(() => expect(qtyField().value).toBe('100'));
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
      expect(
        await screen.findByText(`${t.bag.heldBack} ${t.bag.dropped('LOT-C, LOT-D')}`),
      ).toBeTruthy();
      expect(sent.picks).toHaveLength(1);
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
      await screen.findByLabelText(/출고 수량/);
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
      expect(
        await within(screen.getByRole('region', { name: '지금 피킹하는 라인' })).findByText(
          '200/300',
        ),
      ).toBeTruthy();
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
      expect(screen.getByLabelText(/출고 수량/)).toBeTruthy();
      act(() => {
        runBackStep();
      });
      await waitFor(() => expect(screen.queryByLabelText(/출고 수량/)).toBeNull());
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
      expect(screen.getByRole('button', { name: '피킹 기록' })).toBeDisabled();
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
});
