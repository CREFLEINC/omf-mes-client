import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  createTestQueryClient,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { useWorkerSession } from '../../patterns/worker-session';
import { signal } from '../../patterns/scan-feedback';
import { TemporaryPutawayScreen } from './screen';

vi.mock('../../patterns/scan-feedback', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/scan-feedback')>()),
  signal: vi.fn(),
}));

const signals = (): string[] => vi.mocked(signal).mock.calls.map(([kind]) => kind);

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

const page = { page: 0, size: 20, total: 0, totalElements: 0, totalPages: 1 };

const task = (overrides: Record<string, unknown> = {}) => ({
  putawayTaskId: 90,
  putawayTaskNo: 'PT-2026-0007',
  goodsReceiptLineId: 12,
  itemId: 31,
  lotId: 4,
  taskQty: 120,
  uomId: 9,
  fromLocationId: 1,
  allowedLocations: [
    { locationId: 5, locationCode: 'A-01-03', locationName: 'A-01-03', locationLevelCode: 'CELL' },
  ],
  warehouseId: 2,
  priorityNo: 1,
  statusCode: 'PENDING',
  ...overrides,
});

const location = (overrides: Record<string, unknown> = {}) => ({
  locationId: 5,
  warehouseId: 2,
  locationCode: 'A-01-03',
  locationName: '자재 A열',
  aliasName: null,
  locationLevelCode: 'CELL',
  isLeaf: true,
  systemRoleCode: null,
  hasItemRestriction: false,
  isActive: true,
  ...overrides,
});

const SPARE = location({
  locationId: 9,
  locationCode: 'TMP-01',
  locationName: '여유 자리',
});

const STAGING = location({
  locationId: 7,
  locationCode: 'STG-01',
  locationName: '적치 대기',
  systemRoleCode: 'PUTAWAY_STAGING',
});

const openList = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: '목록에서 선택' }));
};

const pickFromList = async (user: ReturnType<typeof userEvent.setup>) => {
  await screen.findByLabelText('임시 위치 코드 스캔');
  await openList(user);
  await user.click(await screen.findByRole('combobox', { name: '목록에서 선택' }));
  await user.click(await screen.findByRole('option', { name: /TMP-01/ }));
};

const codeValue = (code: string, name: string) => ({
  codeValueId: 1,
  codeGroupId: 5,
  code,
  codeName: name,
  displayOrder: 1,
  isActive: true,
});

interface Options {
  reasons?: unknown[];
  locations?: unknown[];
  fresh?: unknown;
}

