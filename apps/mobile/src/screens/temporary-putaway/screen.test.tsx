import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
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

/* 소리 · 진동은 화면에 남지 않는다. 무엇을 알렸는지는 부른 것을 모아 본다. */
vi.mock('../../patterns/scan-feedback', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/scan-feedback')>()),
  signal: vi.fn(),
}));

const signals = (): string[] => vi.mocked(signal).mock.calls.map(([kind]) => kind);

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

const page = { page: 0, size: 20, totalElements: 0, totalPages: 1 };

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

/** 작업자가 임시로 둘 자리로 고르는 위치. 재고를 둘 수 있는 맨 아래 위치면 어느 것이든 된다. */
const SPARE = location({
  locationId: 9,
  locationCode: 'TMP-01',
  locationName: '여유 자리',
});

/** 적치 대기. 막 나온 물건이 있던 곳이라 고를 자리에서 뺀다. */
const STAGING = location({
  locationId: 7,
  locationCode: 'STG-01',
  locationName: '적치 대기',
  systemRoleCode: 'PUTAWAY_STAGING',
});

/** 목록은 대체 경로라 접혀 있다. 고르려면 먼저 편다. */
const openList = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: '목록에서 선택' }));
};

/** 목록을 펴서 TMP-01 을 고른다. */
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
  /** 서버가 아는 지시. 앞 화면이 넘긴 스냅숏과 다를 수 있다. */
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

