import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  createTestQueryClient,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { itemRoutes } from '../../test/master-routes';
import { rememberPlant } from '../../patterns/plant';
import { useWorkerSession } from '../../patterns/worker-session';
import { signal } from '../../patterns/scan-feedback';
import { PutawayScreen } from './screen';

const store = vi.hoisted(() => new Map<string, string>());
/** 소리는 화면에 남지 않는다. 울렸는지를 재려면 세는 수밖에 없다. */
const tone = vi.hoisted(() => ({ played: 0 }));

vi.mock('../../patterns/error-tone', () => ({
  playErrorTone: () => {
    tone.played += 1;
  },
}));

/* 소리 · 진동은 화면에 남지 않는다. 무엇을 알렸는지는 부른 것을 모아 본다. */
vi.mock('../../patterns/scan-feedback', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/scan-feedback')>()),
  signal: vi.fn(),
}));

const signals = (): string[] => vi.mocked(signal).mock.calls.map(([kind]) => kind);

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

const LOT_NO = 'RM-LOT-0007';

const location = (overrides: Record<string, unknown> = {}) => ({
  locationId: 5,
  warehouseId: 2,
  locationCode: 'A-01-03',
  locationName: '자재 A열',
  isActive: true,
  ...overrides,
});

const OTHER = location({ locationId: 9, locationCode: 'B-02-01', locationName: '자재 B열' });
const FROM = location({ locationId: 1, locationCode: 'DOCK-1', locationName: '입하장' });

interface Options {
  tasks?: unknown[];
  /** 피처 009 — 적치 대기 LOT(지시 없음). 주지 않으면 없다. */
  pendingLots?: unknown[];
  locations?: unknown[];
  workers?: unknown[];
  tasksStatus?: number;
}

const routes = (options: Options = {}): StubRoute[] => [
  {
    match: (req) => new URL(req.url).pathname === '/logistics/putaway-pending-lots',
    respond: () =>
      jsonResponse({
        items: options.pendingLots ?? [],
        page: { page: 1, size: 100, total: (options.pendingLots ?? []).length },
      }),
  },
  /*
   * LOT 확인(피처 009) — 지시가 있는 LOT 은 HAS_TASK 로 답해 지금 지시 경로(#272)로 연다. 모르는 라벨은
   * 찾지 못함.
   */
  {
    match: (req) => new URL(req.url).pathname === '/logistics/putaway-pending-lots:lookup',
    respond: (req) => {
      const lotNo = new URL(req.url).searchParams.get('lotNo') ?? '';
      return jsonResponse(
        lotNo === LOT_NO
          ? {
              lotId: 4,
              lotNo,
              found: true,
              eligible: false,
              reasonCode: 'HAS_TASK',
              putawayTaskIds: [90],
            }
          : { lotNo, found: false, eligible: false },
      );
    },
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/workers',
    respond: () =>
      jsonResponse({
        items: options.workers ?? [
          {
            workerId: 77,
            workerNo: '900028',
            workerName: '김철수',
            businessUnitId: 1,
            plantId: 1,
            statusCode: 'ACTIVE',
          },
        ],
        page,
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/logistics/putaway-tasks',
    respond: () =>
      options.tasksStatus === undefined
        ? jsonResponse({ items: options.tasks ?? [task()], page })
        : jsonResponse({ message: '실패' }, { status: options.tasksStatus }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/locations',
    respond: (req) => {
      const code = new URL(req.url).searchParams.get('locationCode');
      const all = options.locations ?? [location(), OTHER, FROM];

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
    match: (req) => new URL(req.url).pathname === '/mdm/uoms',
    respond: () => jsonResponse({ items: [{ uomId: 9, uomCode: 'EA' }], page }),
  },
  ...itemRoutes([
    {
      itemId: 31,
      itemCode: 'RM-1001',
      itemName: '수지A',
      fifoPolicyCode: 'FEFO',
      itemTypeCode: 'RAW_MATERIAL',
    },
  ]),
  {
    match: (req) => new URL(req.url).pathname === '/trace/lots/4',
    respond: () =>
      jsonResponse({
        lot: { lotId: 4, lotNo: LOT_NO, itemId: 31, lotTypeCode: 'MATERIAL' },
        externalIdentifiers: [],
        holds: [],
      }),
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

/** 임시 적치 화면이 무엇을 받는지만 비춘다. 인계 내용은 DOM 에 남지 않는다. */
const HandoffProbe = () => {
  const routed = useLocation();
  const state = routed.state as { location?: unknown; pendingLot?: { lotNo?: string } } | null;

  return (
    <>
      <p>{state !== null && 'location' in state ? '위치 넘김' : '위치 안 넘김'}</p>
      {state?.pendingLot === undefined ? null : <p>{`LOT 넘김 ${state.pendingLot.lotNo ?? ''}`}</p>}
    </>
  );
};

const mount = (
  extra: StubRoute[] = [],
  options: Options = {},
  queryClient = createTestQueryClient(),
) =>
  renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <Routes>
          <Route path="/" element={<PutawayScreen />} />
          <Route path="/temporary-putaway" element={<HandoffProbe />} />
          <Route path="/putaway-history" element={<p>적치 기록 화면</p>} />
        </Routes>
      </SignedIn>
    </MemoryRouter>,
    { fetch: createStubFetch([...extra, ...routes(options)]), queryClient },
  );

const into = (field: HTMLInputElement, value: string) => {
  field.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value);
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
};

const scan = (code: string) => {
  into(screen.getByLabelText(/위치 코드 스캔/) as HTMLInputElement, code);
};

/** 위치가 통과해야 이 칸이 선다. 설계가 스캔을 두 단계로 두었다. */
const scanLot = async (lotNo: string) => {
  into((await screen.findByLabelText(/LOT 라벨 스캔/)) as HTMLInputElement, lotNo);
};

const chooseTask = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: /RM-1001/ }));
  await screen.findByLabelText(/위치 코드 스캔/);
};

/** 위치까지 통과시키고 LOT 까지 맞춰 적치 단추를 여는 데까지. */
const readyToRecord = async (user: ReturnType<typeof userEvent.setup>) => {
  await chooseTask(user);
  scan('A-01-03');
  await screen.findByText('이 품목의 보관 위치입니다');
  await scanLot(LOT_NO);
  await waitFor(() => {
    expect(screen.getByRole('button', { name: '적치 완료' })).not.toBeDisabled();
  });
};

beforeEach(() => {
  token.value = null;
  held.failWrite = null;
  tone.played = 0;
  vi.mocked(signal).mockClear();
  store.clear();
  localStorage.clear();
});

