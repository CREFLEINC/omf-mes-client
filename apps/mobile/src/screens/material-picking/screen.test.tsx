import { cleanup, screen, waitFor, within } from '@testing-library/react';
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
import { useWorkerSession } from '../../patterns/worker-session';
import { signal } from '../../patterns/scan-feedback';
import { MaterialPickingScreen } from './screen';

/* 소리 · 진동은 화면에 남지 않는다. 무엇을 알렸는지는 부른 것을 모아 본다. */
vi.mock('../../patterns/scan-feedback', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/scan-feedback')>()),
  signal: vi.fn(),
}));

const signals = (): string[] => vi.mocked(signal).mock.calls.map(([kind]) => kind);

const store = vi.hoisted(() => new Map<string, string>());

/** 보관소 읽기를 한 열쇠에서만 붙잡아 둔다. 큐를 아직 모르는 사이를 재는 시험이 쓴다. */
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

/* 계약의 쪽 정보는 page·size·total 셋이다. 이름이 어긋나면 쪽을 잇는 조회가 끝나지 않는다. */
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
    itemCode: 'ABC-124',
    itemName: '하우징 커버 B',
    pickSequenceRank: 2,
  });

/** 보내기 한 번이 어떻게 끝나는지. 오프라인·거부·성공을 시험마다 갈아 끼운다. */
type Behaviour = 'ok' | 'offline' | 'rejected';

interface Options {
  lines?: ReturnType<typeof line>[];
  pick?: Behaviour;
  issue?: Behaviour;
  issueTypes?: unknown[];
  /** 표시명을 아직 못 받은 상황을 만든다. */
  pickingTypes?: unknown[];
  /** 전표 상태를 바꿔 이미 전기된 지시를 만든다. */
  order?: ReturnType<typeof order>;
  /** 목록을 통째로 갈아 끼운다 - 한 표에 사는 다른 원천을 섞어 보는 자리다. */
  orders?: ReturnType<typeof order>[];
  /** 도착 위치 조회가 어떻게 끝나는지. 없는 것과 끊긴 것을 갈라 잰다. */
  destination?: 'ok' | 'missing' | 'offline';
  /** 보류 사유의 표시명. 비워 두면 표시명을 못 받은 상황이 된다. */
  holdReasons?: unknown[];
  /** 표시명 조회가 실패한다. 없는 것과 못 받은 것을 가르는 자리다. */
  holdReasonsFail?: boolean;
  /** 지시를 이만큼 답한다 - 한 쪽에 담기지 않는 수를 만들어 쪽을 잇는지 재는 자리다. */
  orderCount?: number;
  /** 출고 확정 응답의 라인 — 부분 출고 분할(008)을 재는 자리다. 비우면 `[]`. */
  issueLines?: unknown[];
}

const rest = (options: Options, serverPicked: Map<number, number>): StubRoute[] => [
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
      /* 첫 건만 출하 원천으로 둔다 - 거른 수와 받은 수가 갈려야 쪽 끝 판정을 잴 수 있다. */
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
    /* 보낸 피킹을 서버가 기억한다. 기억하지 않으면 다시 조회해도 안 집은 값이 돌아온다. */
    match: (req) => new URL(req.url).pathname === '/logistics/picking-orders/7',
    respond: () =>
      jsonResponse({
        pickingOrder: options.order ?? order(),
        lines: (options.lines ?? [line()]).map((each) => ({
          ...each,
          /* 서버 `:pick` 은 집은 양을 대체한다(G2 H3 · picking-pick.service). */
          pickedQty: serverPicked.get(each.pickingLineId) ?? each.pickedQty,
        })),
      }),
  },
  {
    /* 집은 것을 어디로 가져가는지는 이 요청에만 있다. */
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
    /* 도착은 위치가 아니라 그 위치의 창고 코드로 보인다(사용자 지시 2026-12-11). */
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

/** 서버가 매기는 출고번호. 작업자가 이 값을 POP 으로 들고 간다(ISSUE-QR-01 C5). */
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
  /** 조회가 어떤 축을 실었는지 보려면 응답이 아니라 요청을 봐야 한다. */
  asked: string[];
  picks: Request[];
  issues: Request[];
  /** 시험 도중에 갈아 끼운다 - 오프라인에 담아 둔 뒤 다시 붙었을 때를 재기 위해서다. */
  set: (next: { pick?: Behaviour; issue?: Behaviour; rejectNextPicks?: number }) => void;
  /** 다음 응답을 붙잡아 둔다. 아직 보내는 중인 상태를 재는 시험이 쓴다. */
  holdNextPick: () => void;
  releasePick: () => void;
  holdNextIssue: () => void;
  releaseIssue: () => void;
}

const mount = (options: Options = {}): Mounted => {
  const picks: Request[] = [];
  const issues: Request[] = [];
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
    const body = (await req.clone().json()) as { pickedQty: number };
    const behaviour =
      current.rejectNextPicks > 0 ? ('rejected' as Behaviour) : (current.pick as Behaviour);

    if (current.rejectNextPicks > 0) {
      current.rejectNextPicks -= 1;
    }

    if (held !== null) {
      await held;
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

        /*
         * ⚠ **계약 모양 그대로 돌려준다** — `GoodsIssueDetailResponse` 는 `{ goodsIssue, lines }`
         *   다(`api.d.ts:35027`). 전에는 평평한 `{ goodsIssueId: 900 }` 이었는데, 그 모양으로는
         *   **응답에서 출고번호를 꺼내 쓰는 화면이 시험을 통과한 채 비어 나간다.**
         */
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

  /* 조회가 어떤 축을 실었는지 보려면 응답이 아니라 요청을 봐야 한다. */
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

const chooseOrder = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: /PK-2026-000077/ }));
  await screen.findByRole('button', { name: /ABC-123/ });
};

/** 스캔이 실패했을 때의 길이 손 입력이다. 시험은 그 길로 같은 값을 넣는다. */
/*
 * 스캔 칸은 키보드를 꺼 둔 자리라, 손으로 치려면 먼저 열어야 한다. 앞 줄에서 이미 열어
 * 두었으면 그 단추는 넣기로 서 있어, 직접 입력을 기다리면 5초를 버리고 실패한다.
 */
const openManualEntry = async (user: ReturnType<typeof userEvent.setup>) => {
  /* 한 단추가 두 이름을 갖는다. 먼저 그 단추가 설 때까지 기다린 뒤 닫혀 있을 때만 연다. */
  const button = await screen.findByRole('button', { name: /직접 입력|입력/ });

  if (button.getAttribute('aria-label') === '직접 입력') {
    await user.click(button);
  }
};