const routes = (options: Options = {}): StubRoute[] => [
  {
    match: (req) => new URL(req.url).pathname === '/mdm/locations',
    respond: (req) => {
      const code = new URL(req.url).searchParams.get('locationCode');
      const all = options.locations ?? [location(), SPARE];

      return jsonResponse({
        items:
          code === null
            ? all
            : all.filter((each) => (each as { locationCode: string }).locationCode === code),
        page,
      });
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/code-values',
    respond: () =>
      jsonResponse({ items: options.reasons ?? [codeValue('FULL', '정위치 포화')], page }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/uoms',
    respond: () => jsonResponse({ items: [{ uomId: 9, uomCode: 'EA' }], page }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/logistics/putaway-tasks/90',
    respond: () => jsonResponse(options.fresh ?? task()),
  },
];

const SignedIn = ({ children }: { children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();

  useEffect(() => {
    if (worker === null) {
      signIn({ workerNo: '900028', workerName: '김철수' });
    }
  }, [signIn, worker]);

  return worker === null ? null : children;
};

const mount = (
  state: unknown,
  extra: StubRoute[] = [],
  options: Options = {},
  queryClient?: ReturnType<typeof createTestQueryClient>,
) =>
  renderWithProviders(
    <MemoryRouter initialEntries={[{ pathname: '/temporary-putaway', state }]}>
      <SignedIn>
        <TemporaryPutawayScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch: createStubFetch([...extra, ...routes(options)]), queryClient },
  );

const scan = (code: string) => {
  const field = screen.getByLabelText('임시 위치 코드 스캔') as HTMLInputElement;
  field.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, code);
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
};

const pickSpare = async () => {
  await screen.findByLabelText('임시 위치 코드 스캔');
  scan('TMP-01');
  await screen.findByText('TMP-01 여유 자리');
};

beforeEach(() => {
  held.failWrite = null;
  store.clear();
  localStorage.clear();
  vi.mocked(signal).mockClear();
});

describe('임시 위치 적재 화면', () => {
  it('지시 없이 열면 어디서 오는지 알리고 아무것도 열지 않는다', async () => {
    mount(null);

    expect(await screen.findByText('적치 요청을 먼저 선택해 주세요')).toBeTruthy();
    expect(screen.queryByLabelText('임시 위치 코드 스캔')).toBeNull();
  });

  it('넘어온 지시를 보인다', async () => {
    mount({ task: task() });

    expect(await screen.findByText(/PT-2026-0007/)).toBeTruthy();
    expect(screen.getByLabelText('임시 위치 코드 스캔')).toBeTruthy();
  });

  it('대상 지시의 세 값에 각각 이름을 붙인다', async () => {
    mount({ task: task() });
    await screen.findByText(/PT-2026-0007/);

    const card = screen.getByRole('group', { name: messages.taskFlow.header.label });

    expect([...card.querySelectorAll('dt')].map((dt) => dt.textContent)).toEqual([
      '품목',
      '수량',
      '요청 번호',
    ]);
  });

  it('작업 카드에 임시 적치임을 표시하고 안내 문장은 두지 않는다', async () => {
    mount({ task: task() });
    await screen.findByText(/PT-2026-0007/);

    const card = screen.getByRole('group', { name: messages.taskFlow.header.label });

    expect(within(card).getByText('임시 적치')).toBeTruthy();
    expect(screen.queryByText(/정위치 이동은 별도로/)).toBeNull();
  });

  it('스캔 칸이 작업 카드보다 위에 있다', async () => {
    mount({ task: task() });

    const scan = await screen.findByLabelText('임시 위치 코드 스캔');
    const card = screen.getByRole('group', { name: messages.taskFlow.header.label });

    expect(scan.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('목록에 둘 수 있는 위치를 보이고 적치 대기는 뺀다', async () => {
    const user = userEvent.setup();
    mount({ task: task() }, [], { locations: [location(), SPARE, STAGING] });

    await screen.findByLabelText('임시 위치 코드 스캔');
    await openList(user);
    await user.click(await screen.findByRole('combobox', { name: '목록에서 선택' }));

    expect(await screen.findByRole('option', { name: /TMP-01/ })).toBeTruthy();
    expect(screen.getByRole('option', { name: /A-01-03/ })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /STG-01/ })).toBeNull();
  });

  it('이미 적치된 지시는 막고 현재 위치를 보인다', async () => {
    mount({ task: task({ actualLocationId: 5 }) });

    expect(await screen.findByText('이미 임시 적치되었습니다')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByText('현재 위치 A-01-03')).toBeTruthy();
    });
  });

  it('사유와 비고가 둘 다 비면 등록을 막고 무엇이 필요한지 말한다', async () => {
    mount({ task: task() });
    await pickSpare();

    expect(await screen.findByText('사유를 선택하거나 비고를 입력해 주세요')).toBeTruthy();
    expect(screen.getByRole('button', { name: '임시 적치 등록' }).hasAttribute('disabled')).toBe(
      true,
    );
  });

  it('비고만 적어도 등록할 수 있다', async () => {
    const user = userEvent.setup();
    mount({ task: task() });

    await pickSpare();
    await user.type(screen.getByLabelText('비고'), '통로에 둠');

    expect(screen.getByRole('button', { name: '임시 적치 등록' }).hasAttribute('disabled')).toBe(
      false,
    );
  });

  it('선택할 사유가 없으면 그 사실을 말하고 선택할 자리를 두지 않는다', async () => {
    mount({ task: task() }, [], { reasons: [] });

    expect(
      await screen.findByText('선택할 사유가 아직 없습니다. 비고에 입력해 주세요.'),
    ).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('사유는 한 번 눌러 고른다', async () => {
    const user = userEvent.setup();
    mount({ task: task() });
    await pickSpare();

    const chosen = await screen.findByRole('radio', { name: '정위치 포화' });
    expect(chosen).not.toBeDisabled();

    await user.click(chosen);

    expect(chosen).toBeChecked();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '임시 적치 등록' })).not.toBeDisabled();
    });
  });

  it('스캔한 위치를 임시 위치로 잡는다', async () => {
    const user = userEvent.setup();
    mount({ task: task() });

    await screen.findByLabelText('임시 위치 코드 스캔');
    await openList(user);
    scan('TMP-01');

    expect(await screen.findAllByText('TMP-01 여유 자리')).toHaveLength(2);
    expect(signals()).toEqual(['confirm']);
  });

  it('목록에서 선택한 뒤 스캔하면 선택칸이 스캔한 자리를 가리킨다', async () => {
    const user = userEvent.setup();
    mount({ task: task() });

    await pickFromList(user);
    expect(await screen.findAllByText('TMP-01 여유 자리')).toHaveLength(2);

    scan('A-01-03');

    expect((await screen.findAllByText('A-01-03 자재 A열')).length).toBeGreaterThan(1);
    expect(screen.queryByText('TMP-01 여유 자리')).toBeNull();
  });

  it('목록에서 선택한 뒤 스캔이 빗나가면 선택한 자리를 가리키지 않는다', async () => {
    const user = userEvent.setup();
    mount({ task: task() });

    await pickFromList(user);
    scan('Z-99');

    await screen.findByText('Z-99 위치를 이 창고에서 찾지 못했습니다');
    expect(screen.queryByText('TMP-01 여유 자리')).toBeNull();
  });

  it('이 창고에 없는 코드를 스캔하면 찾지 못했다고 말한다', async () => {
    mount({ task: task() });

    await screen.findByLabelText('임시 위치 코드 스캔');
    scan('Z-99');

    expect(await screen.findByText('Z-99 위치를 이 창고에서 찾지 못했습니다')).toBeTruthy();
  });

  it('목록에서 선택한 뒤 스캔이 빗나가면 선택한 자리로 등록하지 않는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ task: task() }, [
      {
        match: (req) =>
          new URL(req.url).pathname === '/logistics/putaway-tasks/90:complete-temporary',
        respond: (req) => {
          seen.push(req.clone());
          return jsonResponse(task({ actualLocationId: 9 }));
        },
      },
    ]);

    await pickFromList(user);
    await user.type(screen.getByLabelText('비고'), '통로에 둠');
    scan('Z-99');

    expect(await screen.findByText('Z-99 위치를 이 창고에서 찾지 못했습니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: '임시 적치 등록' }).hasAttribute('disabled')).toBe(
      true,
    );

    await user.click(screen.getByRole('button', { name: '임시 적치 등록' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '임시 적치 등록' }).hasAttribute('disabled')).toBe(
        true,
      );
    });
    expect(seen).toHaveLength(0);
    expect(screen.queryByText('임시 적치를 기록했습니다')).toBeNull();
  });

  it('빗나간 스캔 뒤 목록에서 선택하면 다시 등록할 수 있다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ task: task() }, [
      {
        match: (req) =>
          new URL(req.url).pathname === '/logistics/putaway-tasks/90:complete-temporary' &&
          req.method === 'POST',
        respond: (req) => {
          seen.push(req.clone());
          return jsonResponse(task({ actualLocationId: 9 }));
        },
      },
    ]);

    await screen.findByLabelText('비고');
    await user.type(screen.getByLabelText('비고'), '통로에 둠');
    scan('Z-99');
    await screen.findByText('Z-99 위치를 이 창고에서 찾지 못했습니다');

    await openList(user);
    await user.click(await screen.findByRole('combobox', { name: '목록에서 선택' }));
    await user.click(await screen.findByRole('option', { name: /TMP-01/ }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '임시 적치 등록' }).hasAttribute('disabled')).toBe(
        false,
      );
    });

    await user.click(screen.getByRole('button', { name: '임시 적치 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    expect((await seen[0]!.json()) as { actualLocationId: number }).toMatchObject({
      actualLocationId: 9,
    });
  });

  it('위치 조회가 실패하면 찾지 못했다고 말하지 않는다', async () => {
    mount({ task: task() }, [
      {
        match: (req) =>
          new URL(req.url).pathname === '/mdm/locations' &&
          new URL(req.url).searchParams.get('locationCode') !== null,
        respond: () => jsonResponse({ message: '실패' }, { status: 500 }),
      },
    ]);

    await screen.findByLabelText('임시 위치 코드 스캔');
    scan('TMP-01');

    expect(await screen.findByText(messages.httpError.loadServer)).toBeTruthy();
    expect(screen.queryByText('TMP-01 위치를 이 창고에서 찾지 못했습니다')).toBeNull();
    expect(screen.getByRole('button', { name: '임시 적치 등록' }).hasAttribute('disabled')).toBe(
      true,
    );
  });

  it('등록은 임시 경로로 사번과 멱등키를 실어 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ task: task() }, [
      {
        match: (req) =>
          new URL(req.url).pathname === '/logistics/putaway-tasks/90:complete-temporary' &&
          req.method === 'POST',
        respond: (req) => {
          seen.push(req.clone());
          return jsonResponse(task({ actualLocationId: 9 }));
        },
      },
    ]);

    await pickSpare();
    await user.type(screen.getByLabelText('비고'), '통로에 둠');
    await user.click(screen.getByRole('button', { name: '임시 적치 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    expect(seen[0]?.headers.get('X-Worker-No')).toBe('900028');
    expect(seen[0]?.headers.get('Idempotency-Key')).toBeTruthy();

    const body = (await seen[0]!.json()) as {
      actualLocationId: number;
      remarks: string;
      reasonCode: unknown;
    };

    expect(body.actualLocationId).toBe(9);
    expect(body.remarks).toBe('통로에 둠');
    expect(body.reasonCode).toBeNull();
    expect(await screen.findByText('임시 적치를 기록했습니다')).toBeTruthy();
  });

  it('정위치 이동을 여기서 하지 않는다고 말한다', async () => {
    const user = userEvent.setup();
    mount({ task: task() }, [
      {
        match: (req) =>
          new URL(req.url).pathname === '/logistics/putaway-tasks/90:complete-temporary',
        respond: () => jsonResponse(task({ actualLocationId: 9 })),
      },
    ]);

    await pickSpare();
    await user.type(screen.getByLabelText('비고'), '통로에 둠');
    await user.click(screen.getByRole('button', { name: '임시 적치 등록' }));

    expect(await screen.findByText('정위치 이동은 별도로 진행해 주세요.')).toBeTruthy();
  });
  const tempRoute = (seen: Request[]): StubRoute => ({
    match: (req) =>
      new URL(req.url).pathname === '/logistics/putaway-tasks/90:complete-temporary' &&
      req.method === 'POST',
    respond: (req) => {
      seen.push(req.clone());
      return jsonResponse(task({ actualLocationId: 9 }));
    },
  });

  it('같은 틱에 등록을 세 번 눌러도 한 건만 나간다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ task: task() }, [tempRoute(seen)]);

    await pickSpare();
    await user.type(screen.getByLabelText('비고'), '통로에 둠');

    const button = screen.getByRole('button', { name: '임시 적치 등록' });

    button.click();
    button.click();
    button.click();

    await screen.findByText('임시 적치를 기록했습니다');
    expect(seen).toHaveLength(1);
  });

  it('담아 두지 못하면 기록되지 않았다고 말한다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount({ task: task() }, [tempRoute(seen)]);

    await pickSpare();
    await user.type(screen.getByLabelText('비고'), '통로에 둠');

    held.failWrite = 'outbox';
    await user.click(screen.getByRole('button', { name: '임시 적치 등록' }));

    expect(await screen.findByText('임시 적치를 저장하지 못했습니다')).toBeTruthy();
    expect(screen.queryByText('임시 적치를 기록했습니다')).toBeNull();
    expect(seen).toHaveLength(0);
  });
});