describe('적치 화면', () => {
  /*
   * 비우고 물으면 남의 지시까지 온다. 끝낸 지시까지 함께 오면 같은 자리를 두 번 다녀온다.
   */
  /*
   * 단추 안에 값을 넣으면 단추 글자 규격을 따라가 지시 제목과 보관 위치가 같은
   * 무게로 보인다. 카드로 세워 제목과 부가를 갈라 둔다.
   */
  it('적치 지시를 카드로 세워 제목과 부가를 가른다', async () => {
    mount();

    const pick = await screen.findByRole('button', { name: /PT-2026-0007/ });

    expect(pick.querySelector('dl')?.textContent).toContain('PT-2026-0007');
    /* 집는 것이 먼저 읽혀야 한다. 넷이 같은 무게로 서면 무엇을 집는지 눈이 먼저 잡지 못한다. */
    expect(pick.querySelectorAll('strong')).toHaveLength(1);
    expect(pick.querySelector('strong')?.textContent).toContain('RM-1001');
  });

  /*
   * 값만 늘어놓으면 어느 것이 품목이고 어느 것이 지시 번호인지 형식을 아는 사람만 읽는다.
   * 같은 자리에 셋이 서고 둘은 번호라, 자릿수로 가늠하게 된다.
   */
  it('네 값에 각각 이름을 붙인다', async () => {
    mount();

    const pick = await screen.findByRole('button', { name: /PT-2026-0007/ });
    const fields = pick.querySelector('dl');

    expect([...(fields?.querySelectorAll('dt') ?? [])].map((dt) => dt.textContent)).toEqual([
      '품목',
      '지시 번호',
      '수량',
      '보관 위치',
    ]);
  });

  /*
   * 단위를 못 받으면 수량 뒤가 그냥 비어 40 이 마흔 개인지 마흔 킬로그램인지 가릴 수 없다.
   * 한 목록에 EA 와 KG 가 섞여 서므로 자릿수로도 가늠하지 못한다.
   */
  it('단위를 못 받으면 없다고 말한다', async () => {
    mount([
      {
        match: (req) => new URL(req.url).pathname === '/mdm/uoms',
        respond: () => {
          throw new TypeError('Failed to fetch');
        },
      },
    ]);

    const pick = await screen.findByRole('button', { name: /PT-2026-0007/ });

    await waitFor(() => {
      expect(pick.textContent).toContain('단위 없음');
    });
  });

  /*
   * 코드만 보이면 무엇을 집는지 알려면 코드를 외우고 있어야 한다. 이름만 보이면 실물 라벨과
   * 눈으로 대조할 수 없다 - 라벨에 찍히는 것은 코드다. 둘을 함께 보인다.
   */
  it('품목을 이름과 코드로 함께 보인다', async () => {
    mount();

    const pick = await screen.findByRole('button', { name: /PT-2026-0007/ });

    await waitFor(() => {
      expect(pick.textContent).toContain('수지A(RM-1001)');
    });
  });

  /*
   * 연결이 끊기면 목록은 캐시에서 뜨는데 품목 이름은 못 받는다. 빈 글자로 적으면 구분자만
   * 남아, 사람은 품목이 원래 없는 줄로 읽는다 - 실기에서 일곱 줄이 통째로 그렇게 섰다.
   * 적치는 물건을 들고 자리에 넣는 일이라 무슨 자재인지 모르면 할 수 없다.
   */
  it('품목 이름을 못 받으면 그 사실을 말한다', async () => {
    mount([
      {
        match: (request) => /^\/mdm\/items\/\d+$/.test(new URL(request.url).pathname),
        respond: () => {
          throw new TypeError('Failed to fetch');
        },
      },
    ]);

    const pick = await screen.findByRole('button', { name: /PT-2026-0007/ });

    await waitFor(() => {
      expect(pick.textContent).toContain('연결되면 표시됩니다');
    });
  });

  /* omf-all-around#26 — 적치에는 담당자가 없어 담당자로 거르지 않는다. */
  it('사번 확인 뒤 담당자 없이 적치 대기 상태로 묻는다', async () => {
    const seen: URL[] = [];
    mount([
      {
        match: (req) => new URL(req.url).pathname === '/logistics/putaway-tasks',
        respond: (req) => {
          seen.push(new URL(req.url));
          return jsonResponse({ items: [task()], page });
        },
      },
    ]);

    await screen.findByRole('button', { name: /RM-1001/ });

    expect(seen[0]?.searchParams.has('assignedWorkerId')).toBe(false);
    expect(seen[0]?.searchParams.get('statusCode')).toBe('PENDING');
  });

  /* 지시 번호는 라벨에 없다. 품목과 수량이 있어야 손에 든 것과 눈으로 맞춘다. */
  it('목록에 품목과 수량을 보인다', async () => {
    mount();

    expect(await screen.findByText(/RM-1001/)).toBeTruthy();
    expect(screen.getByText(/120 EA/)).toBeTruthy();
  });

  it('사번의 작업자를 찾지 못하면 목록을 열지 않는다', async () => {
    mount([], { workers: [] });

    expect(await screen.findByText('900028 사번의 작업자를 찾지 못했습니다')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /RM-1001/ })).toBeNull();
  });

  /* 확인하지 못한 것을 지시가 없는 것으로 말하지 않는다. */
  it('지시 조회 실패를 지시 없음으로 말하지 않는다', async () => {
    mount([], { tasksStatus: 500 });

    /* 서버가 답을 못 준 것이다. 연결을 보라고 하면 멀쩡한 망을 뒤진다(#1187). */
    expect(await screen.findByText(messages.httpError.loadServer)).toBeTruthy();
    expect(screen.queryByText(messages.putaway.direct.none)).toBeNull();
  });

  /*
   * 실기(#1198) - 등록이 끊기기 전에 받은 「0건」이 남아, 다시 묻다 거절된 뒤에도 「받은 적치
   * 지시가 없습니다」가 떴다. 지금 확인하지 못한 것을 없다고 말하지 않는다.
   */
  it('앞서 0건을 받았어도 다시 묻다 실패하면 지시 없음이라고 하지 않는다', async () => {
    const queryClient = createTestQueryClient();
    const options: Options = { tasks: [] };
    mount([], options, queryClient);

    expect(await screen.findByText(messages.putaway.direct.none)).toBeTruthy();

    options.tasksStatus = 500;
    await queryClient.refetchQueries({ queryKey: ['putaway-tasks'] });

    expect(await screen.findByText(messages.httpError.loadServer)).toBeTruthy();
    expect(screen.queryByText(messages.putaway.direct.none)).toBeNull();
  });

  it('사번 조회에 닿지 못하면 연결을 확인하라고 한다', async () => {
    mount([
      {
        match: (req) => new URL(req.url).pathname === '/mdm/workers',
        respond: () => Promise.reject(new TypeError('Failed to fetch')),
      },
    ]);

    expect(
      await screen.findByText('사번을 확인할 수 없습니다. 연결을 확인해 주세요.'),
    ).toBeTruthy();
    /* 지시 조회는 사번이 풀려야 나간다. 실패 옆에 불러오는 중이 남으면 기다리게 된다(#1198). */
    expect(screen.queryByText('적치 지시를 불러오는 중입니다')).toBeNull();
  });

  /*
   * 실기 실측(#1187) - 서버는 닿았고 단말 토큰이 무효라 401 이었는데 화면은 연결을 보라고 했다.
   * 토큰 확인까지 거절되면 새 QR 이 필요하다는 말은 셸이 한 번만 한다(#1198 - 화면이 사번·지시
   * 조회마다 달아 두 번 떴다). 화면은 연결을 보라고도, 만료라고도 따로 말하지 않는다.
   */
  it('사번 조회가 거절되고 토큰도 무효면 연결 탓도 만료도 화면이 따로 말하지 않는다', async () => {
    await rememberPlant(3);
    const denied = { errors: [{ scope: 'screen', code: 'PERMISSION_DENIED', message: '거절' }] };
    let probed = false;
    mount([
      {
        match: (req) => new URL(req.url).pathname === '/mdm/workers',
        respond: (req) => {
          /* 토큰 확인은 공장을 싣고 묻는다. 그것까지 거절돼야 토큰이 죽은 것이다. */
          if (new URL(req.url).searchParams.get('plantId') === '3') {
            probed = true;
          }

          return jsonResponse(denied, { status: 401 });
        },
      },
    ]);

    await waitFor(() => {
      expect(probed).toBe(true);
      expect(screen.queryByText(messages.httpError.deviceRejected)).toBeNull();
    });
    expect(screen.queryByText(messages.httpError.deviceExpired)).toBeNull();
    expect(screen.queryByText('사번을 확인할 수 없습니다. 연결을 확인해 주세요.')).toBeNull();
    expect(screen.queryByText('적치 지시를 불러오는 중입니다')).toBeNull();
  });

  it('지시를 선택하면 보관 위치를 코드로 보인다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseTask(user);

    expect(await screen.findByText('보관 위치 A-01-03')).toBeTruthy();
  });

  /*
   * 위치만 맞으면 통과시키면 손에 든 것이 그 지시의 자재인지 아무도 확인하지 않는다. 설계가
   * 스캔을 두 단계로 둔 이유다.
   */
  it('위치가 통과해야 LOT 을 묻는다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseTask(user);

    expect(screen.queryByLabelText(/LOT 라벨 스캔/)).toBeNull();

    scan('A-01-03');
    await screen.findByText('이 품목의 보관 위치입니다');

    expect(await screen.findByLabelText(/LOT 라벨 스캔/)).toBeTruthy();
  });

  it('보관 위치와 지시 LOT 이 맞으면 적치를 연다', async () => {
    const user = userEvent.setup();
    mount();
    await readyToRecord(user);

    /* 위치와 같은 틀 — 제목은 읽은 LOT, 본문은 판정. 맞으면 스캔 칸을 접는다(사용자 지정). */
    expect(screen.getByText(LOT_NO)).toBeTruthy();
    expect(screen.getByText('지시 LOT 과 일치합니다')).toBeTruthy();
    expect(screen.queryByLabelText(/LOT 라벨 스캔/)).toBeNull();
  });

  /* 맞춘 LOT 은 [LOT 재스캔]으로만 다시 연다 — 칸이 다시 서고, 다시 맞추기 전에는 적치가 닫힌다. */
  it('LOT 재스캔으로 스캔 칸을 다시 연다', async () => {
    const user = userEvent.setup();
    mount();
    await readyToRecord(user);

    await user.click(screen.getByRole('button', { name: 'LOT 재스캔' }));

    expect(await screen.findByLabelText(/LOT 라벨 스캔/)).toBeTruthy();
    expect(screen.queryByText('지시 LOT 과 일치합니다')).toBeNull();
    expect(screen.getByRole('button', { name: '적치 완료' })).toBeDisabled();
  });

  /* 다른 자재를 얹으면 그 뒤로 재고가 있다는 자리에 없다. */
  it('지시의 LOT 이 아니면 적치할 수 없다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseTask(user);

    scan('A-01-03');
    await screen.findByText('이 품목의 보관 위치입니다');
    await scanLot('RM-LOT-9999');

    /* 읽은 값이 함께 보여야 잘못 읽은 것인지 다른 LOT 인지 가릴 수 있다 — 배너 제목이 읽은 값이다. */
    expect(await screen.findByText('이 지시의 LOT 이 아닙니다')).toBeTruthy();
    expect(screen.getByText('RM-LOT-9999')).toBeTruthy();
    /* 맞지 않으면 곧바로 다시 읽어야 하므로 칸을 남긴다. */
    expect(screen.getByLabelText(/LOT 라벨 스캔/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '적치 완료' })).toBeDisabled();
  });

  /* 다른 곳에 두면 다음 사람이 찾지 못한다. 서버도 막는다. */
  it('보관 위치가 아닌 곳을 스캔하면 막고 보관 위치를 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseTask(user);

    scan('B-02-01');

    expect(await screen.findByText('이 품목의 보관 위치(A-01-03)가 아닙니다')).toBeTruthy();
    expect(screen.queryByLabelText(/LOT 라벨 스캔/)).toBeNull();
  });

  /*
   * 임시 적치로 넘어가는 이유는 이 자리에 둘 수 없어서다. 그 자리를 함께 넘기면 다음 화면이
   * 임시 목적지로 고른 채 열려, 막혔던 그 자리에 임시 적치가 기록된다.
   */
  it('임시 적치로 넘길 때 막힌 위치는 넘기지 않는다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseTask(user);

    scan('B-02-01');
    await screen.findByText('이 품목의 보관 위치(A-01-03)가 아닙니다');

    await user.click(screen.getByRole('button', { name: '임시 위치 적재로 이동' }));

    expect(await screen.findByText('위치 안 넘김')).toBeTruthy();
  });

  /*
   * 장갑 낀 손은 단말을 허리에 매달고 읽는다. 화면에만 적으면 사람은 통과한 줄 알고 다음
   * 동작으로 넘어간다(공유계약 D-2 · §6).
   */
  it('막힌 위치를 스캔하면 소리로도 알린다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseTask(user);

    scan('B-02-01');
    await screen.findByText('이 품목의 보관 위치(A-01-03)가 아닙니다');

    expect(tone.played).toBeGreaterThan(0);
  });

  /* 막혔을 때만 소리가 나면 조용한 것이 통과인지 못 들은 것인지 알 수 없다(PDA 사용성 점검 2-1). */
  it('보관 위치를 스캔하면 실패음 대신 받아들였다는 신호를 낸다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseTask(user);

    scan('A-01-03');
    await screen.findByText('이 품목의 보관 위치입니다');

    expect(tone.played).toBe(0);
    await waitFor(() => {
      expect(signals()).toEqual(['confirm']);
    });
  });

  it('이 창고에 없는 코드를 스캔하면 찾지 못했다고 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseTask(user);

    scan('Z-99-99');

    expect(await screen.findByText('Z-99-99 위치를 이 창고에서 찾지 못했습니다')).toBeTruthy();
  });

  /* 보관 위치를 정하지 않은 품목은 이 창고 어디든 둔다 — 확인 단추는 없어졌다(서버 #906). */
  it('둘 곳이 정해지지 않았으면 어디든 받고 곧바로 LOT 을 묻는다', async () => {
    const user = userEvent.setup();
    mount([], { tasks: [task({ allowedLocations: [] })] });
    await chooseTask(user);

    scan('B-02-01');

    expect(
      await screen.findByText('보관 위치를 정하지 않은 품목입니다. 이 창고 어디든 둘 수 있습니다'),
    ).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByLabelText(/위치 코드 스캔/)).toBeNull();
    });
    expect(screen.getByRole('button', { name: '위치 재스캔' })).toBeTruthy();
    expect(await screen.findByLabelText(/LOT 라벨 스캔/)).toBeTruthy();
  });

  it('둘 곳이 여럿이면 그 중 아무 데나 받는다', async () => {
    const user = userEvent.setup();
    mount([], {
      tasks: [
        task({
          allowedLocations: [
            {
              locationId: 5,
              locationCode: 'A-01-03',
              locationName: 'A-01-03',
              locationLevelCode: 'CELL',
            },
            {
              locationId: 9,
              locationCode: 'B-02-01',
              locationName: 'B-02-01',
              locationLevelCode: 'CELL',
            },
          ],
        }),
      ],
    });
    await chooseTask(user);

    expect(await screen.findByText('보관 위치 A-01-03 외 1곳')).toBeTruthy();

    scan('B-02-01');

    expect(await screen.findByText('이 품목의 보관 위치입니다')).toBeTruthy();
  });

  /*
   * 잔액을 받지 못한 것은 부딪치는 것이 없다는 뜻이 아니다. 빈 목록으로 판정하면 혼적이 막힌
   * 자리가 조회 실패 한 번에 열린다.
   */
  /*
   * ⭐ 스캔으로 위치가 정해지면 스캔 칸을 접고, 판정 줄의 [위치 재스캔]으로만 다시 연다(사용자 지정).
   *   칸이 남으면 다음에 읽는 라벨이 위치 칸으로 들어갈 수 있다.
   */
  it('위치가 정해지면 스캔 칸을 접고 재스캔으로 다시 연다', async () => {
    const user = userEvent.setup();
    mount([]);
    await chooseTask(user);

    scan('A-01-03');
    await screen.findByText('이 품목의 보관 위치입니다');

    /* 자리 내용까지 확인돼 판정이 선 뒤에 접힌다. */
    await waitFor(() => {
      expect(screen.queryByLabelText(/위치 코드 스캔/)).toBeNull();
    });
    /* 읽은 위치는 배너 제목(주 정보)으로 한 번만 선다 — 따로 떠 있던 위치 줄은 없다. */
    expect(screen.getAllByText('A-01-03 · 자재 A열')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: '위치 재스캔' }));

    expect(await screen.findByLabelText(/위치 코드 스캔/)).toBeTruthy();
    expect(screen.queryByText('이 품목의 보관 위치입니다')).toBeNull();
  });

  /*
   * ⭐ 보관 위치가 아니면 **스캔 칸을 남긴다**(사용자 지정) — 곧바로 다른 자리를 읽어야 한다. 읽은
   *   위치는 판정 배너 한 줄에 함께 서고, 임시로 두는 길은 안내 글과 버튼으로 갈린다.
   */
  it('보관 위치가 아니면 스캔 칸을 남기고 임시 적재로 가는 버튼을 보인다', async () => {
    const user = userEvent.setup();
    mount([], {
      locations: [
        location(),
        location({ locationId: 9, locationCode: 'B-02-01', locationName: '자재 B열' }),
        FROM,
      ],
    });
    await chooseTask(user);

    scan('B-02-01');

    expect(await screen.findByText('이 품목의 보관 위치(A-01-03)가 아닙니다')).toBeTruthy();
    expect(screen.getByLabelText(/위치 코드 스캔/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '위치 재스캔' })).toBeNull();
    /* T054 — 막지 않고 확인을 묻는다. 임시 위치 적재로 가는 길도 남는다. */
    expect(screen.getByText(messages.putaway.direct.verdict.UNDESIGNATED)).toBeTruthy();
    expect(screen.getByRole('button', { name: '이 위치에 적치' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /임시/ })).toBeNull();
    expect(screen.getByRole('button', { name: '임시 위치 적재로 이동' })).toBeTruthy();
  });

  /* 못 찾은 코드는 정해진 위치가 아니다 — 칸을 접지 않고 그 자리에서 고쳐 읽게 한다. */
  it('못 찾은 위치 코드면 스캔 칸을 남긴다', async () => {
    const user = userEvent.setup();
    mount([]);
    await chooseTask(user);

    scan('NO-SUCH');

    expect(await screen.findByText(/NO-SUCH 위치를 이 창고에서 찾지 못했습니다/)).toBeTruthy();
    expect(screen.getByLabelText(/위치 코드 스캔/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '위치 재스캔' })).toBeNull();
  });

  /*
   * 사람이 만든 위치에서 목록 선택을 함께 열면 라벨을 읽지 않고 화면만 보고 적치가 끝난다.
   * 「창고 전체」에는 스캔할 라벨이 없어 반대로 목록만 연다.
   */
  it('사람이 만든 위치로 가면 스캔만 연다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseTask(user);

    expect(screen.queryByRole('combobox', { name: /적치 위치/ })).toBeNull();
  });

  it('둘 곳이 「창고 전체」 하나면 목록으로 고른다', async () => {
    const user = userEvent.setup();
    const whole = location({
      locationId: 7,
      locationCode: 'SYS-WHOLE',
      locationName: '창고 전체',
      systemRoleCode: 'WAREHOUSE_WHOLE',
    });
    mount([], {
      tasks: [
        task({
          allowedLocations: [
            {
              locationId: 7,
              locationCode: 'SYS-WHOLE',
              locationName: '창고 전체',
              locationLevelCode: 'ZONE',
            },
          ],
        }),
      ],
      locations: [whole, FROM],
    });
    await user.click(await screen.findByRole('button', { name: /RM-1001/ }));

    expect(await screen.findByRole('combobox', { name: /적치 위치/ })).toBeTruthy();
    expect(screen.queryByLabelText(/위치 코드 스캔/)).toBeNull();
  });

  /* 사번은 인증이 아니라 귀속이다. 없으면 서버가 요청 자체를 받지 않는다. */
  it('완료는 실제 위치와 업무 기준일을 실어 지시 경로로 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([
      {
        match: (req) =>
          new URL(req.url).pathname === '/logistics/putaway-tasks/90:complete' &&
          req.method === 'POST',
        respond: (req) => {
          seen.push(req.clone());
          return jsonResponse(task({ actualLocationId: 5 }));
        },
      },
    ]);
    await readyToRecord(user);
    await user.click(screen.getByRole('button', { name: '적치 완료' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    expect(seen[0]?.headers.get('X-Worker-No')).toBe('900028');
    expect(seen[0]?.headers.get('Idempotency-Key')).toBeTruthy();

    const body = (await seen[0]!.json()) as {
      actualLocationId: number;
      businessDate: string;
    };

    expect(body.actualLocationId).toBe(5);
    expect(body).not.toHaveProperty('confirmedNoRule');
    expect(body.businessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    /*
     * 목록 위 결과 띠 한 곳에만 선다 — 아래 「적치됨」 줄은 지웠다(피처 011 · 적치 기록 화면으로 옮김).
     * 전에는 띠와 「적치됨」 줄 두 곳이었다(omf-all-around#272).
     */
    expect(await screen.findAllByText('A-01-03에 적치했습니다')).toHaveLength(1);
  });

  /*
   * 연속 작업이다. 한 건마다 화면이 끝나면 다음 지시를 고르러 매번 되돌아와야 한다. 설계는
   * 건별로 저장하고 마지막에 한 번 마친다.
   */
  it('한 건을 적치하면 목록에 쌓고 다음 지시를 고르게 한다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([completeRoute(seen)]);
    await readyToRecord(user);

    await user.click(screen.getByRole('button', { name: '적치 완료' }));

    /* 쌓이던 「적치됨」 목록 대신 결과 띠가 방금 한 1건을 말한다(피처 011). */
    expect(await screen.findByText(/에 적치했습니다$/)).toBeTruthy();
    expect(screen.queryByText(/적치됨/)).toBeNull();
    expect(await screen.findByRole('button', { name: /RM-1001/ })).toBeTruthy();
    /* 목록에는 화면만 닫던 단추가 없다(omf-all-around#272). 닫기는 위 ← · 홈 아이콘이다. */
    expect(screen.queryByRole('button', { name: '적치 완료' })).toBeNull();
  });

  /*
   * 목록을 그대로 두면 방금 끝낸 지시가 그 자리에 서 있다. 다시 골라 같은 자리에 두 번
   * 적치하면 재고가 두 번 움직인다.
   */
  it('적치를 마치면 지시 목록을 다시 읽는다', async () => {
    const user = userEvent.setup();
    const asked: URL[] = [];
    mount([
      completeRoute([]),
      {
        match: (req) => new URL(req.url).pathname === '/logistics/putaway-tasks',
        respond: (req) => {
          asked.push(new URL(req.url));
          return jsonResponse({ items: asked.length > 1 ? [] : [task()], page });
        },
      },
    ]);
    await readyToRecord(user);

    await user.click(screen.getByRole('button', { name: '적치 완료' }));

    expect(await screen.findByText(messages.putaway.direct.none)).toBeTruthy();
  });

  /*
   * 화면만 닫던 [적치 완료]는 기록 단추로 오해됐다(omf-all-around#272). 목록에는 단추가 없고, 기록은
   * 지시를 연 뒤의 [적치 완료]가 한다.
   */
  it('목록에는 마치는 단추가 없다', async () => {
    mount();

    await screen.findByRole('button', { name: /RM-1001/ });

    expect(screen.queryByRole('button', { name: '적치 완료' })).toBeNull();
  });
  const completeRoute = (seen: Request[]): StubRoute => ({
    match: (req) =>
      new URL(req.url).pathname === '/logistics/putaway-tasks/90:complete' && req.method === 'POST',
    respond: (req) => {
      seen.push(req.clone());
      return jsonResponse(task({ actualLocationId: 5 }));
    },
  });

  /*
   * 장갑 낀 손은 한 번 더 누른다. 상태로 잠그면 다시 그리기 전의 연타를 놓쳐, 멱등키가 다른
   * 두 건이 담기고 서버가 흡수하지 못해 같은 적치가 두 번 기록된다.
   */
  it('같은 틱에 완료를 세 번 눌러도 한 건만 나간다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([completeRoute(seen)]);
    await readyToRecord(user);

    const button = screen.getByRole('button', { name: '적치 완료' });

    button.click();
    button.click();
    button.click();

    await screen.findByText(/에 적치했습니다$/);
    expect(seen).toHaveLength(1);
  });

  /* 담기지 못하면 적은 것이 어디에도 없다. 말하지 않으면 사람은 기록된 줄 안다. */
  it('담아 두지 못하면 기록되지 않았다고 말한다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([completeRoute(seen)]);
    await readyToRecord(user);

    held.failWrite = 'outbox';
    await user.click(screen.getByRole('button', { name: '적치 완료' }));

    expect(await screen.findByText('적치를 저장하지 못했습니다')).toBeTruthy();
    expect(screen.queryByText(/에 적치했습니다$/)).toBeNull();
    expect(seen).toHaveLength(0);
  });
});