const pickLine = async (user: ReturnType<typeof userEvent.setup>, qty: string) => {
  await user.click(screen.getByRole('button', { name: /ABC-123/ }));
  await openManualEntry(user);

  await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
  await user.click(await screen.findByRole('button', { name: '입력' }));
  await screen.findByLabelText(/출고 수량/);
  await user.type(await screen.findByLabelText(/출고 수량/), qty);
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
  /*
   * 서버가 없다고 답한 것을 연결 탓으로 말하면, 붙어 있는 사람이 신호를 찾아 자리를 옮긴다.
   * 옮겨도 그대로라 시간만 버리고 정작 누구에게 알려야 하는지는 끝내 모른다.
   */
  it('도착 창고가 404 면 연결을 확인하라고 말하지 않는다', async () => {
    const user = userEvent.setup();
    mount({ destination: 'missing' });
    await chooseOrder(user);

    expect(
      await screen.findByText(
        '도착 창고를 확인하지 못했습니다. 연결 문제가 아니니 담당자에게 알려 주세요.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/연결을 확인해 주세요/)).toBeNull();
  });

  it('지시 목록은 줄 어디를 눌러도 그 지시를 연다', async () => {
    const user = userEvent.setup();
    mount();

    const button = await screen.findByRole('button', { name: /PK-2026-000077/ });
    const type = button.closest('tr')?.querySelector('.pick-table__type');
    expect(type).toBeTruthy();
    await user.click(type as HTMLElement);

    expect(await screen.findByRole('button', { name: /ABC-123/ })).toBeTruthy();
  });

  it('도착은 위치 코드 대신 창고 코드로 보인다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseOrder(user);

    expect(await screen.findByText('도착 WH21')).toBeTruthy();
    expect(screen.queryByText(/L1-STG/)).toBeNull();
  });

  it('도착 창고 조회가 끊기면 연결을 확인하라고 말한다', async () => {
    const user = userEvent.setup();
    mount({ destination: 'offline' });
    await chooseOrder(user);

    expect(
      await screen.findByText('도착 창고를 확인할 수 없습니다. 연결을 확인해 주세요.'),
    ).toBeTruthy();
  });

  /*
   * 설계 §5-8 이 수량 입력의 활성 조건을 LOT 확정으로 두었다. 함께 세우면 차례가 사라지고,
   * 세로 화면에서 숫자판이 라인 목록을 덮는다.
   */
  it('LOT 을 찍기 전에는 수량 칸과 숫자판을 세우지 않는다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await screen.findByLabelText(/LOT 번호/);

    expect(screen.queryByLabelText(/출고 수량/)).toBeNull();
    expect(screen.queryByRole('button', { name: '7' })).toBeNull();

    await openManualEntry(user);
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.click(await screen.findByRole('button', { name: '입력' }));
    await screen.findByLabelText(/출고 수량/);

    /* 칸은 LOT 을 확정해야 서고, 숫자판은 그 칸을 눌러야 선다. */
    expect(await screen.findByLabelText(/출고 수량/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '7' })).toBeNull();

    await user.click(screen.getByLabelText(/출고 수량/));
    expect(await screen.findByRole('button', { name: '7' })).toBeTruthy();
  });

  /*
   * 판이 지면 표시도 함께 걷혀야 한다. 남으면 화면 아래가 빈 채로 굳고, 그 빈자리를 되돌릴
   * 길이 없다 - 바깥을 눌러 닫는 처리는 판과 함께 사라진다.
   */
  it('라인과 다른 LOT 을 찍으면 숫자판과 아래 여백이 함께 걷힌다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await openManualEntry(user);
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.click(await screen.findByRole('button', { name: '입력' }));
    await user.click(await screen.findByLabelText(/출고 수량/));

    expect(await screen.findByRole('button', { name: '7' })).toBeTruthy();
    expect(document.querySelector('.docked-pad-open')).not.toBeNull();

    /* 스캐너로 읽는다. 단추를 누르면 그 누름이 먼저 판을 닫아 이 자리를 재지 못한다. */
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

    expect(await screen.findByText(/피킹했습니다$/)).toBeTruthy();
    await waitFor(() => {
      expect(sent.picks).toHaveLength(1);
    });
    expect(sent.picks[0]?.headers.get('X-Worker-No')).toBe(WORKER_NO);
    expect(sent.picks[0]?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(await sent.picks[0]?.json()).toMatchObject({ pickedQty: 50, lotId: 4 });
    /* 맞는 LOT 을 받았다 · 피킹이 기록됐다 — 틀릴 때만 소리가 나던 화면이다(PDA 사용성 점검 2-1). */
    expect(signals()).toEqual(['confirm', 'confirm']);
  });

  /*
   * 담긴 것을 서버가 모르는 채로 두면 화면이 안 집은 것으로 보인다. 작업자는 같은 라인을 다시
   * 집고 큐에 두 건이 쌓여 둘 다 나간다 - 되돌릴 수 없는 재고 차감이다.
   */
  it('오프라인에서 집으면 미확정으로 보이고 남은 요청이 준다', async () => {
    const user = userEvent.setup();
    mount({ pick: 'offline' });
    await chooseOrder(user);
    await pickLine(user, '50');

    expect(await screen.findByText(/피킹을 전송 대기에 저장했습니다$/)).toBeTruthy();
    expect(await screen.findByText('50 전송 대기 — 아직 반영되지 않았습니다')).toBeTruthy();
    expect(screen.getByText('50/200')).toBeTruthy();
    /* 전송 대기에 들어간 것은 기록된 것과 다른 소리로 알린다. */
    expect(signals()).toEqual(['confirm', 'warn']);
  });

  it('담아 둔 것까지 계획을 채웠으면 그 라인을 다시 피킹할 수 없다', async () => {
    const user = userEvent.setup();
    mount({ pick: 'offline' });
    await chooseOrder(user);
    await pickLine(user, '200');

    /* 끝난 줄은 초록 줄로 남고 누를 수 없다(시안 B). */
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /ABC-123/ }).closest('tr')).toHaveAttribute(
        'data-done',
        'true',
      );
    });
    expect(screen.getByRole('button', { name: /ABC-123/ }).hasAttribute('disabled')).toBe(true);
  });

  /* 서버가 아는 것만 세면 오프라인에서 확정이 영영 열리지 않는다. */
  it('오프라인에 담아 둔 것만 있어도 출고를 확정할 수 있다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline', issue: 'offline' });
    await chooseOrder(user);

    expect(screen.getByRole('button', { name: '출고 확정' }).hasAttribute('disabled')).toBe(true);

    await pickLine(user, '50');
    await screen.findByText(/피킹을 전송 대기에 저장했습니다$/);

    const submit = screen.getByRole('button', { name: '출고 확정' });

    expect(submit.hasAttribute('disabled')).toBe(false);

    await user.click(submit);

    expect(await screen.findByText('출고를 전송 대기에 저장했습니다')).toBeTruthy();
    expect(sent.issues).toHaveLength(0);
  });

  /* 서버는 담긴 피킹을 아직 모른다. 그 만큼을 빼고 실으면 집은 것이 나가지 않는다. */
  it('담아 둔 만큼을 출고에 합쳐 싣는다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText(/피킹을 전송 대기에 저장했습니다$/);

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

  /* 거부를 조용히 넘기면 왜 안 집혔는지 알 수 없고, 작업자는 집힌 줄 안다. */
  it('피킹이 거부되면 사유를 말하고 전송 실패한 기록으로 가는 길을 낸다', async () => {
    const user = userEvent.setup();
    mount({ pick: 'rejected' });
    await chooseOrder(user);
    await pickLine(user, '50');

    expect(await screen.findByText(/피킹을 전송하지 못했습니다$/)).toBeTruthy();
    expect(await screen.findByText('이 지시에서 전송 실패한 건 1')).toBeTruthy();
    expect(screen.getByRole('link', { name: '전송 실패한 기록 보기' })).toBeTruthy();
    expect(screen.queryByText(/피킹했습니다$/)).toBeNull();
  });

  /*
   * 출고가 피킹의 결과를 싣는다. 묶지 않으면 피킹이 거부돼도 출고가 그대로 나가 집지 않은
   * 것이 나간 것으로 기록된다.
   */
  it('피킹이 거부되면 딸린 출고도 함께 되돌아간다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText(/피킹을 전송 대기에 저장했습니다$/);

    sent.set({ pick: 'rejected' });
    await user.click(screen.getByRole('button', { name: '출고 확정' }));

    expect(await screen.findByText('출고를 전송하지 못했습니다')).toBeTruthy();
    expect(sent.issues).toHaveLength(0);
  });

  /*
   * 보류 라인은 집을 수 없어 분자가 될 수 없는데 분모에는 든다. 몇이 잠겼는지 말하지 않으면
   * 집을 수 있는 것을 다 집고도 아직 할 일이 남은 것으로 읽힌다.
   */
  it('보류 라인이 있으면 몇이 잠겼는지 머리에 함께 말한다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [
        line(),
        secondLine(),
        line({ pickingLineId: 43, lineNo: 3, itemCode: 'ABC-125', held: true }),
      ],
    });
    await chooseOrder(user);

    const heading = await screen.findByRole('heading', { name: /피킹 라인/ });
    await waitFor(() => {
      expect(heading).toHaveTextContent('0 / 3');
    });
    expect(heading).toHaveTextContent('보류 1');
  });

  /*
   * 코드를 그대로 보이면 무엇이 걸렸는지도, 무엇을 하면 풀리는지도 알 수 없다. 표시명은
   * 마스터가 갖고 있고 형제 화면(M-04-02)은 이미 그것을 풀어 보인다.
   */
  it('보류 사유를 표시명으로 보인다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [line({ held: true, holdReasonCode: 'INSPECTION_PENDING' })],
    });
    await chooseOrder(user);

    expect(await screen.findByText(/보류 사유 수입검사 대기/)).toBeTruthy();
    expect(screen.queryByText(/INSPECTION_PENDING/)).toBeNull();
  });

  /*
   * 아직 안 온 것을 없는 것으로 말하면, 조회가 도는 동안 표시명이 없다고 해 두었다가
   * 이름으로 바뀐다. 도착 위치 안내를 갈라 놓은 것과 같은 이유다.
   */
  it('표시명 조회가 실패하면 표시명이 없다고 말하지 않는다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [line({ held: true, holdReasonCode: 'INSPECTION_PENDING' })],
      holdReasonsFail: true,
    });
    await chooseOrder(user);

    expect(await screen.findByText(/보류 사유를 확인하지 못했습니다/)).toBeTruthy();
    expect(screen.queryByText(/표시명 없음/)).toBeNull();
  });

  /* 표시명을 못 받았을 때만 코드를 보인다. 그때도 표시명이 없다는 사실을 함께 적는다. */
  it('표시명을 못 받으면 코드를 보이되 그 사실을 함께 말한다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [line({ held: true, holdReasonCode: 'INSPECTION_PENDING' })],
      holdReasons: [],
    });
    await chooseOrder(user);

    expect(await screen.findByText(/보류 사유 INSPECTION_PENDING \(표시명 없음\)/)).toBeTruthy();
  });

  it('보류 라인이 없으면 보류를 말하지 않는다', async () => {
    const user = userEvent.setup();
    mount({ lines: [line(), secondLine()] });
    await chooseOrder(user);

    const heading = await screen.findByRole('heading', { name: /피킹 라인/ });
    await waitFor(() => {
      expect(heading).toHaveTextContent('0 / 2');
    });
    expect(heading).not.toHaveTextContent('보류');
  });

  /* 계약은 코드만 내린다. 코드를 그대로 보이면 작업자가 읽을 수 없는 말이 화면에 선다. */
  it('지시 유형을 표시명으로 보인다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseOrder(user);

    expect(await screen.findByText('유형 자재 피킹')).toBeTruthy();
  });

  /* 지시 목록은 한 줄 표다(사용자 결정 2026-12-02 시안 B) — No · 지시 번호 · 유형. */
  it('지시 목록을 한 줄 표로 세워 행 번호 · 지시 번호 · 유형을 가른다', async () => {
    mount();

    const pick = await screen.findByRole('button', { name: /PK-2026-000077/ });
    const row = pick.closest('tr') as HTMLElement;

    expect(row.querySelector('.pick-table__no')?.textContent).toBe('1');
    expect(pick.textContent).toBe('PK-2026-000077');
    expect(row).toHaveTextContent('자재 피킹');
  });

  /*
   * 목록은 고르기 전에 보는 자리다. 상세만 표시명으로 바꾸면 현장은 코드를 보고 고른 뒤
   * 한글을 보게 되어, 같은 값이 두 이름으로 보인다.
   */
  it('선택 전 목록에서도 지시 유형을 표시명으로 보인다', async () => {
    mount();

    const pick = await screen.findByRole('button', { name: /PK-2026-000077/ });
    expect(pick.closest('tr')).toHaveTextContent('자재 피킹');
  });

  it('표시명을 아직 못 받았으면 목록이 코드를 그대로 보인다', async () => {
    mount({ pickingTypes: [] });

    const pick = await screen.findByRole('button', { name: /PK-2026-000077/ });
    expect(pick.closest('tr')).toHaveTextContent('MATERIAL');
  });

  /*
   * 장갑을 끼고 한 손으로 조작한다. 단말 키보드는 키가 촘촘하고, 올라오면 라인 목록과 확정
   * 단추를 덮는다(설계 §7-1 · 공유계약 G-6).
   */
  it('수량을 숫자판으로 넣는다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await openManualEntry(user);
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.click(await screen.findByRole('button', { name: '입력' }));
    await screen.findByLabelText(/출고 수량/);

    await user.click(await screen.findByLabelText(/출고 수량/));
    await user.click(await screen.findByRole('button', { name: '5' }));
    await user.click(screen.getByRole('button', { name: '0' }));

    expect((screen.getByLabelText(/출고 수량/) as HTMLInputElement).value).toBe('50');
  });

  /*
   * 집은 것을 어디로 가져가는지는 피킹 지시에 없고 원천 요청에만 있다. 화면이 말하지 않으면
   * 그 자리가 사람의 기억에만 남는다.
   */
  /*
   * 유효기한이 없는 품목의 선출 근거는 제조일이다. 비워 두면 왜 이 줄이 먼저인지 알 수 없다.
   */
  it('유효기한이 없는 품목은 제조일을 보인다', async () => {
    const user = userEvent.setup();
    mount({
      lines: [line({ expiryDate: null, manufacturedAt: '2026-07-31T09:00:00+09:00' })],
    });
    await chooseOrder(user);
    /* 한 줄 표에는 자리가 없어 지금 줄 카드에 보인다(시안 B). */
    await user.click(screen.getByRole('button', { name: /ABC-123/ }));

    expect(await screen.findByText(/제조 2026-07-31/)).toBeTruthy();
  });

  /*
   * 생산에 넣을 자재를 내보내는 자리다. 매번 고르게 하면 손이 한 번 더 들고 엉뚱한 유형이
   * 섞인다.
   */
  it('출고 유형을 묻지 않고 생산 투입으로 둔다', async () => {
    const user = userEvent.setup();
    mount({ lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '출고 확정' })).not.toBeDisabled();
    });
    expect(screen.queryByRole('combobox', { name: '출고 유형' })).toBeNull();
  });

  /* 목록의 첫 값을 조용히 쓰면 틀린 값을 소리 없이 보내는 것과 같다. */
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

  /*
   * 담긴 출고는 서버에 없어 다시 조회해도 나타나지 않는다. 확정 단추가 다시 열리면 같은 지시가
   * 두 건으로 나가고, 멱등키가 달라 서버도 흡수하지 못한다 - 재고가 두 번 깎인다.
   */
  it('확정한 뒤 같은 지시를 다시 열어도 출고를 두 번 담지 않는다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline', issue: 'offline' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText(/피킹을 전송 대기에 저장했습니다$/);
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText('출고를 전송 대기에 저장했습니다');

    await user.click(screen.getByRole('button', { name: '다음 지시' }));
    await chooseOrder(user);

    expect(
      await screen.findByText('이 지시의 출고가 이미 전송 대기 중입니다. 연결되면 보냅니다.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: '출고 확정' }).hasAttribute('disabled')).toBe(true);
    expect(sent.issues).toHaveLength(0);
  });

  /*
   * 셸이 스스로 큐를 비운다. 그때 다시 조회하지 않으면 담긴 것이 셈에서 빠진 자리에 서버가 아직
   * 모르는 값이 남아, 화면이 안 집은 것으로 되돌아간다 - 작업자는 같은 라인을 다시 집는다.
   */
  it('셸이 스스로 큐를 비우면 화면이 서버 값으로 갱신된다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText('50 전송 대기 — 아직 반영되지 않았습니다');

    sent.set({ pick: 'ok' });
    window.dispatchEvent(new Event('online'));

    /* 담긴 것이 빠진 자리에 서버 값이 들어와야 한다. 안 그러면 피킹 0 으로 되돌아간다. */
    await waitFor(() => {
      expect(screen.getByText('50/200')).toBeTruthy();
      expect(screen.queryByText('50 전송 대기 — 아직 반영되지 않았습니다')).toBeNull();
    });
  });

  /*
   * 큐가 비는 시점은 대개 이 화면 밖이다. 돌아왔을 때 낡은 응답을 그대로 쓰면 담긴 것이 셈에서
   * 빠진 자리에 안 집은 값이 남아, 작업자가 같은 라인을 다시 집는다.
   */
  it('목록으로 나가 있는 사이 큐가 비어도 다시 열면 서버 값을 보인다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText('50 전송 대기 — 아직 반영되지 않았습니다');

    await user.click(screen.getByRole('button', { name: '다른 지시 선택' }));
    await screen.findByRole('button', { name: /PK-2026-000077/ });

    sent.set({ pick: 'ok' });
    window.dispatchEvent(new Event('online'));

    await waitFor(() => {
      expect(sent.picks.filter((each) => each.url.includes('/lines/41:pick'))).toHaveLength(2);
    });

    await chooseOrder(user);

    await waitFor(() => {
      expect(screen.getByText('50/200')).toBeTruthy();
    });
    expect(screen.queryByText('50 전송 대기 — 아직 반영되지 않았습니다')).toBeNull();
  });

  /*
   * 도는 회차의 목록은 담기 전에 떠진 것이라 방금 담은 건이 없다. 그 결과를 그대로 받으면 보낸
   * 적 없는 건에 집었다는 말이 붙는다.
   */
  it('보내는 도중에 집어도 그 건이 실제로 나간다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline', lines: [line(), secondLine()] });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText(/피킹을 전송 대기에 저장했습니다$/);

    sent.set({ pick: 'ok' });
    sent.holdNextPick();
    window.dispatchEvent(new Event('online'));

    await user.click(screen.getByRole('button', { name: /ABC-124/ }));
    await openManualEntry(user);
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.click(await screen.findByRole('button', { name: '입력' }));
    await screen.findByLabelText(/출고 수량/);
    await user.type(screen.getByLabelText(/출고 수량/), '30');
    await user.click(screen.getByRole('button', { name: '피킹 기록' }));

    sent.releasePick();

    await waitFor(() => {
      expect(sent.picks.filter((each) => each.url.includes('/lines/42:pick'))).toHaveLength(1);
    });
  });

  /*
   * 묶음 이름을 화면 상태로 지으면 지시를 다시 여는 순간 갈린다. 앞서 담긴 피킹과 뒤에 담긴
   * 출고가 다른 묶음이 되어, 피킹이 거부돼도 출고가 그 수량을 싣고 그대로 나간다.
   */
  it('지시를 다시 연 뒤 확정해도 앞서 담긴 피킹과 한 묶음이다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline', issue: 'offline' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText(/피킹을 전송 대기에 저장했습니다$/);

    await user.click(screen.getByRole('button', { name: '다른 지시 선택' }));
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
    /* 집지 않은 것으로 판정된 수량이 즉시 전기로 나가면 되돌릴 수 없다. */
    expect(sent.issues).toHaveLength(0);
  });

  /*
   * 큐를 읽기 전에는 담긴 것이 없는 것과 구별되지 않는다. 그 사이에 집게 두면 이미 담아 둔
   * 라인을 안 집은 것으로 보고 다시 집는다.
   */
  it('큐를 아직 읽지 못했으면 피킹할 수 없다', async () => {
    const user = userEvent.setup();
    held.key = 'outbox';
    mount();
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await openManualEntry(user);
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.click(await screen.findByRole('button', { name: '입력' }));
    await screen.findByLabelText(/출고 수량/);
    await user.type(screen.getByLabelText(/출고 수량/), '50');

    expect(screen.getByRole('button', { name: '피킹 기록' }).hasAttribute('disabled')).toBe(true);

    held.release?.();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '피킹 기록' }).hasAttribute('disabled')).toBe(
        false,
      );
    });
  });

  /*
   * 장갑 낀 손이 한 번 더 누르면 멱등키가 다른 두 건이 담긴다. 서버가 흡수할 수 없어 재고가
   * 두 번 움직인다.
   */
  it('보내는 동안 같은 단추를 다시 눌러도 한 건만 나간다', async () => {
    const user = userEvent.setup();
    const sent = mount();
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await openManualEntry(user);
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.click(await screen.findByRole('button', { name: '입력' }));
    await screen.findByLabelText(/출고 수량/);
    await user.type(screen.getByLabelText(/출고 수량/), '50');

    sent.holdNextPick();

    const button = screen.getByRole('button', { name: '피킹 기록' });

    await user.click(button);
    await user.click(button);
    await user.click(button);

    sent.releasePick();

    await screen.findByText(/피킹했습니다$/);
    expect(sent.picks).toHaveLength(1);
  });

  /*
   * 앞 건이 앞 회차에 거부돼 큐에서 빠지면 이 회차에는 그 사실을 볼 자리가 없다. 그 결과를
   * 실은 뒤 건이 혼자 나가면 서버가 받지 않은 수량이 그대로 기록된다.
   */
  it('앞 회차에서 피킹이 거부됐으면 다음 회차의 출고도 나가지 않는다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'offline', issue: 'ok' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText(/피킹을 전송 대기에 저장했습니다$/);

    /*
     * 셸이 스스로 보내는 회차가 도는 중에 확정한다. 그 회차의 목록에는 출고가 없어 딸림
     * 되돌리기가 걸리지 않고, 출고는 다음 회차에 혼자 남는다.
     */
    sent.set({ pick: 'rejected' });
    sent.holdNextPick();
    window.dispatchEvent(new Event('online'));

    await user.click(screen.getByRole('button', { name: '출고 확정' }));

    sent.releasePick();

    expect(await screen.findByText('출고를 전송하지 못했습니다')).toBeTruthy();
    expect(sent.issues).toHaveLength(0);
  });

  /*
   * 딸림 되돌리기를 묶음 이름만으로 걸면 그 지시가 통째로 잠긴다. 사람이 사유를 보고 다시 한
   * 것은 앞 거부와 무관한 새 기록이라 서버까지 가야 한다.
   */
  it('피킹이 거부된 뒤 다시 집으면 그 건은 서버까지 간다', async () => {
    const user = userEvent.setup();
    const sent = mount({ pick: 'rejected' });
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText(/피킹을 전송하지 못했습니다$/);

    sent.set({ pick: 'ok' });
    await pickLine(user, '50');

    expect(await screen.findByText(/피킹했습니다$/)).toBeTruthy();
    expect(sent.picks.filter((each) => each.url.includes('/lines/41:pick'))).toHaveLength(2);
  });

  /*
   * 서버는 출고 뒤에도 집은 양을 그대로 내려주고, 라인에 이미 내보낸 양을 담은 자리가 없다.
   * 빼지 않으면 같은 지시를 다시 열었을 때 같은 수량이 한 번 더 나간다.
   */
  it('계획까지 다 집어 내보냈으면 「내보낼 것이 없다」로 끝을 말한다', async () => {
    /* 잔량이 남은 부분 출고와 갈라야 한다 — 이 문구는 정말 끝났을 때만 쓴다(#49). */
    const user = userEvent.setup();
    mount({ lines: [line({ plannedQty: 120, pickedQty: 120 })] });
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText('출고를 확정했습니다');

    await user.click(screen.getByRole('button', { name: '다음 지시' }));
    await chooseOrder(user);

    expect(await screen.findByText('이 지시에서 내보낼 것이 남아 있지 않습니다.')).toBeTruthy();
    expect(screen.queryByText(/피킹한 수량은 모두 출고했습니다/)).toBeNull();
  });

  it('온라인으로 확정한 뒤 같은 지시를 다시 열어도 같은 수량이 다시 나가지 않는다', async () => {
    const user = userEvent.setup();
    const sent = mount({ lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText('출고를 확정했습니다');

    await user.click(screen.getByRole('button', { name: '다음 지시' }));
    await chooseOrder(user);

    /*
     * 계획 200 중 120 만 집어 내보낸 «부분 출고»다 — 「끝났다」가 아니라 「집어 둔 것은 다
     * 내보냈고 아직 덜 집은 라인이 있다」가 사실이다(omf-all-around#49).
     */
    expect(
      await screen.findByText(
        '피킹한 수량은 모두 출고했습니다. 아직 피킹이 필요한 라인이 1건 남아 있습니다. 다시 피킹한 후 확정해 주세요.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: '출고 확정' }).hasAttribute('disabled')).toBe(true);
    expect(sent.issues).toHaveLength(1);
  });

  /*
   * 다른 화면을 거쳐 돌아오면 이 화면이 다시 선다. 그 기억을 마운트에만 두면 방어가 함께
   * 꺼져, 작업자가 물건을 다시 집어 들고 나간 뒤에야 서버가 되돌린다 - 실기 실측 2026-09-15
   * 에 출고까지 끝난 지시에서 출고 확정이 열린 채로 섰고, 눌렀더니 서버가 400 으로 되돌렸다.
   */
  it('화면을 떠났다 돌아와도 이미 내보낸 지시는 다시 내보내지 않는다', async () => {
    const user = userEvent.setup();
    const first = mount({ lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText('출고를 확정했습니다');

    /* 화면을 아예 떠난다. 다른 작업을 거쳐 돌아오는 것과 같다. */
    cleanup();

    const second = mount({ lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);

    /*
     * 계획 200 중 120 만 집어 내보낸 «부분 출고»다 — 「끝났다」가 아니라 「집어 둔 것은 다
     * 내보냈고 아직 덜 집은 라인이 있다」가 사실이다(omf-all-around#49).
     */
    expect(
      await screen.findByText(
        '피킹한 수량은 모두 출고했습니다. 아직 피킹이 필요한 라인이 1건 남아 있습니다. 다시 피킹한 후 확정해 주세요.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: '출고 확정' }).hasAttribute('disabled')).toBe(true);
    expect(first.issues).toHaveLength(1);
    expect(second.issues).toHaveLength(0);
  });

  /*
   * 내보낸 기록을 남기지 못해도 출고는 이미 큐에 들어간 뒤다. 거기서 멈추면 결과를 말하지
   * 못해 사람은 아무 일도 안 일어난 줄 알고 한 번 더 누른다.
   */
  it('내보낸 기록을 저장하지 못해도 결과를 말한다', async () => {
    const user = userEvent.setup();
    const sent = mount({ lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);

    held.failWrite = 'material-picking-issued';

    await user.click(screen.getByRole('button', { name: '출고 확정' }));

    expect(await screen.findByText('출고를 확정했습니다')).toBeTruthy();
    expect(sent.issues).toHaveLength(1);
  });

  /*
   * ⭐ **확정 화면이 출고번호를 보인다**(ISSUE-QR-01 C5) — 번호를 안 보이면 방금 만든 전표를 가리킬
   *    방법이 없어 관리자 웹을 뒤지거나 사람을 불러야 했다. (008 부터 출고 QR 은 발행하지 않는다.)
   */
  it('출고를 확정하면 서버가 매긴 출고번호를 보인다', async () => {
    const user = userEvent.setup();
    mount({ lines: [line({ pickedQty: 120 })] });
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: '출고 확정' }));

    await screen.findByText('출고를 확정했습니다');
    expect(await screen.findByText(`출고번호 ${ISSUE_NO}`)).toBeTruthy();
  });

  /*
   * ⛔ **큐에 담긴 건은 번호를 지어내지 않는다.** 서버가 아직 매기지 않았다 — 없는 번호를
   *    보이면 작업자가 그 번호로 POP 에서 전표를 찾다가 못 찾는다.
   */
  it('전송 대기로 담긴 출고에는 출고번호를 보이지 않는다', async () => {
    const user = userEvent.setup();
    mount({ lines: [line({ pickedQty: 120 })], issue: 'offline' });
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: '출고 확정' }));

    await screen.findByText('출고를 전송 대기에 저장했습니다');
    expect(screen.queryByText(new RegExp('출고번호'))).toBeNull();
  });

  /*
   * 008 부분 출고 LOT 분할(omf-all-around#289) — 부분 출고한 줄은 서버가 분할 LOT 으로 바꿔 낸다. 떼어 낸 봉지에
   * 붙일 라벨은 POP(P-01-02)에서 찍으므로, 확정 화면이 그 번호를 안내한다(출고 QR 안내는 없다).
   */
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

    expect(await screen.findByText('분할 LOT 1개 — POP 에서 라벨을 출력해 주세요')).toBeTruthy();
    const block = screen.getByRole('group', { name: '원래 LOT → 분할 LOT' });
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
    expect(screen.queryByText(/분할 LOT/u)).toBeNull();
  });

  it('Q1 전송 대기로 담긴 출고는 번호 없이 「전송된 뒤 POP 에서 분할 LOT 라벨」만 말한다', async () => {
    const user = userEvent.setup();
    mount({ lines: [line({ pickedQty: 120 })], issue: 'offline' });
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: '출고 확정' }));

    await screen.findByText('출고를 전송 대기에 저장했습니다');
    expect(
      screen.getByText(
        '부분 출고한 라인은 전송된 뒤 분할 LOT 이 생깁니다. 전송된 뒤 POP 에서 분할 LOT 라벨을 출력해 주세요.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(SPLIT_LOT_NO)).toBeNull();
  });

  /*
   * 단말이 기억하는 것으로는 재시작을 넘지 못한다. 앱을 다시 켜거나 다른 단말로 열면 기억이
   * 비어 있어, 전표 상태로 가르지 않으면 같은 수량이 한 번 더 나간다.
   */
  it('이미 전기된 지시로 들어오면 확정을 막고 그 사실을 말한다', async () => {
    const user = userEvent.setup();
    const sent = mount({
      order: order({ statusCode: 'POSTED' }),
      lines: [line({ pickedQty: 120 })],
    });
    await chooseOrder(user);

    /* 다 집어 놓고 마지막에 막힌 것을 알게 두지 않는다. 진입 자리에서 보여야 한다. */
    expect(
      await screen.findByText('이미 출고가 끝난 지시입니다. 다시 내보낼 수 없습니다.'),
    ).toBeTruthy();

    expect(screen.getByRole('button', { name: '출고 확정' }).hasAttribute('disabled')).toBe(true);
    expect(sent.issues).toHaveLength(0);
  });

  /* 전기된 지시가 목록에 남으면 작업자가 그것을 연다. 서버에서 걸러 오게 한다. */
  it('내 지시 목록은 아직 출고할 수 있는 것만 묻는다', async () => {
    const sent = mount();
    await screen.findByRole('button', { name: /PK-2026-000077/ });

    const url = sent.asked.find((each) => each.includes('/logistics/picking-orders?'));

    expect(url).toBeTruthy();
    expect(new URL(url!).searchParams.get('statusCode')).toBe('REGISTERED');
  });

  /*
   * 피처 021 — 생산 창고 W/O 출고 지시서(LOT 통째)는 「생산창고 출고」(M-01-16)에만 보인다. 이 화면은 그 밖
   * (자재창고 출고 · 생산창고 보충 · 배포 전 지시서)만 묻고, 지시를 고르는 흐름은 그대로다.
   */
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

  /*
   * 한 표에 자재 피킹과 제품 출하 피킹이 함께 산다. 출하 건을 여기서 열면 남의 화면 일감을
   * 자재 출고로 내보내게 된다 - 상세가 이미 같은 축으로 원천 요청을 묻지 않는다.
   */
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

  /*
   * 담당자로 좁히면 담당이 빈 지시가 아무에게도 보이지 않고, 다른 공장 사람이 배정된 지시도
   * 현장에서 사라진다. 공장 밖은 서버가 막으므로 화면이 더 좁힐 까닭이 없다.
   */
  it('목록을 담당자로 좁히지 않는다', async () => {
    const sent = mount();
    await screen.findByRole('button', { name: /PK-2026-000077/ });

    const url = sent.asked.find((each) => each.includes('/logistics/picking-orders?'));

    expect(url).toBeTruthy();
    expect(new URL(url!).searchParams.get('assignedWorkerId')).toBeNull();
  });

  /*
   * 한 쪽만 받으면 뒤쪽 지시가 통째로 빠지는데, 화면은 그것을 받은 지시가 없다고 말한다 -
   * 모자랐다는 신호 없이 사실과 반대되는 문장이 작업자에게 간다.
   */
  it('한 쪽에 담기지 않는 지시도 끝까지 받는다', async () => {
    mount({ orderCount: 101 });

    expect(await screen.findByRole('button', { name: /PK-2026-000101/ })).toBeTruthy();
  });

  /*
   * 쪽 끝은 받은 수로 잰다. 거른 뒤의 수로 재면 버린 만큼 모자라 보여 없는 쪽을 더 묻는다.
   * 빈 쪽 방어가 있어 멎기는 하지만, 그 사이 좁은 회선으로 헛걸음이 나간다.
   */
  it('거른 만큼 없는 쪽을 더 묻지 않는다', async () => {
    const sent = mount({ orderCount: 101 });
    await screen.findByRole('button', { name: /PK-2026-000101/ });

    await waitFor(() => {
      expect(sent.asked.filter((each) => each.includes('/logistics/picking-orders?'))).toHaveLength(
        2,
      );
    });
  });

  /*
   * 셸이 배경으로 담긴 출고를 보내면 큐가 빈다. 보냈는지로 세면 그 순간 담긴 출고를 세는
   * 방어와 함께 꺼져, 다시 열었을 때 같은 수량이 한 번 더 나간다.
   */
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

    await user.click(screen.getByRole('button', { name: '다음 지시' }));
    await chooseOrder(user);

    /*
     * 계획 200 중 120 만 집어 내보낸 «부분 출고»다 — 「끝났다」가 아니라 「집어 둔 것은 다
     * 내보냈고 아직 덜 집은 라인이 있다」가 사실이다(omf-all-around#49).
     */
    expect(
      await screen.findByText(
        '피킹한 수량은 모두 출고했습니다. 아직 피킹이 필요한 라인이 1건 남아 있습니다. 다시 피킹한 후 확정해 주세요.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: '출고 확정' }).hasAttribute('disabled')).toBe(true);
  });

  /* 되돌아온 것은 나간 적이 없다. 빼 두면 다시 내보낼 길이 사라진다. */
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

    await user.click(screen.getByRole('button', { name: '다음 지시' }));
    await chooseOrder(user);

    sent.set({ issue: 'ok' });
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText('출고를 확정했습니다');

    const last = sent.issues[sent.issues.length - 1];

    expect(await last?.json()).toMatchObject({ lines: [{ issueQty: 120 }] });
  });

  /*
   * 더 집어서 또 내보내는 것은 정상 흐름이다. 이미 내보낸 만큼만 빼야 하고, 지시 단위로 막으면
   * 그 흐름이 끊긴다.
   */
  it('더 집어서 또 확정하면 이번에 늘어난 만큼만 나간다', async () => {
    const user = userEvent.setup();
    const sent = mount();
    await chooseOrder(user);
    await pickLine(user, '50');
    await screen.findByText(/피킹했습니다$/);
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText('출고를 확정했습니다');

    await user.click(screen.getByRole('button', { name: '다음 지시' }));
    await chooseOrder(user);
    await waitFor(() => {
      expect(screen.getByText('50/200')).toBeTruthy();
    });

    await pickLine(user, '70');
    await screen.findByText(/피킹했습니다$/);
    await user.click(screen.getByRole('button', { name: '출고 확정' }));
    await screen.findByText('출고를 확정했습니다');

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
    /* 출고가 큐에 실려 서버 응답을 기다리는 동안. */
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(
      screen.queryByText('이 지시의 출고가 이미 전송 대기 중입니다. 연결되면 보냅니다.'),
    ).toBeNull();

    sent.releaseIssue();
    await screen.findByText('출고를 확정했습니다');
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

    await screen.findByText('출고를 확정했습니다');
    expect(sent.issues).toHaveLength(1);
  });

  /*
   * 담기지 못한 것을 내보낸 것으로 세면, 나가지도 않은 양이 셈에 들어가 확정이 영영 잠긴다.
   */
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
    expect(screen.queryByText('이 지시에서 내보낼 것이 남아 있지 않습니다.')).toBeNull();
    expect(screen.queryByText(/피킹한 수량은 모두 출고했습니다/)).toBeNull();
    expect(screen.getByRole('button', { name: '출고 확정' }).hasAttribute('disabled')).toBe(false);
    expect(sent.issues).toHaveLength(0);
  });

  /*
   * 상태로 잠그면 다시 그리기 전의 연타를 놓친다. 장갑 낀 손은 한 틱 안에 두 번 누르고,
   * 멱등키가 다른 두 건이 담기면 서버가 흡수하지 못해 재고가 두 번 움직인다.
   */
  it('같은 틱에 피킹을 세 번 눌러도 한 건만 나간다', async () => {
    const user = userEvent.setup();
    const sent = mount();
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await openManualEntry(user);
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.click(await screen.findByRole('button', { name: '입력' }));
    await screen.findByLabelText(/출고 수량/);
    await user.type(screen.getByLabelText(/출고 수량/), '50');

    const button = screen.getByRole('button', { name: '피킹 기록' });

    button.click();
    button.click();
    button.click();

    await screen.findByText(/피킹했습니다$/);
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

    await screen.findByText('출고를 확정했습니다');
    expect(sent.issues).toHaveLength(1);
  });

  /* 담기지 못하면 집은 것이 어디에도 없다. 말하지 않으면 사람은 집힌 줄 안다. */
  it('피킹을 담지 못하면 그 사실을 말한다', async () => {
    const user = userEvent.setup();
    const sent = mount();
    await chooseOrder(user);

    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await openManualEntry(user);
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.click(await screen.findByRole('button', { name: '입력' }));
    await screen.findByLabelText(/출고 수량/);
    await user.type(screen.getByLabelText(/출고 수량/), '50');

    held.failWrite = 'outbox';
    await user.click(screen.getByRole('button', { name: '피킹 기록' }));

    expect(
      await screen.findByText(
        '이 기기에 저장하지 못했습니다. 저장 공간을 확인하고 다시 시도해 주세요.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/피킹했습니다$/)).toBeNull();
    expect(sent.picks).toHaveLength(0);
  });

  /*
   * 전기된 지시는 아직 출고할 수 있는 것에서 서버가 빼는데, 다시 묻지 않으면 다음 지시로
   * 돌아온 목록에 그대로 남는다 — 작업자가 그것을 다시 열고 같은 수량이 한 번 더 나간다
   * (PICK-ISSUE-01 D1 실기: PK-0003·PK-0004 가 출고 뒤에도 목록에 남았다).
   */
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
    await screen.findByText('출고를 확정했습니다');

    await waitFor(() => {
      expect(listAsks()).toBeGreaterThan(listBefore);
    });
    expect(detailAsks()).toBeGreaterThan(detailBefore);
  });

  /* 아직 서버가 보지 못한 출고다. 목록이 달라질 이유가 없고, 끊긴 자리에서 부르면 실패만 쌓인다. */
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

  /*
   * 수량 구획 끝에 이 라인 피킹 단추가 있고 화면 바닥에는 출고 확정 바가 붙어 있다. 머리를
   * 맞추면 숫자판 높이만큼 밀려 단추가 그 바 아래로 들어가고, 한가운데를 눌러도 바가 받는다
   * (PICK-ISSUE-01 D3 실기: 두 번 무반응). 꼬리를 맞춰 단추를 바 위로 들인다.
   */
  it('LOT 이 맞으면 수량 구획의 꼬리를 화면 안으로 들인다', async () => {
    const user = userEvent.setup();
    const pulled: { text: string; block: string | undefined }[] = [];
    const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');

    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: Element, options?: ScrollIntoViewOptions) {
        pulled.push({ text: this.textContent?.slice(0, 20) ?? '', block: options?.block });
      },
    });

    try {
      mount();
      await chooseOrder(user);
      await user.click(screen.getByRole('button', { name: /ABC-123/ }));
      await openManualEntry(user);
      await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
      await user.click(await screen.findByRole('button', { name: '입력' }));
      await screen.findByLabelText(/출고 수량/);

      /* 스크롤은 구획이 그려진 뒤 효과에서 부른다. 글자가 보이는 순간 바로 재면 그 전일 수 있다. */
      const entry = await waitFor(() => {
        const hit = pulled.find((each) => each.text.includes('ABC-123'));

        expect(hit, '수량 구획을 화면 안으로 들인다').toBeTruthy();
        return hit;
      });

      expect(entry?.block, '꼬리를 맞춘다').toBe('end');
    } finally {
      /* jsdom 에는 이 함수가 없다. 남겨 두면 뒤에 도는 시험이 다른 환경에서 돈다. */
      if (original === undefined) {
        delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
      } else {
        Object.defineProperty(Element.prototype, 'scrollIntoView', original);
      }
    }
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
  /* 가상 LOT — 봉지 하나에 100 EA, 10봉지. */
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
          const body = (await req.clone().json()) as { pickedQty: number };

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
    await openManualEntry(user);
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.click(await screen.findByRole('button', { name: '입력' }));
    await screen.findByLabelText(/출고 수량/);
  };

  it('G2 M-a LOT 재고는 피킹 위치(지시의 출발 창고 · 라인의 위치)만 센다 — 모든 위치를 더하지 않는다', async () => {
    const user = userEvent.setup();
    const { stockUrls } = mountPackaged(scannedLot());
    await scanLot(user);

    await waitFor(() => expect(stockUrls.length).toBeGreaterThan(0));
    expect(Object.fromEntries(stockUrls.at(-1)?.searchParams ?? [])).toMatchObject({
      lotId: '4',
      groupBy: 'LOCATION',
      warehouseId: '11',
      locationId: '21',
    });
  });

  /* 시안 B(사용자 결정 2026-12-02) — 소포장이 있는 LOT 은 소포장 단위로 연다(「− 4 BAG +」). */
  it('시안 B 시작 단위 = 소포장 — 재고 「1000 EA (10봉지)」를 보이고 봉지로 열린다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot());
    await scanLot(user);

    expect(await screen.findByText('1,000 EA (10봉지)')).toBeTruthy(); // 천 단위 쉼표(G2 L20)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '봉지 (100 EA)' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });
    expect(screen.getByRole('button', { name: 'EA' })).toHaveAttribute('aria-pressed', 'false');
    /* 표의 소포장 칸 — 한 것/해야 할 것 봉지. */
    expect(screen.getByText('0/4')).toBeTruthy();
  });

  it('시안 B − / + 로 봉지 수를 고친다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot());
    await scanLot(user);

    await user.click(await screen.findByRole('button', { name: '수량 1 증가' }));
    await user.click(screen.getByRole('button', { name: '수량 1 증가' }));
    await user.click(screen.getByRole('button', { name: '수량 1 감소' }));

    expect((screen.getByLabelText(/출고 수량/) as HTMLInputElement).value).toBe('1');
    expect(await screen.findByText('= 100 EA (100 EA × 1)')).toBeTruthy();
  });

  it('US6-1 「봉지」 골라 3 → 확정 전 「3봉지 = 300 EA」, 본문 300, 남은 「700 EA (7봉지)」', async () => {
    const user = userEvent.setup();
    const { picks } = mountPackaged(scannedLot());
    await scanLot(user);

    await user.click(await screen.findByRole('button', { name: '봉지 (100 EA)' }));
    await user.type(await screen.findByLabelText(/출고 수량/), '3');

    expect(await screen.findByText('= 300 EA (100 EA × 3)')).toBeTruthy(); // 시안 B 환산 줄
    expect(screen.getByText('피킹하면 남는 재고 700 EA (7봉지)')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: '피킹 기록' }));

    await waitFor(() => {
      expect(picks).toHaveLength(1);
    });
    const body = (await picks[0]!.json()) as { pickedQty: number };
    expect(body.pickedQty).toBe(300);
    expect(await screen.findByText('피킹 3봉지 → 남은 재고 700 EA (7봉지)')).toBeTruthy();
  });

  it('US6-4 피킹을 기록하면 칸을 비우고 다시 소포장 단위로 연다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot());
    await scanLot(user);

    await user.click(await screen.findByRole('button', { name: '봉지 (100 EA)' }));
    await user.type(await screen.findByLabelText(/출고 수량/), '3');
    await user.click(screen.getByRole('button', { name: '피킹 기록' }));
    await screen.findByText('피킹 3봉지 → 남은 재고 700 EA (7봉지)');

    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await openManualEntry(user);
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.click(await screen.findByRole('button', { name: '입력' }));

    /* 다음 피킹도 소포장 단위로, 빈 칸으로 다시 연다(시안 B). */
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '봉지 (100 EA)' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
    });
    expect((screen.getByLabelText(/출고 수량/) as HTMLInputElement).value).toBe('');
  });

  it('US6-2 EA 50 → 남는 재고 「650 EA (6봉지 + 50)」', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot(), 700);
    await scanLot(user);

    await user.click(await screen.findByRole('button', { name: 'EA' }));
    await user.type(await screen.findByLabelText(/출고 수량/), '50');

    expect(await screen.findByText('피킹하면 남는 재고 650 EA (6봉지 + 50)')).toBeTruthy();
  });

  it('US6-3 패키징 없는 LOT 은 단위 선택이 없고 재고에 봉지 표기도 없다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot({ package: null }), 25);
    await scanLot(user);

    expect(await screen.findByText('25 EA')).toBeTruthy();
    expect(screen.queryByRole('group', { name: '입력 단위' })).toBeNull();
    expect(screen.queryByText(/봉지/)).toBeNull();
  });

  it('남은 재고보다 많은 봉지는 막는다 — 남은 온전한 봉지 수 기준', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot(), 250);
    await scanLot(user);

    await user.click(await screen.findByRole('button', { name: '봉지 (100 EA)' }));
    await user.type(await screen.findByLabelText(/출고 수량/), '3');

    expect(await screen.findByText('남은 봉지 2을(를) 넘을 수 없습니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: '피킹 기록' })).toBeDisabled();
  });

  it('남은 요청을 넘는 봉지는 EA 로 환산해 막는다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot());
    await scanLot(user);

    await user.click(await screen.findByRole('button', { name: '봉지 (100 EA)' }));
    await user.type(await screen.findByLabelText(/출고 수량/), '5');

    expect(
      await screen.findByText('남은 요청 400 EA (4봉지) 을(를) 넘을 수 없습니다'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: '피킹 기록' })).toBeDisabled();
  });

  it('US1-6 라인의 LOT 번호라도 생애가 대기면 「아직 입하되지 않은 LOT」 로 막는다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot({ lifecycleStatusCode: 'WAITING' }));
    await chooseOrder(user);
    await user.click(screen.getByRole('button', { name: /ABC-123/ }));
    await openManualEntry(user);
    await user.type(await screen.findByLabelText(/LOT 번호/), LOT_NO);
    await user.click(await screen.findByRole('button', { name: '입력' }));

    expect(await screen.findByText('아직 입하되지 않은 LOT')).toBeTruthy();
    expect(screen.queryByLabelText(/출고 수량/)).toBeNull();
  });

  it('US6-1 출고 확정 결과는 넣은 대로 「3봉지」 · 「300 EA」와 LOT 남은 재고를 보인다', async () => {
    const user = userEvent.setup();
    mountPackaged(scannedLot());
    await scanLot(user);

    await user.click(await screen.findByRole('button', { name: '봉지 (100 EA)' }));
    await user.type(await screen.findByLabelText(/출고 수량/), '3');
    await user.click(screen.getByRole('button', { name: '피킹 기록' }));
    await screen.findByText('피킹 3봉지 → 남은 재고 700 EA (7봉지)');

    await user.click(await screen.findByRole('button', { name: '출고 확정' }));

    expect(await screen.findByText('출고를 확정했습니다')).toBeTruthy();
    expect(screen.getByText('3봉지')).toBeTruthy();
    expect(screen.getByText('300 EA')).toBeTruthy();
    expect(screen.getByText('LOT 남은 재고')).toBeTruthy();
    expect(screen.getByText('700 EA (7봉지)')).toBeTruthy();
  });
});