describe('임시 위치 적재 화면 — 같은 지시를 두 번 적지 않는다', () => {
  const temporaryRoute = (seen: Request[], fail = false): StubRoute => ({
    match: (req) =>
      new URL(req.url).pathname === '/logistics/putaway-tasks/90:complete-temporary' &&
      req.method === 'POST',
    respond: (req) => {
      seen.push(req.clone());

      if (fail) {
        throw new TypeError('Failed to fetch');
      }

      return jsonResponse(task({ actualLocationId: 9 }));
    },
  });

  it('서버가 이미 적치됐다고 하면 넘겨받은 스냅숏이 비어 있어도 막는다', async () => {
    const user = userEvent.setup();
    mount({ task: task() }, [], { fresh: task({ actualLocationId: 9 }) });

    await pickSpare();
    await user.type(screen.getByLabelText('비고'), '통로에 둠');

    expect(await screen.findByText('이미 임시 적치되었습니다')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '임시 적치 등록' })).toBeDisabled();
    });
  });

  it('온라인으로 등록한 뒤 곧바로 다시 들어와도 막는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    let done = false;
    const cache = createTestQueryClient();
    const first = mount(
      { task: task() },
      [
        {
          match: (req) =>
            new URL(req.url).pathname === '/logistics/putaway-tasks/90:complete-temporary' &&
            req.method === 'POST',
          respond: (req) => {
            seen.push(req.clone());
            done = true;
            return jsonResponse(task({ actualLocationId: 9 }));
          },
        },
        {
          match: (req) => new URL(req.url).pathname === '/logistics/putaway-tasks/90',
          respond: () => jsonResponse(done ? task({ actualLocationId: 9 }) : task()),
        },
      ],
      {},
      cache,
    );

    await pickSpare();
    await user.type(screen.getByLabelText('비고'), '통로에 둠');
    await user.click(screen.getByRole('button', { name: '임시 적치 등록' }));

    await screen.findByText('임시 적치를 기록했습니다');
    expect(seen).toHaveLength(1);

    first.unmount();

    mount(
      { task: task() },
      [
        {
          match: (req) =>
            new URL(req.url).pathname === '/logistics/putaway-tasks/90:complete-temporary' &&
            req.method === 'POST',
          respond: (req) => {
            seen.push(req.clone());
            return jsonResponse(task({ actualLocationId: 9 }));
          },
        },
        {
          match: (req) => new URL(req.url).pathname === '/logistics/putaway-tasks/90',
          respond: () => jsonResponse(task({ actualLocationId: 9 })),
        },
      ],
      {},
      cache,
    );

    await pickSpare();
    await user.type(screen.getByLabelText('비고'), '통로에 둠');

    expect(await screen.findByText('이미 임시 적치되었습니다')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '임시 적치 등록' })).toBeDisabled();
    });
    expect(seen).toHaveLength(1);
  });

  it('담아 둔 등록이 있으면 다시 들어와도 막고 그 사실을 말한다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    const first = mount({ task: task() }, [temporaryRoute(seen, true)]);

    await pickSpare();
    await user.type(screen.getByLabelText('비고'), '통로에 둠');
    await user.click(screen.getByRole('button', { name: '임시 적치 등록' }));

    await screen.findByText('임시 적치를 전송 대기에 저장했습니다');
    expect(seen.length).toBeGreaterThanOrEqual(1);

    first.unmount();

    mount({ task: task() }, [temporaryRoute(seen, true)]);

    expect(await screen.findByText('이 요청의 임시 적치가 이미 전송 대기 중입니다')).toBeTruthy();

    await pickSpare();
    await user.type(screen.getByLabelText('비고'), '통로에 둠');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '임시 적치 등록' })).toBeDisabled();
    });

    const keys = new Set(seen.map((each) => each.headers.get('Idempotency-Key')));

    expect(keys.size).toBe(1);
  });
});