/* 004 생산 창고 보충(omf-all-around#230) — 창고 보충 수령에서 생긴 지시(screens/M-putaway.md). */
const replenishmentTask = task({
  goodsReceiptLineId: null,
  shopfloorReceiptLineId: 55,
  originCode: 'REPLENISHMENT_RECEIPT',
});

const replenishmentList: StubRoute = {
  match: (req) => new URL(req.url).pathname === '/logistics/putaway-tasks',
  respond: () => jsonResponse({ items: [replenishmentTask], page }),
};

const completeWith = (movedQty: number): StubRoute => ({
  match: (req) =>
    new URL(req.url).pathname === '/logistics/putaway-tasks/90:complete' && req.method === 'POST',
  respond: () => jsonResponse({ ...replenishmentTask, actualLocationId: 5, movedQty }),
});

describe('적치 화면 — 창고 보충 지시(004)', () => {
  it('US6-2 창고 보충 수령에서 생긴 지시는 원천 한 줄 「창고 보충」을 붙이고, 구매 입고 지시는 지금과 같다', async () => {
    mount([replenishmentList]);

    const pick = await screen.findByRole('button', { name: /PT-2026-0007/ });
    expect(pick.textContent).toContain('원천 창고 보충');
  });

  it('구매 입고 지시는 원천 줄을 붙이지 않는다(지금과 같음)', async () => {
    mount();

    const pick = await screen.findByRole('button', { name: /PT-2026-0007/ });
    expect(pick.textContent).not.toContain('원천');
  });

  it('US6-4 남은 재고만 옮겼으면(movedQty < 지시 수량) 「남은 N 만 옮겼습니다」', async () => {
    const user = userEvent.setup();
    mount([replenishmentList, completeWith(20)]);
    await readyToRecord(user);
    await user.click(screen.getByRole('button', { name: '적치 완료' }));

    expect(
      await screen.findByText('적치 대기에 남은 20 EA 만 옮겼습니다(나머지는 먼저 출고됨)'),
    ).toBeTruthy();
  });

  it('US6-4 옮길 재고가 없었으면(movedQty 0) 「지시를 닫았습니다」', async () => {
    const user = userEvent.setup();
    mount([replenishmentList, completeWith(0)]);
    await readyToRecord(user);
    await user.click(screen.getByRole('button', { name: '적치 완료' }));

    expect(await screen.findByText('옮길 재고가 없어 지시를 닫았습니다')).toBeTruthy();
  });
});