/*
 * 현장 요청(2026-12-10) — LOT 스캔 칸에 포커스가 없어도 스캔이 바로 들어가야 한다. 수량을 넣고
 * 나면 포커스가 수량 칸에 남아, 그대로 다음 LOT 을 스캔하면 LOT 번호가 수량 칸에 들어갔다.
 */
describe('포커스가 스캔 칸에 없을 때의 스캔', () => {
  const LOT_A = 'ABC-123|200|261210|100129|0001';
  /* 품목코드가 숫자로 시작하는 LOT — 앞 숫자가 수량 칸에 먼저 들어간다. */
  const LOT_B = '0092060200|16000|261123|100129|0001';

  const mountTwo = () =>
    mount({
      lines: [
        line({ lotNo: LOT_A }),
        line({
          pickingLineId: 42,
          lineNo: 2,
          lotId: 5,
          itemCode: 'ABC-124',
          itemName: '하우징 커버 B',
          lotNo: LOT_B,
          pickSequenceRank: 2,
        }),
      ],
    });

  /* 화면 아래 숫자판. 수량은 이것으로만 넣는다 - 단말에는 하드웨어 숫자 키가 없다. */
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
    const qty = await screen.findByLabelText(/출고 수량/);
    await user.click(qty);
    await user.click(pad().getByRole('button', { name: '5' }));
    expect(qty).toHaveValue('5');

    return qty;
  };

  it('수량 칸에 포커스가 있어도 다음 LOT 스캔이 그 줄을 연다', async () => {
    const user = userEvent.setup();
    mountTwo();
    const qty = await scanFirst(user);

    /* 수량 칸을 다시 눌러 포커스가 그 칸에 있는 채로 다음 LOT 을 스캔한다. */
    await user.click(qty);
    expect(qty).toHaveFocus();
    await user.keyboard(`${LOT_B}{Enter}`);

    const card = await screen.findByRole('region', { name: '지금 피킹하는 라인' });
    await waitFor(() => {
      expect(within(card).getByText('ABC-124')).toBeTruthy();
    });
    expect(await screen.findByLabelText(/출고 수량/)).toHaveValue('');
    expect(screen.getByLabelText(/LOT 번호/)).toHaveFocus();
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
    expect(await screen.findByLabelText(/출고 수량/)).toHaveValue('');
  });
});