/** 자리는 이 화면에서 고른다. 스캔이 정본이라 스캔으로 잡는다. */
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
  /* 지시는 앞 화면이 들고 온다. 없으면 지어내지 않고 어디서 오는지 알린다. */
  it('지시 없이 열면 어디서 오는지 알리고 아무것도 열지 않는다', async () => {
    mount(null);

    expect(await screen.findByText('적치 지시를 가지고 와 주세요')).toBeTruthy();
    expect(screen.queryByLabelText('임시 위치 코드 스캔')).toBeNull();
  });

  it('넘어온 지시를 보인다', async () => {
    mount({ task: task() });

    expect(await screen.findByText(/PT-2026-0007/)).toBeTruthy();
    expect(screen.getByLabelText('임시 위치 코드 스캔')).toBeTruthy();
  });

  /*
   * 값만 늘어놓으면 어느 것이 품목이고 어느 것이 지시 번호인지 형식을 아는 사람만 읽는다.
   * 둘 다 번호라 자릿수로 가늠하게 된다(배치 규범 9).
   */
  it('대상 지시의 세 값에 각각 이름을 붙인다', async () => {
    mount({ task: task() });
    await screen.findByText(/PT-2026-0007/);

    const fields = document.querySelector('.temporary__task-fields');

    expect([...(fields?.querySelectorAll('dt') ?? [])].map((dt) => dt.textContent)).toEqual([
      '품목',
      '지시 번호',
      '수량',
    ]);
  });

  /*
   * 이 화면은 닫히지 않는다 - 임시 상태를 만들고 끝나며 정위치로 옮기는 일이 남는다. 말하지
   * 않으면 작업자는 적치를 끝낸 것으로 안다.
   */
  it('정위치 이동이 남는다는 것을 먼저 말한다', async () => {
    mount({ task: task() });

    expect(await screen.findByText('임시 적치입니다')).toBeTruthy();
  });

  /*
   * 임시로 둘 자리는 작업자가 고른다 - 재고를 둘 수 있는 위치는 모두 보인다. 적치 대기는
   * 막 나온 물건이 있던 곳이라, 거기로 되돌리면 옮길 대상이 다시 대기에 쌓인다.
   */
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

  /* 실제 적치 위치는 완료된 건에만 채워진다. 또 적으면 두 기록이 남는다. */
  it('이미 적치된 지시는 막고 현재 위치를 보인다', async () => {
    mount({ task: task({ actualLocationId: 5 }) });

    expect(await screen.findByText('이미 임시 적치되었습니다')).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByText('현재 위치 A-01-03')).toBeTruthy();
    });
  });

  /* 서버가 둘 다 비면 막는다. 무엇이 있어야 하는지를 먼저 말한다. */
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

  /* 값이 없으면 고를 것이 없다. 비고로 적게 두고 그 사실을 말한다. */
  it('선택할 사유가 없으면 그 사실을 말하고 선택할 자리를 두지 않는다', async () => {
    mount({ task: task() }, [], { reasons: [] });

    expect(
      await screen.findByText('선택할 사유가 아직 없습니다. 비고에 입력해 주세요.'),
    ).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  /*
   * 값이 있는데 불러오는 동안 잠그면 못 고른다. 설계는 목록이 비어서 왔을 때만 비활성으로
   * 두라고 못 박았다.
   */
  it('사유는 한 번 눌러 고른다', async () => {
    const user = userEvent.setup();
    mount({ task: task() });
    await pickSpare();

    const chosen = await screen.findByRole('radio', { name: '정위치 포화' });
    expect(chosen).not.toBeDisabled();

    await user.click(chosen);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '임시 적치 등록' })).not.toBeDisabled();
    });
  });

  /*
   * 스캐너가 못 읽는 라벨이 있다. 손으로 넣는 길이 없으면 라벨이 상한 자리를 정할 방법이
   * 사라진다 - 정위치가 막혀 여기까지 온 뒤라 물러설 데도 없다.
   */
  it('위치 코드를 손으로 쳐서 잡는다', async () => {
    const user = userEvent.setup();
    mount({ task: task() });

    await screen.findByLabelText('임시 위치 코드 스캔');

    await user.click(screen.getByRole('button', { name: '직접 입력' }));
    await user.type(screen.getByLabelText('임시 위치 코드 스캔'), 'A-01-03');
    await user.click(screen.getByRole('button', { name: '입력한 위치로' }));

    expect((await screen.findAllByText('A-01-03 자재 A열')).length).toBeGreaterThan(0);
  });

  it('스캔한 위치를 임시 위치로 잡는다', async () => {
    const user = userEvent.setup();
    mount({ task: task() });

    await screen.findByLabelText('임시 위치 코드 스캔');
    await openList(user);
    scan('TMP-01');

    /* 확인 줄과 선택칸이 같은 자리를 가리킨다 - 둘이 갈리면 어느 쪽을 믿을지 알 수 없다. */
    expect(await screen.findAllByText('TMP-01 여유 자리')).toHaveLength(2);
    /* 찾았다는 것도 알린다 — 못 찾았을 때만 소리가 났다(PDA 사용성 점검 2-1). */
    expect(signals()).toEqual(['confirm']);
  });

  /*
   * 선택칸이 등록되는 자리와 다른 자리를 가리키면, 화면이 두 자리를 동시에 말하게 된다.
   * 되돌릴 수 없는 재고 위치 기록이라 작업자가 어느 쪽을 믿을지 정할 근거가 있어야 한다.
   */
  it('목록에서 선택한 뒤 스캔하면 선택칸이 스캔한 자리를 가리킨다', async () => {
    const user = userEvent.setup();
    mount({ task: task() });

    await pickFromList(user);
    expect(await screen.findAllByText('TMP-01 여유 자리')).toHaveLength(2);

    scan('A-01-03');

    expect((await screen.findAllByText('A-01-03 자재 A열')).length).toBeGreaterThan(1);
    expect(screen.queryByText('TMP-01 여유 자리')).toBeNull();
  });

  /* 빗나간 스캔에서는 가리킬 자리가 없다. 목록에서 고른 자리를 그대로 보이면 안 된다. */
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

  /*
   * 스캔을 시작했으면 스캔이 정본이다. 찾지 못한 것을 앞서 고른 자리로 되돌리면, 작업자는
   * 자기가 비춘 자리에 넣었다고 믿는데 장부는 다른 자리를 가리킨다 - 실물을 사람이 찾아야 한다.
   */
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

    /* 아무 일도 없었음을 재려면 일이 일어날 시간을 준 뒤에 봐야 한다. */
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '임시 적치 등록' }).hasAttribute('disabled')).toBe(
        true,
      );
    });
    expect(seen).toHaveLength(0);
    expect(screen.queryByText('임시 적치를 기록했습니다')).toBeNull();
  });

  /* 막기만 하고 나갈 길이 없으면 현장이 멈춘다. 빗나간 스캔을 되돌릴 수 있어야 한다. */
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

  /* 확인하지 못한 것을 없는 것으로 말하면 작업자가 라벨을 의심한다. */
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

  /* 사번은 인증이 아니라 귀속이다. 정상 적치와 다른 경로로 보낸다. */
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

  /* 이 화면은 닫히지 않는다. 정위치로 옮기는 것은 다른 화면이 한다. */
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

    expect(await screen.findByText('정위치로 옮기는 것은 이 화면에서 하지 않습니다.')).toBeTruthy();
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

  /*
   * 장갑 낀 손은 한 번 더 누른다. 상태로 잠그면 다시 그리기 전의 연타를 놓쳐, 멱등키가 다른
   * 두 건이 담기고 서버가 흡수하지 못해 같은 임시 적치가 두 번 기록된다.
   */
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

  /* 담기지 못하면 적은 것이 어디에도 없다. 말하지 않으면 사람은 기록된 줄 안다. */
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

  /*
   * 앞 화면이 넘긴 지시는 굳은 스냅숏이다. 등록을 마친 뒤 같은 상태로 다시 들어오면 실제
   * 적치 위치가 여전히 비어 있어, 그것만 보고는 이미 끝난 지시를 또 적는다.
   */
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

  /*
   * 온라인으로 등록하면 담긴 것이 큐에서 빠진다. 그때 서버 상세가 조회에 머물러 있으면
   * 다시 들어온 화면이 등록 전 값을 그대로 보고, 큐도 비어 있어 한 건이 더 나간다.
   */
  it('온라인으로 등록한 뒤 곧바로 다시 들어와도 막는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    let done = false;
    /* 앱에서 화면을 오가는 것은 캐시를 버리지 않는다. 같은 캐시로 재진입을 잰다. */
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
          /* 서버는 등록을 기억한다. 기억하지 않으면 낡은 조회를 잡을 수 없다. */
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

  /* 끊겨 있어 서버가 아직 모르는 등록이다. 큐를 보지 않으면 재진입에 한 건이 더 나간다. */
  it('담아 둔 등록이 있으면 다시 들어와도 막고 그 사실을 말한다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    const first = mount({ task: task() }, [temporaryRoute(seen, true)]);

    await pickSpare();
    await user.type(screen.getByLabelText('비고'), '통로에 둠');
    await user.click(screen.getByRole('button', { name: '임시 적치 등록' }));

    await screen.findByText('임시 적치를 전송 대기에 저장했습니다');
    /*
     * 셸은 서버에 다시 닿을 때도 담긴 것을 보낸다(omf-all-around#440) — 이 시험의 다른 조회가 답하면 같은 건이
     * 한 번 더 나갈 수 있다. 몇 번 나갔는지가 아니라 아래에서 멱등키가 하나인지로 잰다.
     */
    expect(seen.length).toBeGreaterThanOrEqual(1);

    first.unmount();

    mount({ task: task() }, [temporaryRoute(seen, true)]);

    expect(await screen.findByText('이 지시의 임시 적치가 이미 전송 대기 중입니다')).toBeTruthy();

    /*
     * 자리를 고르고 비고를 다시 적어 다른 이유로 잠기지 않게 한 뒤에 잰다. 비워 두면 「사유·비고가
     * 둘 다 비었다」로 잠겨, 큐를 셈에 넣지 않아도 시험이 통과한다.
     */
    await pickSpare();
    await user.type(screen.getByLabelText('비고'), '통로에 둠');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '임시 적치 등록' })).toBeDisabled();
    });

    /*
     * 셸이 담긴 것을 다시 보내므로 요청 수로는 재지 못한다. 같은 멱등키면 서버가 흡수하는
     * 한 건이고, 새 키가 섞이면 두 건이 기록된다.
     */
    const keys = new Set(seen.map((each) => each.headers.get('Idempotency-Key')));

    expect(keys.size).toBe(1);
  });
});

/*
 * 피처 009 — LOT 모드(FR-020 · US4). M-01-05 의 적치 대기 LOT 화면 [임시 적치]가 LOT 을 넘겨 연다. 창고만 고르고
 * 사유를 받지 않으며, 그 창고의 「창고 전체」 자리로 입고한다.
 */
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
    expect(radios.map((each) => each.closest('label')?.textContent ?? '')).toEqual([
      expect.stringContaining('원자재창고'),
      expect.stringContaining('외부창고'),
      expect.stringContaining('부자재창고'),
    ]);
    expect(screen.getByText(messages.temporaryPutaway.lot.designatedCount('2'))).toBeTruthy();
    expect(screen.getByText(messages.temporaryPutaway.lot.noDesignated)).toBeTruthy();
    expect(screen.getByText(messages.temporaryPutaway.lot.notice)).toBeTruthy();
    expect(screen.queryByText(messages.temporaryPutaway.reason.legend)).toBeNull();
    expect(screen.queryByLabelText('임시 위치 코드 스캔')).toBeNull();
    /* 정상 LOT 은 미리 고르지 않는다. */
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