describe('임시 위치 적재 — LOT 모드(피처 009)', () => {
  const pendingLot = (overrides: Record<string, unknown> = {}) => ({
    lotId: 41,
    lotNo: 'RM-LOT-0103',
    itemId: 31,
    itemCode: 'RM-1001',
    itemName: '수지A',
    qty: 1000,
    uomCode: 'EA',
    lotStatusCode: 'NORMAL',
    inboundLotId: 5,
    inboundLotNo: 'IL-20261117-0005',
    ...overrides,
  });

  const handoff = (
    lot = pendingLot(),
    temporaryWarehouses: unknown[] = [
      { warehouseId: 2, warehouseName: '원자재창고', isDefect: false, designatedCount: 2 },
      { warehouseId: 3, warehouseName: '외부창고', isDefect: false, designatedCount: 1 },
      { warehouseId: 4, warehouseName: '부자재창고', isDefect: false, designatedCount: 0 },
    ],
  ) => ({
    pendingLot: {
      lotId: lot.lotId,
      lotNo: lot.lotNo,
      found: true,
      eligible: true,
      lot,
      temporaryWarehouses,
    },
  });

  const temporaryRoute = (seen: Request[]): StubRoute => ({
    match: (req) =>
      /^\/logistics\/putaway-pending-lots\/\d+:putaway-temporary$/.test(
        new URL(req.url).pathname,
      ) && req.method === 'POST',
    respond: (req) => {
      seen.push(req.clone());
      return jsonResponse(
        {
          goodsReceiptId: 301,
          goodsReceiptNo: 'GR-20261118-0004',
          lotId: 41,
          lotNo: 'RM-LOT-0103',
          qty: 1000,
          uomCode: 'EA',
          warehouseId: 2,
          warehouseName: '원자재창고',
          locationId: 80,
          locationCode: 'WH01-SYS-WHOLE',
          locationPath: '원자재창고 › 창고 전체',
          putawayModeCode: 'TEMPORARY',
          itemDesignationAdded: false,
        },
        { status: 201 },
      );
    },
  });

  it('US4-1 창고를 서버가 준 차례로 보이고, 사유 칸 · 위치 스캔이 없다', async () => {
    mount(handoff());

    const radios = await screen.findAllByRole('radio');
    expect(radios.map((each) => each.textContent ?? '')).toEqual([
      expect.stringContaining('원자재창고'),
      expect.stringContaining('외부창고'),
      expect.stringContaining('부자재창고'),
    ]);
    expect(screen.getByText(messages.temporaryPutaway.lot.designatedCount('2'))).toBeTruthy();
    expect(screen.getByText(messages.temporaryPutaway.lot.noDesignated)).toBeTruthy();
    expect(screen.queryByText(/창고 전체 위치로 입고됩니다/)).toBeNull();
    expect(screen.queryByText(messages.temporaryPutaway.reason.legend)).toBeNull();
    expect(screen.queryByLabelText('임시 위치 코드 스캔')).toBeNull();
    expect(screen.getByRole('button', { name: '임시 적치 등록' })).toBeDisabled();
    expect(screen.getByText(messages.temporaryPutaway.lot.locked)).toBeTruthy();
  });

  it('US4-2·Q11 창고를 고르고 [임시 적치 등록] 한 번으로 `:putaway-temporary {warehouseId}` 를 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount(handoff(), [temporaryRoute(seen)]);

    await user.click(await screen.findByRole('radio', { name: /원자재창고/ }));
    expect(
      screen.getByText(messages.temporaryPutaway.lot.chosen('원자재창고', '1000 EA')),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '임시 적치 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    expect(new URL(seen[0]!.url).pathname).toBe(
      '/logistics/putaway-pending-lots/41:putaway-temporary',
    );
    const body = (await seen[0]!.json()) as Record<string, unknown>;
    expect(body.warehouseId).toBe(2);
    expect(body).not.toHaveProperty('reasonCode');
    expect(body).not.toHaveProperty('remarks');
    expect(seen[0]!.headers.get('X-Worker-No')).toBe('900028');
    expect(await screen.findByText(messages.temporaryPutaway.sent.title)).toBeTruthy();
    expect(screen.getByText('입고 GR-20261118-0004')).toBeTruthy();
  });

  it('US4-4 불량 LOT 에 불량창고가 하나뿐이면 미리 골라 두고 불량창고만 고른다고 말한다', async () => {
    mount(
      handoff(pendingLot({ lotStatusCode: 'DEFECTIVE' }), [
        { warehouseId: 9, warehouseName: '불량창고', isDefect: true, designatedCount: 1 },
      ]),
    );

    expect(await screen.findByRole('radio', { name: /불량창고/ })).toBeChecked();
    expect(screen.getByText(messages.temporaryPutaway.lot.defectOnly)).toBeTruthy();
    expect(screen.getByRole('button', { name: '임시 적치 등록' })).not.toBeDisabled();
  });
});