describe('적치 화면 — 원천 요청번호(004, 서버 S7e)', () => {
  it('US6-2 창고 보충 지시는 원천 줄에 요청번호를 붙인다', async () => {
    mount([
      {
        match: (req) => new URL(req.url).pathname === '/logistics/putaway-tasks',
        respond: () =>
          jsonResponse({
            items: [{ ...replenishmentTask, originDocumentNo: 'MIR-2026-000777' }],
            page,
          }),
      },
    ]);

    const pick = await screen.findByRole('button', { name: /PT-2026-0007/ });
    expect(pick.textContent).toContain('원천 창고 보충(MIR-2026-000777)');
  });

  it('구매 입고 지시는 입고 번호가 와도 지금과 같이 원천 줄을 붙이지 않는다', async () => {
    mount([
      {
        match: (req) => new URL(req.url).pathname === '/logistics/putaway-tasks',
        respond: () =>
          jsonResponse({
            items: [task({ originCode: 'GOODS_RECEIPT', originDocumentNo: 'GR-2026-000123' })],
            page,
          }),
      },
    ]);

    const pick = await screen.findByRole('button', { name: /PT-2026-0007/ });
    expect(pick.textContent).not.toContain('원천');
    expect(pick.textContent).not.toContain('GR-2026-000123');
  });
});

/* 019 반납 입고(omf-all-around#367) — 적치 대기로 받은 반납 줄의 지시(T019 · 실제 앱 확인 F-02). */
describe('적치 화면 — 반납 입고 지시(019)', () => {
  it('US2-4·Q8 반납 입고로 생긴 지시는 원천 줄 「반납 입고(MR-…)」을 붙인다', async () => {
    mount([
      {
        match: (req) => new URL(req.url).pathname === '/logistics/putaway-tasks',
        respond: () =>
          jsonResponse({
            items: [
              task({
                goodsReceiptLineId: null,
                originCode: 'MATERIAL_RETURN',
                originDocumentNo: 'MR-20261128-0001',
              }),
            ],
            page,
          }),
      },
    ]);

    const pick = await screen.findByRole('button', { name: /PT-2026-0007/ });
    expect(pick.textContent).toContain('원천 반납 입고(MR-20261128-0001)');
  });
});

/*
 * omf-all-around#272 — 목록에서 자재 LOT 라벨을 스캔하면 그 지시가 열리고, 맞는 위치를 스캔하면 단추
 * 없이 기록된다.
 */
describe('목록 LOT 스캔으로 연 적치 지시', () => {
  const lotRoute = (asked: URL[] = []): StubRoute => ({
    match: (req) => new URL(req.url).pathname === '/trace/lots',
    respond: (req) => {
      const url = new URL(req.url);
      asked.push(url);
      return jsonResponse({
        items:
          url.searchParams.get('lotNo') === LOT_NO
            ? [{ lotId: 4, lotNo: LOT_NO, itemId: 31, lotTypeCode: 'MATERIAL' }]
            : [],
        page,
      });
    },
  });

  /* LOT 으로 묻는 지시 조회만 따로 답한다. 목록 조회는 기본 경로가 받는다. */
  const lotTasksRoute = (items: unknown[], asked: URL[] = []): StubRoute => ({
    match: (req) => {
      const url = new URL(req.url);
      return url.pathname === '/logistics/putaway-tasks' && url.searchParams.has('lotId');
    },
    respond: (req) => {
      asked.push(new URL(req.url));
      return jsonResponse({ items, page });
    },
  });

  const completeRoute = (seen: Request[]): StubRoute => ({
    match: (req) =>
      /^\/logistics\/putaway-tasks\/\d+:complete$/.test(new URL(req.url).pathname) &&
      req.method === 'POST',
    respond: (req) => {
      seen.push(req.clone());
      return jsonResponse(task({ actualLocationId: 5 }));
    },
  });

  const scanListLot = async (code: string) => {
    into((await screen.findByLabelText(/자재 LOT 스캔/)) as HTMLInputElement, code);
  };

  it('LOT 을 스캔하면 지시가 열리고 맞는 위치를 스캔하면 단추 없이 기록한다', async () => {
    const seen: Request[] = [];
    const asked: URL[] = [];
    mount([lotRoute(), lotTasksRoute([task()], asked), completeRoute(seen)]);
    await screen.findByRole('button', { name: /RM-1001/ });

    await scanListLot(LOT_NO);

    /* LOT 은 확인된 채로 열린다 - LOT 스캔 칸이 없다. */
    expect(await screen.findByText('목록에서 스캔한 LOT 입니다')).toBeTruthy();
    expect(screen.queryByLabelText(/LOT 라벨 스캔/)).toBeNull();
    expect(screen.queryByRole('button', { name: '적치 완료' })).toBeNull();
    expect(screen.getByText('맞는 위치를 스캔하면 바로 기록합니다')).toBeTruthy();
    expect(asked[0]?.searchParams.get('lotId')).toBe('4');
    expect(asked[0]?.searchParams.get('statusCode')).toBe('PENDING');

    scan('A-01-03');

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    const body = (await seen[0]!.json()) as { actualLocationId: number };
    expect(body.actualLocationId).toBe(5);
    /* 목록 위 배너가 무엇을 어디에 두었는지 말한다 — 아래 「적치됨」 줄은 없다(피처 011). */
    expect(await screen.findAllByText('A-01-03에 적치했습니다')).toHaveLength(1);
    expect(await screen.findByLabelText(/자재 LOT 스캔/)).toBeTruthy();
    /* LOT 을 받았다 · 기록됐다 — 스캔마다 신호 하나(위치 스캔은 기록 결과가 신호다). */
    expect(tone.played).toBe(0);
    expect(signals()).toEqual(['confirm', 'confirm']);
  });

  it('보관 위치가 아닌 곳을 스캔하면 기록하지 않는다', async () => {
    const seen: Request[] = [];
    mount([lotRoute(), lotTasksRoute([task()]), completeRoute(seen)]);
    await screen.findByRole('button', { name: /RM-1001/ });
    await scanListLot(LOT_NO);
    await screen.findByText('목록에서 스캔한 LOT 입니다');

    scan('B-02-01');

    /* T054 — 확인 전에는 기록하지 않는다. */
    expect(await screen.findByText(messages.putaway.direct.notYetRecorded)).toBeTruthy();
    expect(seen).toHaveLength(0);
    expect(tone.played).toBeGreaterThan(0);
  });

  /*
   * 피처 009 T054 · FR-017b — 서버는 지시 적치를 허용 위치 밖이라고 막지 않는다. 단말은 확인 한 번 뒤 기록하고, 「지정 품목만
   * 받기」 위치라 서버가 거절하면 그 판정 문구를 보인다.
   */
  it('FR-017b·T054 보관 위치 밖은 [미지정 위치 적치]를 누르면 그 위치로 기록한다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([lotRoute(), lotTasksRoute([task()]), completeRoute(seen)]);
    await screen.findByRole('button', { name: /RM-1001/ });
    await scanListLot(LOT_NO);
    await screen.findByText('목록에서 스캔한 LOT 입니다');
    scan('B-02-01');

    await user.click(await screen.findByRole('button', { name: '이 위치에 적치' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    const body = (await seen[0]!.json()) as { actualLocationId: number };
    expect(body.actualLocationId).toBe(9);
  });

  it('FR-017b·T054 [다시 스캔]은 위치 칸을 다시 열고 기록하지 않는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([lotRoute(), lotTasksRoute([task()]), completeRoute(seen)]);
    await screen.findByRole('button', { name: /RM-1001/ });
    await scanListLot(LOT_NO);
    await screen.findByText('목록에서 스캔한 LOT 입니다');
    scan('B-02-01');

    await user.click(await screen.findByRole('button', { name: '다시 스캔' }));

    expect(screen.queryByText(messages.putaway.direct.verdict.UNDESIGNATED)).toBeNull();
    expect(screen.getByLabelText(/위치 코드 스캔/)).toBeTruthy();
    expect(seen).toHaveLength(0);
  });

  it('FR-017b·T054 「지정 품목만 받기」 위치라 서버가 LOCATION_ITEM_RESTRICTED 로 거절하면 그 판정 문구를 보인다', async () => {
    const user = userEvent.setup();
    mount([
      lotRoute(),
      lotTasksRoute([task()]),
      {
        match: (req) =>
          /^\/logistics\/putaway-tasks\/\d+:complete$/.test(new URL(req.url).pathname) &&
          req.method === 'POST',
        respond: () =>
          jsonResponse(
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
          ),
      },
    ]);
    await screen.findByRole('button', { name: /RM-1001/ });
    await scanListLot(LOT_NO);
    await screen.findByText('목록에서 스캔한 LOT 입니다');
    scan('B-02-01');
    await user.click(await screen.findByRole('button', { name: '이 위치에 적치' }));

    expect(
      (await screen.findAllByText(messages.putaway.direct.verdict.RESTRICTED_LOCATION)).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText(messages.putaway.rejected.count('1'))).toBeTruthy();
  });

  it('FR-017b·T054 카드로 선택한 지시도 보관 위치 밖을 확인하면 LOT 스캔으로 넘어가 [적치 완료]로 기록한다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([completeRoute(seen)]);
    await user.click(await screen.findByRole('button', { name: /RM-1001/ }));
    await screen.findByLabelText(/위치 코드 스캔/);
    scan('B-02-01');
    await user.click(await screen.findByRole('button', { name: '이 위치에 적치' }));

    expect(await screen.findByText(messages.putaway.verdict.outsideConfirmed)).toBeTruthy();
    into((await screen.findByLabelText(/LOT 라벨 스캔/)) as HTMLInputElement, LOT_NO);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '적치 완료' })).not.toBeDisabled();
    });
    await user.click(screen.getByRole('button', { name: '적치 완료' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
  });

  /* 알고 정한 위험(2026-11-14) — 보관 위치를 정하지 않은 품목은 어느 위치든 받는다. 그 사실을 알린다. */
  it('보관 위치를 정하지 않은 품목은 스캔한 위치에 바로 기록하고 그 사실을 미리 알린다', async () => {
    const seen: Request[] = [];
    const anywhere = task({ allowedLocations: [] });
    mount([lotRoute(), lotTasksRoute([anywhere]), completeRoute(seen)], { tasks: [anywhere] });
    await screen.findByRole('button', { name: /RM-1001/ });
    await scanListLot(LOT_NO);

    expect(
      await screen.findByText('스캔한 위치에 바로 기록합니다. 둘 곳을 확인하고 스캔해 주세요'),
    ).toBeTruthy();

    scan('B-02-01');

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
  });

  it('LOT 의 지시가 여럿이면 그 지시만 남기고, 선택하면 LOT 이 확인된 채로 연다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    const first = task();
    const second = task({ putawayTaskId: 91, putawayTaskNo: 'PT-2026-0008', taskQty: 30 });
    const other = task({ putawayTaskId: 92, putawayTaskNo: 'PT-2026-0099', lotId: 8 });
    mount([lotRoute(), lotTasksRoute([first, second]), completeRoute(seen)], {
      tasks: [first, second, other],
    });
    await screen.findByText('PT-2026-0099');

    await scanListLot(LOT_NO);

    expect(await screen.findByText('이 자재의 적치 지시가 2건 있습니다')).toBeTruthy();
    expect(screen.queryByText('PT-2026-0099')).toBeNull();

    await user.click(screen.getByRole('button', { name: /PT-2026-0008/ }));
    expect(await screen.findByText('목록에서 스캔한 LOT 입니다')).toBeTruthy();

    scan('A-01-03');
    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    expect(new URL(seen[0]!.url).pathname).toBe('/logistics/putaway-tasks/91:complete');
  });

  it('[전체 지시 보기]로 추린 목록을 푼다', async () => {
    const user = userEvent.setup();
    const first = task();
    const second = task({ putawayTaskId: 91, putawayTaskNo: 'PT-2026-0008' });
    const other = task({ putawayTaskId: 92, putawayTaskNo: 'PT-2026-0099', lotId: 8 });
    mount([lotRoute(), lotTasksRoute([first, second])], { tasks: [first, second, other] });
    await screen.findByText('PT-2026-0099');
    await scanListLot(LOT_NO);
    await screen.findByText('이 자재의 적치 지시가 2건 있습니다');

    await user.click(screen.getByRole('button', { name: '전체 지시 보기' }));

    expect(await screen.findByText('PT-2026-0099')).toBeTruthy();
  });

  it('LOT 의 대기 지시가 없으면 안내하고 목록은 그대로 둔다', async () => {
    mount([lotRoute(), lotTasksRoute([])]);
    await screen.findByRole('button', { name: /RM-1001/ });

    await scanListLot(LOT_NO);

    expect(await screen.findByText('이 자재의 적치 지시가 없습니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: /RM-1001/ })).toBeTruthy();
    expect(tone.played).toBeGreaterThan(0);
  });

  it('LOT 이 아닌 라벨이면 지시를 묻지 않고 안내한다', async () => {
    const asked: URL[] = [];
    mount([lotRoute(), lotTasksRoute([task()], asked)]);
    await screen.findByRole('button', { name: /RM-1001/ });

    await scanListLot('A-01-03');

    expect(await screen.findByText('등록되지 않은 자재 LOT 라벨입니다')).toBeTruthy();
    expect(asked).toHaveLength(0);
  });
});

/*
 * 피처 009 — 적치 지시 없는 구매 입고 적치(omf-all-around#294). IQC 판정 · 입하 마감이 끝난 LOT 은 지시 없이
 * 목록에 서고, LOT 을 스캔한 뒤 위치를 스캔하면 서버가 판정한다. 지정 위치면 단추 없이 기록(입고)한다.
 */
describe('적치 대기 LOT — 지시 없는 적치(피처 009)', () => {
  const PENDING_NO = 'RM-LOT-0101';

  const pendingLot = (overrides: Record<string, unknown> = {}) => ({
    lotId: 41,
    lotNo: PENDING_NO,
    itemId: 31,
    itemCode: 'RM-1001',
    itemName: '수지A',
    qty: 1000,
    uomCode: 'EA',
    lotStatusCode: 'NORMAL',
    inboundLotId: 5,
    inboundLotNo: 'IL-20261117-0005',
    supplierName: '대성정밀',
    inboundClosedAt: '2026-11-17T09:00:00Z',
    ...overrides,
  });

  const designated = [
    {
      warehouseId: 2,
      warehouseName: '원자재창고',
      isDefect: false,
      locations: [
        {
          locationId: 5,
          locationCode: 'WH01-A01-03',
          locationPath: '원자재창고 › A구역 › 랙 01 › 3단',
        },
      ],
    },
    {
      warehouseId: 3,
      warehouseName: '외부창고',
      isDefect: false,
      locations: [
        { locationId: 70, locationCode: 'WH05-SYS-WHOLE', locationPath: '외부창고 › 창고 전체' },
      ],
    },
  ];

  /** 창고 코드 — 지정 위치 표의 창고코드 칸. */
  const warehousesRoute: StubRoute = {
    match: (req) => new URL(req.url).pathname === '/mdm/warehouses',
    respond: () =>
      jsonResponse({
        items: [
          {
            warehouseId: 2,
            warehouseCode: 'WH01',
            warehouseName: '원자재창고',
            warehouseTypeCode: 'MATERIAL',
            isDefect: false,
          },
          {
            warehouseId: 3,
            warehouseCode: 'WH05',
            warehouseName: '외부창고',
            warehouseTypeCode: 'MATERIAL',
            isDefect: false,
          },
          {
            warehouseId: 4,
            warehouseCode: 'WH20',
            warehouseName: '제품창고',
            warehouseTypeCode: 'PRODUCT',
            isDefect: false,
          },
        ],
        page: { page: 1, size: 200, total: 3 },
      }),
  };

  /** 위치 나무의 줄 — 「단계 이름」. 코드는 하이픈에서 꺾이지 않게 붙임표(‑)로 적혀 되돌린다. */
  const treeLines = (tree: HTMLElement): string[] =>
    within(tree)
      .getAllByRole('treeitem')
      .map(
        (item) =>
          `${item.getAttribute('aria-level') ?? ''} ${
            item.querySelector('.loc-tree__label')?.textContent?.replaceAll('\u2011', '-') ?? ''
          }`,
      );

  const lookupRoute = (answer: (lotNo: string) => unknown, asked: string[] = []): StubRoute => ({
    match: (req) => new URL(req.url).pathname === '/logistics/putaway-pending-lots:lookup',
    respond: (req) => {
      const lotNo = new URL(req.url).searchParams.get('lotNo') ?? '';
      asked.push(lotNo);
      return jsonResponse(answer(lotNo));
    },
  });

  const eligible = (lot = pendingLot()) =>
    lookupRoute((lotNo) =>
      lotNo === lot.lotNo
        ? { lotId: lot.lotId, lotNo, found: true, eligible: true, lot, designated }
        : { lotNo, found: false, eligible: false },
    );

  const verdicts: Record<string, Record<string, unknown>> = {
    /* 서버는 지정 위치라고 답하지만 제품창고다 — 자재 LOT 은 화면이 막는다(사용자 지시 2026-11-23). */
    'WH20-A01-01': {
      verdictCode: 'DESIGNATED',
      locationId: 40,
      locationPath: '제품창고 › A구역 › 랙 01 › 1단',
      warehouseId: 4,
      warehouseName: '제품창고',
    },
    'WH01-A01-03': {
      verdictCode: 'DESIGNATED',
      locationId: 5,
      locationPath: '원자재창고 › A구역 › 랙 01 › 3단',
      warehouseId: 2,
      warehouseName: '원자재창고',
    },
    'WH01-B02-01': {
      verdictCode: 'UNDESIGNATED',
      locationId: 9,
      locationPath: '원자재창고 › B구역 › 랙 02 › 1단',
      warehouseId: 2,
      warehouseName: '원자재창고',
      designationAddable: true,
    },
    /* 나뉜 창고의 「창고 전체」 — 미지정이지만 시스템 자리라 보관 품목에 더하지 않는다(Q24). */
    'WH01-SYS-WHOLE': {
      verdictCode: 'UNDESIGNATED',
      locationId: 13,
      locationPath: '원자재창고 › 창고 전체',
      warehouseId: 2,
      warehouseName: '원자재창고',
      designationAddable: false,
    },
    'WH01-C01-02': {
      verdictCode: 'RESTRICTED_LOCATION',
      locationId: 11,
      locationPath: '원자재창고 › C구역 › 랙 01 › 2단',
      warehouseId: 2,
      warehouseName: '원자재창고',
    },
    'WH09-D01-01': {
      verdictCode: 'NORMAL_LOT_IN_DEFECT_WAREHOUSE',
      locationId: 12,
      locationPath: '불량창고 › D구역 › 1번',
      warehouseId: 9,
      warehouseName: '불량창고',
      isDefectWarehouse: true,
    },
  };

  const checkRoute = (asked: string[] = []): StubRoute => ({
    match: (req) =>
      /^\/logistics\/putaway-pending-lots\/\d+\/location-check$/.test(new URL(req.url).pathname),
    respond: (req) => {
      const code = new URL(req.url).searchParams.get('locationCode') ?? '';
      asked.push(code);
      return jsonResponse({
        locationCode: code,
        message: '서버 문구',
        ...(verdicts[code] ?? { verdictCode: 'NOT_FOUND', designationAddable: false }),
      });
    },
  });

  const putawayRoute = (seen: Request[], respond?: () => Response): StubRoute => ({
    match: (req) =>
      /^\/logistics\/putaway-pending-lots\/\d+:putaway$/.test(new URL(req.url).pathname) &&
      req.method === 'POST',
    respond: (req) => {
      seen.push(req.clone());
      return (
        respond?.() ??
        jsonResponse(
          {
            goodsReceiptId: 300,
            goodsReceiptNo: 'GR-20261118-0003',
            lotId: 41,
            lotNo: PENDING_NO,
            qty: 1000,
            uomCode: 'EA',
            warehouseId: 2,
            warehouseName: '원자재창고',
            locationId: 5,
            locationCode: 'WH01-A01-03',
            locationPath: '원자재창고 › A구역 › 랙 01 › 3단',
            putawayModeCode: 'DESIGNATED',
            itemDesignationAdded: false,
          },
          { status: 201 },
        )
      );
    },
  });

  const scanListLot = async (code: string) => {
    into((await screen.findByLabelText(/자재 LOT 스캔/)) as HTMLInputElement, code);
  };

  const openPending = async () => {
    await screen.findByText('RM-1001');
    await scanListLot(PENDING_NO);
    await screen.findByRole('tree', { name: messages.putaway.direct.designatedLabel });
  };

  /* 위치를 스캔하고 확인 단추를 한 번 누른다(사용자 지시 2026-12-10 — 지정 위치도 곧바로 기록하지 않는다). */
  const putAt = async (code: string, confirm = '이 위치에 적치') => {
    scan(code);
    await userEvent.setup().click(await screen.findByRole('button', { name: confirm }));
  };

  /** 입하 LOT 상세 — 표의 진척(적치 완료 / 자재 관리 LOT)과 수량을 여기서 읽는다. */
  const inboundLotRoute = (
    inboundLotId: number,
    lots: { goodsReceived: boolean; lifecycleStatusCode?: string }[],
    receivedQty: number,
  ): StubRoute => ({
    match: (req) => new URL(req.url).pathname === `/logistics/inbound-lots/${String(inboundLotId)}`,
    respond: () =>
      jsonResponse({
        inboundLotId,
        receivedQty,
        uomCode: 'EA',
        lots: lots.map((lot, index) => ({
          lotId: 900 + index,
          lotNo: `L-${String(index)}`,
          lotQty: 1000,
          lifecycleStatusCode: lot.lifecycleStatusCode ?? 'ACTIVE',
          statusCode: 'NORMAL',
          goodsReceived: lot.goodsReceived,
          dispositionStatusCode: null,
        })),
      }),
  });

  it('US1-1 적치 대기는 표 — 공급사 머리 줄 › No · 품목 · 수량 · 진척(적치 완료 / 자재 관리 LOT), 번호는 적지 않는다', async () => {
    mount(
      [
        /* 입하 LOT 5 — 넷 중 하나 적치, 하나는 해제(세지 않는다). */
        inboundLotRoute(
          5,
          [
            { goodsReceived: true },
            { goodsReceived: false },
            { goodsReceived: false },
            { goodsReceived: false, lifecycleStatusCode: 'VOIDED' },
          ],
          3000,
        ),
      ],
      {
        pendingLots: [
          pendingLot(),
          pendingLot({ lotId: 42, lotNo: 'RM-LOT-0102' }),
          pendingLot({
            lotId: 43,
            lotNo: 'RS-LOT-0004',
            itemId: 32,
            itemCode: 'RS-2002',
            itemName: '레진',
            lotStatusCode: 'DEFECTIVE',
            inboundLotId: 7,
            inboundLotNo: 'IL-20261117-0007',
            supplierName: '한빛케미칼',
          }),
          pendingLot({
            lotId: 44,
            lotNo: 'GK-LOT-0011',
            itemId: 33,
            itemCode: 'GK-3003',
            inboundLotId: undefined,
            inboundLotNo: undefined,
            supplierName: undefined,
          }),
        ],
      },
    );

    /*
     * 따로 서던 요약 줄은 걷고, 목록 제목 줄 오른쪽에 적치 대기 LOT 수만(사용자 지시 2026-11-23). 적치 지시 수는 적지
     * 않는다.
     */
    const title = await screen.findByRole('heading', { name: /^적치 대기 자재 목록/u });
    expect(within(title).getByText(messages.putaway.direct.count('4'))).toBeTruthy();
    expect(screen.queryByText(/적치 대기 LOT \d+건/u)).toBeNull();
    expect(screen.queryByText(/적치 지시 \d+건/u)).toBeNull();

    const table = screen.getByRole('table');
    /* 공급사 머리 줄 — 공급사가 없는 이전 흐름 LOT 은 「입하 LOT 없음(이전 흐름)」. */
    expect(
      within(table)
        .getAllByRole('columnheader')
        .filter((th) => th.getAttribute('scope') === 'colgroup')
        .map((th) => th.textContent),
    ).toEqual(['대성정밀', '한빛케미칼', messages.putaway.direct.noInboundLot]);

    /* 줄 하나 = 입하 LOT · 품목. 입하 LOT · 자재 관리 LOT 번호는 적지 않는다. */
    const row = within(table).getByText('RM-1001').closest('tr') as HTMLElement;
    expect(row).toHaveTextContent('수지A');
    await waitFor(() => expect(row).toHaveTextContent('3,000EA'));
    expect(within(row).getByText('1/3')).toHaveAccessibleName(
      messages.putaway.direct.progressLabel(1, 3),
    );
    expect(table).not.toHaveTextContent('RM-LOT-');
    expect(table).not.toHaveTextContent('IL-2026');
    /* 상세를 못 읽은 줄은 진척 「—」, 수량은 적치 대기 LOT 의 합. */
    const legacy = within(table).getByText('GK-3003').closest('tr') as HTMLElement;
    expect(legacy).toHaveTextContent('1,000EA');
    expect(legacy).toHaveTextContent('—');
    /* 줄마다 품목 칸이 누르는 자리다(적치로 간다). */
    expect(within(table).getAllByRole('button')).toHaveLength(3);
    /* 지시는 지금처럼 같은 목록에 선다(004 보충 · 배포 전 구매 입고). */
    expect(screen.getByRole('button', { name: /PT-2026-0007/ })).toBeTruthy();
  });

  /* 줄을 누르면 적치(위치 스캔)로 간다(사용자 지시 2026-11-23). */
  it('줄을 누르면 적치로 — 그 줄의 LOT 이 하나면 곧바로 그 LOT 을 연다', async () => {
    const user = userEvent.setup();
    const asked: string[] = [];
    mount(
      [
        lookupRoute(
          (lotNo) => ({
            lotId: 41,
            lotNo,
            found: true,
            eligible: true,
            lot: pendingLot(),
            designated,
          }),
          asked,
        ),
      ],
      { pendingLots: [pendingLot()] },
    );

    await user.click(
      await screen.findByRole('button', { name: messages.putaway.direct.open('RM-1001', '수지A') }),
    );

    expect(
      await screen.findByRole('tree', { name: messages.putaway.direct.designatedLabel }),
    ).toBeTruthy();
    expect(asked).toEqual([PENDING_NO]);
  });

  /** 여러 LOT 을 아는 `:lookup` — 목록에 없는 번호는 찾지 못한다. */
  const lotsLookup = (
    lots: ReturnType<typeof pendingLot>[],
    asked: string[] = [],
    notEligible: Record<string, Record<string, unknown>> = {},
  ) =>
    lookupRoute((lotNo) => {
      const reason = notEligible[lotNo];
      if (reason !== undefined) return { lotNo, found: true, eligible: false, ...reason };
      const lot = lots.find((each) => each.lotNo === lotNo);
      return lot === undefined
        ? { lotNo, found: false, eligible: false }
        : { lotId: lot.lotId, lotNo, found: true, eligible: true, lot, designated };
    }, asked);

  const SECOND = pendingLot({ lotId: 42, lotNo: 'RM-LOT-0102', qty: 500 });
  const DEFECT = pendingLot({ lotId: 43, lotNo: 'RM-LOT-0103', lotStatusCode: 'DEFECTIVE' });
  const OTHER = pendingLot({
    lotId: 44,
    lotNo: 'RM-LOT-0201',
    itemId: 32,
    itemCode: 'RM-2002',
    itemName: '수지B',
  });

  /* 체크 칸으로 여럿을 골라 한 위치에 함께 적치한다(사용자 지시 2026-12-10). 정상과 불량은 함께 고르지 못한다. */
  it('그 줄의 LOT 이 여럿이면 고르는 시트를 띄우고, 체크한 LOT 을 담은 채 연다', async () => {
    const user = userEvent.setup();
    const asked: string[] = [];
    mount([lotsLookup([pendingLot(), SECOND, DEFECT], asked)], {
      pendingLots: [pendingLot(), SECOND, DEFECT],
    });

    await user.click(
      await screen.findByRole('button', { name: messages.putaway.direct.open('RM-1001', '수지A') }),
    );
    const sheet = await screen.findByRole('dialog', { name: messages.putaway.direct.pick.title });
    expect(asked).toEqual([]);
    const submit = within(sheet).getByRole('button', {
      name: messages.putaway.direct.pick.submit(0),
    });
    expect(submit).toBeDisabled();

    await user.click(
      within(sheet).getByRole('checkbox', { name: messages.putaway.direct.pick.check(PENDING_NO) }),
    );
    /* 정상을 골랐으니 불량 LOT 은 함께 고르지 못한다. */
    expect(
      within(sheet).getByRole('checkbox', {
        name: messages.putaway.direct.pick.check('RM-LOT-0103'),
      }),
    ).toBeDisabled();
    await user.click(
      within(sheet).getByRole('checkbox', { name: messages.putaway.direct.pick.checkAll }),
    );
    expect(
      within(sheet).getByRole('checkbox', {
        name: messages.putaway.direct.pick.check('RM-LOT-0102'),
      }),
    ).toBeChecked();
    expect(
      within(sheet).getByRole('checkbox', {
        name: messages.putaway.direct.pick.check('RM-LOT-0103'),
      }),
    ).not.toBeChecked();

    await user.click(
      within(sheet).getByRole('button', { name: messages.putaway.direct.pick.submit(2) }),
    );

    const table = await screen.findByRole('table', { name: messages.putaway.direct.lotList });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(asked).toEqual([PENDING_NO]);
    expect(screen.queryByRole('dialog', { name: messages.putaway.direct.pick.title })).toBeNull();
  });

  it('같은 품목 LOT 을 더 스캔하면 목록에 쌓고, 위치를 스캔해 [n개 적치]를 누르면 LOT 마다 기록한다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([lotsLookup([pendingLot(), SECOND]), checkRoute(), putawayRoute(seen)], {
      pendingLots: [pendingLot(), SECOND],
    });
    await openPending();
    /* LOT 하나면 표 없이 지금 모양 그대로. */
    expect(screen.queryByRole('table', { name: messages.putaway.direct.lotList })).toBeNull();
    /* LOT 화면에는 목록의 「적치 기록」 바닥 단추가 겹치지 않는다. */
    expect(screen.queryByRole('button', { name: messages.putaway.historyLink })).toBeNull();

    scan('RM-LOT-0102');

    const table = await screen.findByRole('table', { name: messages.putaway.direct.lotList });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText(messages.putaway.direct.lotCount(2))).toBeTruthy();
    /* 카드 수량은 합계. */
    expect(screen.getByText('1,500 EA')).toBeTruthy();

    scan('WH01-A01-03');
    await user.click(
      await screen.findByRole('button', { name: messages.putaway.direct.confirmCount(2) }),
    );

    await waitFor(() => {
      expect(seen).toHaveLength(2);
    });
    expect(seen.map((req) => new URL(req.url).pathname)).toEqual([
      '/logistics/putaway-pending-lots/41:putaway',
      '/logistics/putaway-pending-lots/42:putaway',
    ]);
    const banner = (await screen.findByText('WH01-A01-03에 적치했습니다')).closest(
      '[role="status"]',
    ) as HTMLElement;
    expect(banner).toHaveTextContent(messages.putaway.direct.lotsQty(2, '1,500 EA'));
  });

  it('LOT 표의 ✕ 로 목록에서 빼고, 하나 남으면 표를 접는다', async () => {
    const user = userEvent.setup();
    mount([lotsLookup([pendingLot(), SECOND]), checkRoute()], {
      pendingLots: [pendingLot(), SECOND],
    });
    await openPending();
    scan('RM-LOT-0102');
    await screen.findByRole('table', { name: messages.putaway.direct.lotList });

    await user.click(
      screen.getByRole('button', { name: messages.putaway.direct.remove('RM-LOT-0102') }),
    );

    expect(screen.queryByRole('table', { name: messages.putaway.direct.lotList })).toBeNull();
  });

  it('다른 품목 · 다른 판정 · 이미 담은 LOT 은 목록에 더하지 않고 알린다', async () => {
    mount([lotsLookup([pendingLot(), DEFECT, OTHER]), checkRoute()], {
      pendingLots: [pendingLot(), DEFECT, OTHER],
    });
    await openPending();

    scan('RM-LOT-0201');
    expect(await screen.findByText(messages.putaway.direct.sameItemOnly)).toBeTruthy();
    expect(screen.getByText('RM-2002 수지B')).toBeTruthy();
    expect(tone.played).toBeGreaterThan(0);

    scan('RM-LOT-0103');
    expect(await screen.findByText(messages.putaway.direct.sameStatusOnly)).toBeTruthy();

    scan(PENDING_NO);
    expect(await screen.findByText(messages.putaway.direct.alreadyListed)).toBeTruthy();

    expect(screen.queryByRole('table', { name: messages.putaway.direct.lotList })).toBeNull();
  });

  it('여럿 중 일부가 거절되면 「n개 중 m개 적치」와 거절된 LOT 의 까닭을 보인다', async () => {
    const seen: Request[] = [];
    mount(
      [
        lotsLookup([pendingLot(), SECOND]),
        checkRoute(),
        putawayRoute(seen, () =>
          seen.length === 2
            ? jsonResponse(
                { code: 'ALREADY_PUT_AWAY', message: '이미 적치됐습니다' },
                { status: 409 },
              )
            : jsonResponse(
                { goodsReceiptNo: 'GR-1', warehouseName: '원자재창고' },
                { status: 201 },
              ),
        ),
      ],
      { pendingLots: [pendingLot(), SECOND] },
    );
    await openPending();
    scan('RM-LOT-0102');
    await screen.findByRole('table', { name: messages.putaway.direct.lotList });

    await putAt('WH01-A01-03', messages.putaway.direct.confirmCount(2));

    const banner = (
      await screen.findByText(messages.putaway.direct.partial('WH01-A01-03', 1, 2))
    ).closest('[role="alert"], [role="status"]') as HTMLElement;
    expect(banner).toHaveTextContent(messages.putaway.direct.reason.ALREADY_PUT_AWAY);
  });

  it('US1-2·Q2 LOT 을 스캔하면 그 LOT 을 열고 지정 위치를 창고 › 구역 › 랙 › 위치 나무로 보인다', async () => {
    const asked: string[] = [];
    mount(
      [
        warehousesRoute,
        lookupRoute(
          (lotNo) => ({
            lotId: 41,
            lotNo,
            found: true,
            eligible: true,
            lot: pendingLot(),
            designated,
          }),
          asked,
        ),
      ],
      {
        pendingLots: [pendingLot()],
      },
    );

    await openPending();

    expect(asked).toEqual([PENDING_NO]);
    /*
     * 지정 위치는 나무 — 창고(코드 · 이름) › 구역 › 랙 › 위치(코드 · 이름), 관리웹 BOM 처럼 단계마다 들여 쓴다(사용자 지시
     * 2026-11-23). 「지정 위치 — 공장 안 모든 창고」 머리 글은 없다.
     */
    const tree = screen.getByRole('tree', { name: messages.putaway.direct.designatedLabel });
    await waitFor(() =>
      expect(treeLines(tree)).toEqual([
        '1 WH01원자재창고',
        '2 A구역',
        '3 랙 01',
        '4 WH01-A01-033단',
        '1 WH05외부창고',
        '2 WH05-SYS-WHOLE창고 전체',
      ]),
    );
    expect(screen.queryByText(/공장 안 모든 창고/u)).toBeNull();
    expect(screen.getByText(messages.putaway.direct.scanMore)).toBeTruthy();
  });

  /* 품목의 지정 위치가 없으면 이 PDA 에 지정된 창고만(사용자 지시 2026-11-23). */
  it('지정 위치가 없으면 이 PDA 에 지정된 창고만 — 그 아래 「지정 위치 없음」', async () => {
    token.value = tokenFor(77);
    mount(
      [
        lookupRoute((lotNo) => ({
          lotId: 41,
          lotNo,
          found: true,
          eligible: true,
          lot: pendingLot(),
          designated: [],
        })),
        {
          match: (req) => new URL(req.url).pathname === '/mdm/terminals/77',
          respond: () =>
            jsonResponse({ terminalId: 77, warehouseId: 2, warehouseName: '원자재창고' }),
        },
        warehousesRoute,
      ],
      { pendingLots: [pendingLot()] },
    );
    await screen.findByText('RM-1001');
    await scanListLot(PENDING_NO);

    const tree = await screen.findByRole('tree', {
      name: messages.putaway.direct.designatedLabel,
    });
    await waitFor(() => expect(treeLines(tree)).toEqual(['1 WH01원자재창고', '2 지정 위치 없음']));
  });

  /* 불량 LOT 은 불량창고에만 둘 수 있다 — 단말 창고(일반)를 안내하지 않는다. */
  it('불량 LOT 은 지정 위치가 없어도 이 PDA 창고를 보이지 않고 「지정 위치 없음」', async () => {
    token.value = tokenFor(77);
    const defective = pendingLot({ lotStatusCode: 'DEFECTIVE' });
    mount(
      [
        lookupRoute((lotNo) => ({
          lotId: 41,
          lotNo,
          found: true,
          eligible: true,
          lot: defective,
          designated: [],
        })),
        {
          match: (req) => new URL(req.url).pathname === '/mdm/terminals/77',
          respond: () =>
            jsonResponse({ terminalId: 77, warehouseId: 2, warehouseName: '원자재창고' }),
        },
      ],
      { pendingLots: [defective] },
    );
    await screen.findByText('RM-1001');
    await scanListLot(PENDING_NO);

    expect(await screen.findByText(messages.putaway.direct.designatedNone)).toBeTruthy();
    expect(
      screen.queryByRole('tree', { name: messages.putaway.direct.designatedLabel }),
    ).toBeNull();
  });

  it('지정 위치도 없고 이 PDA 에 창고도 없으면 「지정 위치 없음」', async () => {
    token.value = tokenFor(78);
    mount(
      [
        lookupRoute((lotNo) => ({
          lotId: 41,
          lotNo,
          found: true,
          eligible: true,
          lot: pendingLot(),
          designated: [],
        })),
        {
          match: (req) => new URL(req.url).pathname === '/mdm/terminals/78',
          respond: () => jsonResponse({ terminalId: 78, warehouseId: null, warehouseName: null }),
        },
      ],
      { pendingLots: [pendingLot()] },
    );
    await screen.findByText('RM-1001');
    await scanListLot(PENDING_NO);

    expect(await screen.findByText(messages.putaway.direct.designatedNone)).toBeTruthy();
    expect(
      screen.queryByRole('tree', { name: messages.putaway.direct.designatedLabel }),
    ).toBeNull();
  });

  it('US4-1 LOT 화면 작업 카드 ⋮ 메뉴의 「임시 적치」는 그 LOT 을 들고 임시 위치 적재(LOT 모드)로 간다', async () => {
    const user = userEvent.setup();
    mount([eligible()], { pendingLots: [pendingLot()] });
    await openPending();

    /* 바닥 바에는 없고 ⋮ 메뉴에 있다(사용자 결정 2026-12-02, 시안 A). */
    expect(screen.queryByRole('button', { name: '임시 적치' })).toBeNull();
    await user.click(screen.getByRole('button', { name: messages.putaway.direct.more }));
    await user.click(screen.getByRole('menuitem', { name: '임시 적치' }));

    expect(await screen.findByText(`LOT 넘김 ${PENDING_NO}`)).toBeTruthy();
  });

  it('US1-3·US1-4·Q3 지정 위치를 스캔하고 확인을 누르면 `:putaway` 로 기록하고 목록을 다시 읽는다', async () => {
    const seen: Request[] = [];
    let listed = 0;
    mount(
      [
        eligible(),
        checkRoute(),
        putawayRoute(seen),
        {
          match: (req) => new URL(req.url).pathname === '/logistics/putaway-pending-lots',
          respond: () => {
            listed += 1;
            const items = listed > 1 ? [] : [pendingLot()];
            return jsonResponse({ items, page: { page: 1, size: 100, total: items.length } });
          },
        },
      ],
      { pendingLots: [pendingLot()] },
    );
    await openPending();

    scan('WH01-A01-03');

    /* 지정 위치여도 확인 단추를 누르기 전에는 기록하지 않는다(사용자 지시 2026-12-10). */
    expect(await screen.findByText(messages.putaway.direct.verdict.DESIGNATED)).toBeTruthy();
    expect(screen.getByText('원자재창고 › A구역 › 랙 01 › 3단')).toBeTruthy();
    expect(screen.getByRole('button', { name: '취소' })).toBeTruthy();
    expect(seen).toHaveLength(0);
    await userEvent.setup().click(screen.getByRole('button', { name: '이 위치에 적치' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    const body = (await seen[0]!.json()) as Record<string, unknown>;
    expect(body.locationId).toBe(5);
    expect(body).not.toHaveProperty('confirmUndesignated');
    expect(seen[0]!.headers.get('X-Worker-No')).toBe('900028');
    /*
     * 결과 띠 한 곳(LOT → 위치 수량 · 입고 전표 · 창고). 「적치됨」 줄과 그 방식 칩은 지웠다 — 방식은 「적치 기록」이
     * 보인다(피처 011). 전에는 띠와 「적치됨」 줄 두 곳에 같은 글이 섰다.
     */
    expect(await screen.findAllByText('WH01-A01-03에 적치했습니다')).toHaveLength(1);
    /* 입고 번호 · 창고는 알림에 적지 않는다(사용자 지시 2026-12-02). */
    expect(screen.queryByText('입고 GR-20261118-0003, 원자재창고')).toBeNull();
    await waitFor(() => {
      expect(listed).toBeGreaterThan(1);
    });
    await waitFor(() => expect(screen.queryByText('RM-1001')).toBeNull());
  });

  it('US2-1·Q6 지정되지 않은 위치면 확인을 묻고 기록하지 않는다', async () => {
    const seen: Request[] = [];
    mount([eligible(), checkRoute(), putawayRoute(seen)], { pendingLots: [pendingLot()] });
    await openPending();

    scan('WH01-B02-01');

    expect(await screen.findByText(messages.putaway.direct.verdict.UNDESIGNATED)).toBeTruthy();
    expect(screen.getByText('원자재창고 › B구역 › 랙 02 › 1단')).toBeTruthy();
    expect(screen.getByText(messages.putaway.direct.addsDesignation('RM-1001'))).toBeTruthy();
    expect(screen.getByRole('button', { name: '이 위치에 적치' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '취소' })).toBeTruthy();
    /* 「아직 적치하지 않았습니다」 같은 덧말은 두지 않는다 — 단추가 말한다. */
    expect(screen.queryByText(messages.putaway.direct.notYetRecorded)).toBeNull();
    expect(seen).toHaveLength(0);
    expect(tone.played).toBeGreaterThan(0);
  });

  it('Q24 나뉜 창고의 「창고 전체」처럼 더하지 않는 미지정 위치는 「보관 품목에 더해집니다」를 보이지 않는다', async () => {
    mount([eligible(), checkRoute()], { pendingLots: [pendingLot()] });
    await openPending();

    scan('WH01-SYS-WHOLE');

    expect(await screen.findByText(messages.putaway.direct.verdict.UNDESIGNATED)).toBeTruthy();
    expect(screen.queryByText(messages.putaway.direct.addsDesignation('RM-1001'))).toBeNull();
    expect(screen.getByRole('button', { name: '이 위치에 적치' })).toBeTruthy();
  });

  it('US2-2·Q6 [미지정 위치 적치]를 누르면 confirmUndesignated=true 로 기록한다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([eligible(), checkRoute(), putawayRoute(seen)], { pendingLots: [pendingLot()] });
    await openPending();
    scan('WH01-B02-01');

    await user.click(await screen.findByRole('button', { name: '이 위치에 적치' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    const body = (await seen[0]!.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ locationId: 9, confirmUndesignated: true });
  });

  it('US2-4·US2-5·Q7 찾을 수 없는 위치는 [다시 스캔]만 두고 기록하지 않는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([eligible(), checkRoute(), putawayRoute(seen)], { pendingLots: [pendingLot()] });
    await openPending();

    scan('WH01-Z09-09');

    expect(await screen.findByText(messages.putaway.direct.verdict.NOT_FOUND)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '이 위치에 적치' })).toBeNull();
    expect(seen).toHaveLength(0);

    /* 바닥 [다시 스캔] 대신 알림의 ✕ 로 닫는다 — 스캔 칸은 늘 맨 위에 있다(사용자 지시 2026-12-02). */
    expect(screen.queryByRole('button', { name: '다시 스캔' })).toBeNull();
    expect(screen.getByLabelText(/위치 코드 스캔/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: messages.putaway.result.close }));
    expect(screen.queryByText(messages.putaway.direct.verdict.NOT_FOUND)).toBeNull();
  });

  it('US2-8·Q27 「지정 품목만 받기」 위치는 판정 문구와 경로만 — 지정 품목 목록도 [미지정 위치 적치]도 없다', async () => {
    const seen: Request[] = [];
    mount([eligible(), checkRoute(), putawayRoute(seen)], { pendingLots: [pendingLot()] });
    await openPending();

    scan('WH01-C01-02');

    expect(
      await screen.findByText(messages.putaway.direct.verdict.RESTRICTED_LOCATION),
    ).toBeTruthy();
    expect(screen.getByText('원자재창고 › C구역 › 랙 01 › 2단')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '이 위치에 적치' })).toBeNull();
    /* 지정 위치 목록(다른 위치들)도 접는다 — 막힌 배너 하나만 선다. */
    expect(
      screen.queryByRole('tree', { name: messages.putaway.direct.designatedLabel }),
    ).toBeNull();
    expect(seen).toHaveLength(0);
  });

  /* 자재는 자재창고, 완제품은 제품창고, 불량은 불량창고(사용자 지시 2026-11-23). */
  it('원자재 LOT 의 지정 위치는 자재창고 것만 — 제품창고 지정 위치는 보이지 않는다', async () => {
    mount(
      [
        warehousesRoute,
        lookupRoute((lotNo) => ({
          lotId: 41,
          lotNo,
          found: true,
          eligible: true,
          lot: pendingLot(),
          designated: [
            ...designated,
            {
              warehouseId: 4,
              warehouseName: '제품창고',
              isDefect: false,
              locations: [
                { locationId: 40, locationCode: 'WH20-A01-01', locationPath: '제품창고 › A구역' },
              ],
            },
          ],
        })),
      ],
      { pendingLots: [pendingLot()] },
    );
    await openPending();

    const tree = screen.getByRole('tree', { name: messages.putaway.direct.designatedLabel });
    await waitFor(() => expect(within(tree).queryByText('제품창고')).toBeNull());
    expect(within(tree).getByText('원자재창고')).toBeTruthy();
  });

  it('원자재 LOT 을 제품창고 위치에 스캔하면 서버가 받아도 기록하지 않고 막는다', async () => {
    const seen: Request[] = [];
    mount([warehousesRoute, eligible(), checkRoute(), putawayRoute(seen)], {
      pendingLots: [pendingLot()],
    });
    await openPending();
    await waitFor(() =>
      expect(
        within(
          screen.getByRole('tree', { name: messages.putaway.direct.designatedLabel }),
        ).getByText('WH01'),
      ).toBeTruthy(),
    );

    scan('WH20-A01-01');

    expect(await screen.findByText(messages.putaway.direct.wrongWarehouse.MATERIAL)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '이 위치에 적치' })).toBeNull();
    expect(seen).toHaveLength(0);
  });

  it('이 PDA 창고가 제품창고면 원자재 LOT 에 보이지 않고 「지정 위치 없음」', async () => {
    token.value = tokenFor(79);
    mount(
      [
        warehousesRoute,
        lookupRoute((lotNo) => ({
          lotId: 41,
          lotNo,
          found: true,
          eligible: true,
          lot: pendingLot(),
          designated: [],
        })),
        {
          match: (req) => new URL(req.url).pathname === '/mdm/terminals/79',
          respond: () =>
            jsonResponse({ terminalId: 79, warehouseId: 4, warehouseName: '제품창고' }),
        },
      ],
      { pendingLots: [pendingLot()] },
    );
    await screen.findByText('RM-1001');
    await scanListLot(PENDING_NO);

    expect(await screen.findByText(messages.putaway.direct.designatedNone)).toBeTruthy();
    expect(screen.queryByText('제품창고')).toBeNull();
  });

  it('US3-3·Q10 정상 LOT 을 불량창고 위치에 스캔하면 막는다', async () => {
    mount([eligible(), checkRoute()], { pendingLots: [pendingLot()] });
    await openPending();

    scan('WH09-D01-01');

    expect(
      await screen.findByText(messages.putaway.direct.verdict.NORMAL_LOT_IN_DEFECT_WAREHOUSE),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: '이 위치에 적치' })).toBeNull();
  });

  it('US2-9 기록이 서버에서 RESTRICTED_LOCATION 으로 거절되면 기록되지 않았다고 말한다', async () => {
    const seen: Request[] = [];
    mount(
      [
        eligible(),
        checkRoute(),
        putawayRoute(seen, () =>
          jsonResponse(
            {
              errors: [
                {
                  scope: 'field',
                  field: 'locationId',
                  code: 'RESTRICTED_LOCATION',
                  message: '이 위치는 지정 품목만 받습니다.',
                },
              ],
            },
            { status: 400 },
          ),
        ),
      ],
      { pendingLots: [pendingLot()] },
    );
    await openPending();

    await putAt('WH01-A01-03');

    expect((await screen.findAllByText(messages.putaway.rejected.title)).length).toBeGreaterThan(0);
    expect(seen).toHaveLength(1);
    /* Q28 · FR-014 — 거절은 따로 모아 「전송 실패한 기록」으로 안내한다(피처 011 뒤에도 그대로). */
    expect(screen.getByText(messages.putaway.rejected.count('1'))).toBeTruthy();
    expect(screen.getByRole('link', { name: messages.putaway.rejected.action })).toBeTruthy();
  });

  /*
   * 피처 011 — 스캔 · 확인 화면 아래에 쌓이던 「적치됨 N건」 목록을 지웠다. 지난 기록은 「적치 기록」(M-01-14)이
   * 서버 이력으로 보인다. 화면에는 지금 다루는 LOT 과 직전 1건 결과 띠만 남는다.
   */
  it('US2-1 · SC-003 적치 뒤 다음 LOT 의 미지정 확인 창 아래에 지난 기록 목록이 없다', async () => {
    const seen: Request[] = [];
    const { container } = mount([eligible(), checkRoute(), putawayRoute(seen)], {
      pendingLots: [pendingLot()],
    });
    await openPending();
    await putAt('WH01-A01-03');
    await screen.findByText(/에 적치했습니다$/);

    await openPending();
    scan('WH01-B02-01');
    await screen.findByRole('button', { name: '이 위치에 적치' });

    expect(container.querySelector('.putaway__done')).toBeNull();
    expect(screen.queryByText(/적치됨/)).toBeNull();
    expect(screen.queryByText('WH01-A01-03에 적치했습니다')).toBeNull();
  });

  it('US2-2 지시 적치 화면에 지시 없는 적치 기록이 섞이지 않는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    const { container } = mount([eligible(), checkRoute(), putawayRoute(seen)], {
      pendingLots: [pendingLot()],
    });
    await openPending();
    await putAt('WH01-A01-03');
    await screen.findByText(/에 적치했습니다$/);

    await user.click(await screen.findByRole('button', { name: /PT-2026-0007/ }));
    await screen.findByLabelText(/위치 코드 스캔/);

    expect(container.querySelector('.putaway__done')).toBeNull();
    expect(screen.queryByText('WH01-A01-03에 적치했습니다')).toBeNull();
  });

  it('US2-3 기록 직후 결과 알림은 「위치에 적치했습니다」와 품목코드 · 수량만 — LOT 번호 · 입고 전표는 없고 ✕ 로 닫는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([eligible(), checkRoute(), putawayRoute(seen)], { pendingLots: [pendingLot()] });
    await openPending();
    await putAt('WH01-A01-03');

    const banner = (await screen.findByText('WH01-A01-03에 적치했습니다')).closest(
      '[role="status"]',
    ) as HTMLElement;
    expect(banner).toHaveTextContent('RM-1001 1000 EA');
    expect(banner).not.toHaveTextContent(PENDING_NO);
    expect(
      screen.queryByText(messages.putaway.direct.receipt('GR-20261118-0003', '원자재창고')),
    ).toBeNull();

    await user.click(within(banner).getByRole('button', { name: messages.putaway.result.close }));
    expect(screen.queryByText('WH01-A01-03에 적치했습니다')).toBeNull();
  });

  it('FR-003 조회 실패·연결 끊김에도 적치 기록 입구가 보인다', async () => {
    const failed = mount([], { tasksStatus: 500 });
    expect(await screen.findByText(messages.httpError.loadServer)).toBeTruthy();
    expect(screen.getByRole('button', { name: messages.putaway.historyLink })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /^적치 대기 자재 목록/u })).toBeNull();
    failed.unmount();

    /* 연결 끊김 — 사번 확인부터 닿지 않는다. */
    mount([
      {
        match: (req) => new URL(req.url).pathname === '/mdm/workers',
        respond: () => {
          throw new TypeError('Failed to fetch');
        },
      },
    ]);
    expect(
      await screen.findByText(messages.putaway.worker.loadFailed, { exact: false }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: messages.putaway.historyLink })).toBeTruthy();
  });

  it('US2-4 · SC-001 바닥 「적치 기록」 단추를 한 번 누르면 적치 기록 화면으로 간다', async () => {
    const user = userEvent.setup();
    mount([], { pendingLots: [pendingLot()] });
    await screen.findByText('RM-1001');

    const link = screen.getByRole('button', { name: messages.putaway.historyLink });

    await user.click(link);

    expect(await screen.findByText('적치 기록 화면')).toBeTruthy();
  });

  it('스캔 칸은 목록 맨 위에 있고 키보드(직접 입력) 단추는 없다', async () => {
    const { container } = mount([], { pendingLots: [pendingLot()] });
    await screen.findByText('RM-1001');

    const section = container.querySelector('.putaway__section');
    expect(section?.firstElementChild?.classList.contains('scan-zone')).toBe(true);
    expect(screen.queryByRole('button', { name: messages.putaway.lotScan.manual })).toBeNull();
  });

  it('US5-1·Q13 적치 대기가 아닌 LOT 은 이유를 말하고 목록을 그대로 둔다', async () => {
    mount(
      [
        lookupRoute((lotNo) => ({
          lotId: 50,
          lotNo,
          found: true,
          eligible: false,
          reasonCode: 'RECEIVING',
        })),
      ],
      { pendingLots: [pendingLot()] },
    );
    await screen.findByText('RM-1001');

    await scanListLot('RM-LOT-0777');

    expect(await screen.findByText(messages.putaway.direct.reason.RECEIVING)).toBeTruthy();
    /* 자재 LOT 번호는 알림에 적지 않는다(사용자 지시 2026-12-02). */
    expect(screen.queryByText('RM-LOT-0777')).toBeNull();
    expect(screen.getByText('RM-1001')).toBeTruthy();
    expect(tone.played).toBeGreaterThan(0);
  });

  it('US5-4·Q13 이미 적치된 LOT 은 그 자리를 문장으로 말하고 ✕ 로 닫는다', async () => {
    const user = userEvent.setup();
    mount([
      lookupRoute((lotNo) => ({
        lotId: 51,
        lotNo,
        found: true,
        eligible: false,
        reasonCode: 'ALREADY_PUT_AWAY',
        putAway: {
          warehouseName: '원자재창고',
          locationCode: 'WH01-A01-03',
          locationPath: '원자재창고 › A구역 › 랙 01 › 3단',
          putawayModeCode: 'DESIGNATED',
        },
      })),
    ]);
    await screen.findByRole('button', { name: /PT-2026-0007/ });

    await scanListLot('RM-LOT-0001');

    expect(await screen.findByText(messages.putaway.direct.reason.ALREADY_PUT_AWAY)).toBeTruthy();
    expect(screen.getByText('원자재창고 WH01-A01-03에 있습니다')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: messages.putaway.result.close }));
    expect(screen.queryByText(messages.putaway.direct.reason.ALREADY_PUT_AWAY)).toBeNull();
  });

  it('구매 입하 LOT 이 아니어도 그 LOT 의 지시(창고 보충)가 있으면 지금처럼 지시를 연다', async () => {
    mount([
      lookupRoute((lotNo) => ({
        lotId: 4,
        lotNo,
        found: true,
        eligible: false,
        reasonCode: 'NOT_INBOUND',
      })),
      {
        match: (req) => new URL(req.url).pathname === '/trace/lots',
        respond: () =>
          jsonResponse({
            items: [{ lotId: 4, lotNo: LOT_NO, itemId: 31, lotTypeCode: 'PRODUCT' }],
            page,
          }),
      },
      {
        match: (req) => {
          const url = new URL(req.url);
          return url.pathname === '/logistics/putaway-tasks' && url.searchParams.has('lotId');
        },
        respond: () => jsonResponse({ items: [task()], page }),
      },
    ]);
    await screen.findByRole('button', { name: /PT-2026-0007/ });

    await scanListLot(LOT_NO);

    expect(await screen.findByText('목록에서 스캔한 LOT 입니다')).toBeTruthy();
  });

  it('구매 입하 LOT 이 아니고 지시도 없으면 「구매 입하 LOT 이 아닙니다」', async () => {
    mount([
      lookupRoute((lotNo) => ({
        lotId: 4,
        lotNo,
        found: true,
        eligible: false,
        reasonCode: 'NOT_INBOUND',
      })),
      {
        match: (req) => new URL(req.url).pathname === '/trace/lots',
        respond: () =>
          jsonResponse({
            items: [{ lotId: 4, lotNo: LOT_NO, itemId: 31, lotTypeCode: 'PRODUCT' }],
            page,
          }),
      },
      {
        match: (req) => {
          const url = new URL(req.url);
          return url.pathname === '/logistics/putaway-tasks' && url.searchParams.has('lotId');
        },
        respond: () => jsonResponse({ items: [], page }),
      },
    ]);
    await screen.findByRole('button', { name: /PT-2026-0007/ });

    await scanListLot(LOT_NO);

    expect(await screen.findByText(messages.putaway.direct.reason.NOT_INBOUND)).toBeTruthy();
  });
});
