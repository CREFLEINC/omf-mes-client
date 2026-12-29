import { messages } from '@omf-mes/i18n';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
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
const tone = vi.hoisted(() => ({ played: 0 }));

vi.mock('../../patterns/error-tone', () => ({
  playErrorTone: () => {
    tone.played += 1;
  },
}));

vi.mock('../../patterns/scan-feedback', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/scan-feedback')>()),
  signal: vi.fn(),
}));

const signals = (): string[] => vi.mocked(signal).mock.calls.map(([kind]) => kind);

const token = vi.hoisted(() => ({ value: null as string | null }));
vi.mock('../../patterns/device-token', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../patterns/device-token')>();

  return { ...original, currentDeviceToken: () => token.value ?? original.currentDeviceToken() };
});

const tokenFor = (terminalId: number): string =>
  `x.${btoa(JSON.stringify({ sub: String(terminalId) })).replaceAll('=', '')}.y`;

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

const scanLot = async (lotNo: string) => {
  into((await screen.findByLabelText(/LOT 라벨 스캔/)) as HTMLInputElement, lotNo);
};

const chooseTask = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: /RM-1001/ }));
  await screen.findByLabelText(/위치 코드 스캔/);
};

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
  it('적치 지시를 카드로 세워 제목과 부가를 가른다', async () => {
    mount();

    const pick = await screen.findByRole('button', { name: /PT-2026-0007/ });

    expect(pick.querySelector('dl')?.textContent).toContain('PT-2026-0007');
    expect(pick.querySelectorAll('strong')).toHaveLength(1);
    expect(pick.querySelector('strong')?.textContent).toContain('RM-1001');
  });

  it('네 값에 각각 이름을 붙인다', async () => {
    mount();

    const pick = await screen.findByRole('button', { name: /PT-2026-0007/ });
    const fields = pick.querySelector('dl');

    expect([...(fields?.querySelectorAll('dt') ?? [])].map((dt) => dt.textContent)).toEqual([
      '품목',
      '요청 번호',
      '수량',
      '보관 위치',
    ]);
  });

  it('단위를 못 받으면 수량만 보인다', async () => {
    mount([
      {
        match: (req) => new URL(req.url).pathname === '/mdm/uoms',
        respond: () => {
          throw new TypeError('Failed to fetch');
        },
      },
    ]);

    const pick = await screen.findByRole('button', { name: /PT-2026-0007/ });

    expect(within(pick).getByText('120')).toBeInTheDocument();
    expect(pick).not.toHaveTextContent('단위');
  });

  it('품목을 이름과 코드로 함께 보인다', async () => {
    mount();

    const pick = await screen.findByRole('button', { name: /PT-2026-0007/ });

    await waitFor(() => {
      expect(pick.textContent).toContain('수지A(RM-1001)');
    });
  });

  it('품목 이름을 못 받으면 그 사실을 말한다', async () => {
    mount([
      {
        match: (request) => new URL(request.url).pathname === '/mdm/item-texts',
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

  it('목록에 품목과 수량을 보인다', async () => {
    mount();

    expect(await screen.findByText(/RM-1001/)).toBeTruthy();
    expect(screen.getByText(/120 EA/)).toBeTruthy();
  });

  it('다른 PDA가 완료한 지시는 화면을 유지해도 목록에서 사라진다', async () => {
    const options: Options = { tasks: [task()] };
    mount([], options);
    await screen.findByRole('button', { name: /RM-1001/ });
    options.tasks = [];
    await waitFor(
      () => {
        expect(screen.queryByRole('button', { name: /RM-1001/ })).toBeNull();
      },
      { timeout: 6500 },
    );
  }, 10000);

  it('사번의 작업자를 찾지 못하면 목록을 열지 않는다', async () => {
    mount([], { workers: [] });

    expect(await screen.findByText('900028 사번의 작업자를 찾지 못했습니다')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /RM-1001/ })).toBeNull();
  });

  it('지시 조회 실패를 지시 없음으로 말하지 않는다', async () => {
    mount([], { tasksStatus: 500 });

    expect(await screen.findByText(messages.httpError.loadServer)).toBeTruthy();
    expect(screen.queryByText(messages.putaway.direct.none)).toBeNull();
  });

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
    expect(screen.queryByText('적치 요청을 불러오는 중입니다')).toBeNull();
  });

  it('사번 조회가 거절되고 토큰도 무효면 연결 탓도 만료도 화면이 따로 말하지 않는다', async () => {
    await rememberPlant(3);
    const denied = { errors: [{ scope: 'screen', code: 'PERMISSION_DENIED', message: '거절' }] };
    let probed = false;
    mount([
      {
        match: (req) => new URL(req.url).pathname === '/mdm/workers',
        respond: (req) => {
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
    expect(screen.queryByText('적치 요청을 불러오는 중입니다')).toBeNull();
  });

  it('지시를 선택하면 보관 위치를 코드로 보인다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseTask(user);

    expect(await screen.findByText('보관 위치 자재 A열')).toBeTruthy();
  });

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

    expect(screen.getByText(LOT_NO)).toBeTruthy();
    expect(screen.getByText('요청 LOT 과 일치합니다')).toBeTruthy();
    expect(screen.queryByLabelText(/LOT 라벨 스캔/)).toBeNull();
  });

  it('LOT 재스캔으로 스캔 칸을 다시 연다', async () => {
    const user = userEvent.setup();
    mount();
    await readyToRecord(user);

    await user.click(screen.getByRole('button', { name: 'LOT 재스캔' }));

    expect(await screen.findByLabelText(/LOT 라벨 스캔/)).toBeTruthy();
    expect(screen.queryByText('요청 LOT 과 일치합니다')).toBeNull();
    expect(screen.getByRole('button', { name: '적치 완료' })).toBeDisabled();
  });

  it('지시의 LOT 이 아니면 적치할 수 없다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseTask(user);

    scan('A-01-03');
    await screen.findByText('이 품목의 보관 위치입니다');
    await scanLot('RM-LOT-9999');

    expect(await screen.findByText('이 요청의 LOT 이 아닙니다')).toBeTruthy();
    expect(screen.getByText('RM-LOT-9999')).toBeTruthy();
    expect(screen.getByLabelText(/LOT 라벨 스캔/)).toBeTruthy();
    expect(screen.getByRole('button', { name: '적치 완료' })).toBeDisabled();
  });

  it('보관 위치가 아닌 곳을 스캔하면 막고 보관 위치를 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseTask(user);

    scan('B-02-01');

    expect(await screen.findByText('이 품목의 보관 위치(자재 A열)가 아닙니다')).toBeTruthy();
    expect(screen.queryByLabelText(/LOT 라벨 스캔/)).toBeNull();
  });

  it('임시 적치로 넘길 때 막힌 위치는 넘기지 않는다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseTask(user);

    scan('B-02-01');
    await screen.findByText('이 품목의 보관 위치(자재 A열)가 아닙니다');

    await user.click(screen.getByRole('button', { name: '임시 위치 적재로 이동' }));

    expect(await screen.findByText('위치 안 넘김')).toBeTruthy();
  });

  it('막힌 위치를 스캔하면 소리로도 알린다', async () => {
    const user = userEvent.setup();
    mount();
    await chooseTask(user);

    scan('B-02-01');
    await screen.findByText('이 품목의 보관 위치(자재 A열)가 아닙니다');

    expect(tone.played).toBeGreaterThan(0);
  });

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

  it('둘 곳이 정해지지 않았으면 어디든 받고 곧바로 LOT 을 묻는다', async () => {
    const user = userEvent.setup();
    mount([], { tasks: [task({ allowedLocations: [] })] });
    await chooseTask(user);

    scan('B-02-01');

    expect(
      await screen.findByText('보관 위치 미지정 품목입니다. 이 창고 어디에나 적치할 수 있습니다'),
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

    expect(await screen.findByText('보관 위치 자재 A열 외 1곳')).toBeTruthy();

    scan('B-02-01');

    expect(await screen.findByText('이 품목의 보관 위치입니다')).toBeTruthy();
  });

  it('위치가 정해지면 스캔 칸을 접고 재스캔으로 다시 연다', async () => {
    const user = userEvent.setup();
    mount([]);
    await chooseTask(user);

    scan('A-01-03');
    await screen.findByText('이 품목의 보관 위치입니다');

    await waitFor(() => {
      expect(screen.queryByLabelText(/위치 코드 스캔/)).toBeNull();
    });
    expect(screen.getAllByText('자재 A열')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: '위치 재스캔' }));

    expect(await screen.findByLabelText(/위치 코드 스캔/)).toBeTruthy();
    expect(screen.queryByText('이 품목의 보관 위치입니다')).toBeNull();
  });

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

    expect(await screen.findByText('이 품목의 보관 위치(자재 A열)가 아닙니다')).toBeTruthy();
    expect(screen.getByLabelText(/위치 코드 스캔/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '위치 재스캔' })).toBeNull();
    expect(screen.getByText(messages.putaway.direct.verdict.UNDESIGNATED)).toBeTruthy();
    expect(screen.getByRole('button', { name: '이 위치에 적치' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /임시/ })).toBeNull();
    expect(screen.getByRole('button', { name: '임시 위치 적재로 이동' })).toBeTruthy();
  });

  it('못 찾은 위치 코드면 스캔 칸을 남긴다', async () => {
    const user = userEvent.setup();
    mount([]);
    await chooseTask(user);

    scan('NO-SUCH');

    expect(await screen.findByText(/NO-SUCH 위치를 이 창고에서 찾지 못했습니다/)).toBeTruthy();
    expect(screen.getByLabelText(/위치 코드 스캔/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '위치 재스캔' })).toBeNull();
  });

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
    expect(await screen.findAllByText('자재 A열에 적치했습니다')).toHaveLength(1);
  });

  it('한 건을 적치하면 목록에 쌓고 다음 지시를 고르게 한다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([completeRoute(seen)]);
    await readyToRecord(user);

    await user.click(screen.getByRole('button', { name: '적치 완료' }));

    expect(await screen.findByText(/에 적치했습니다$/)).toBeTruthy();
    expect(screen.queryByText(/적치됨/)).toBeNull();
    expect(await screen.findByRole('button', { name: /RM-1001/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '적치 완료' })).toBeNull();
  });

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
    expect(pick.textContent).toContain('구분 창고 보충');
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
      await screen.findByText('적치 대기 잔량 20 EA만 이동했습니다(나머지는 이미 출고됨)'),
    ).toBeTruthy();
  });

  it('US6-4 옮길 재고가 없었으면(movedQty 0) 「지시를 닫았습니다」', async () => {
    const user = userEvent.setup();
    mount([replenishmentList, completeWith(0)]);
    await readyToRecord(user);
    await user.click(screen.getByRole('button', { name: '적치 완료' }));

    expect(await screen.findByText('이동할 재고가 없어 요청을 종료했습니다')).toBeTruthy();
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
    expect(pick.textContent).toContain('구분 창고 보충(MIR-2026-000777)');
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
    expect(pick.textContent).toContain('구분 반납 입고(MR-20261128-0001)');
  });
});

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

    expect(await screen.findByText('목록에서 스캔한 LOT 입니다')).toBeTruthy();
    expect(screen.queryByLabelText(/LOT 라벨 스캔/)).toBeNull();
    expect(screen.queryByRole('button', { name: '적치 완료' })).toBeNull();
    expect(screen.getByText('맞는 위치를 스캔하면 바로 적치됩니다')).toBeTruthy();
    expect(asked[0]?.searchParams.get('lotId')).toBe('4');
    expect(asked[0]?.searchParams.get('statusCode')).toBe('PENDING');

    scan('A-01-03');

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    const body = (await seen[0]!.json()) as { actualLocationId: number };
    expect(body.actualLocationId).toBe(5);
    expect(await screen.findAllByText('자재 A열에 적치했습니다')).toHaveLength(1);
    expect(await screen.findByLabelText(/자재 LOT 스캔/)).toBeTruthy();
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

    expect(await screen.findByText(messages.putaway.direct.notYetRecorded)).toBeTruthy();
    expect(seen).toHaveLength(0);
    expect(tone.played).toBeGreaterThan(0);
  });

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

  it('보관 위치를 정하지 않은 품목은 스캔한 위치에 바로 기록하고 그 사실을 미리 알린다', async () => {
    const seen: Request[] = [];
    const anywhere = task({ allowedLocations: [] });
    mount([lotRoute(), lotTasksRoute([anywhere]), completeRoute(seen)], { tasks: [anywhere] });
    await screen.findByRole('button', { name: /RM-1001/ });
    await scanListLot(LOT_NO);

    expect(
      await screen.findByText('스캔한 위치에 바로 적치됩니다. 위치를 확인하고 스캔해 주세요'),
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

    expect(await screen.findByText('이 자재의 적치 요청이 2건 있습니다')).toBeTruthy();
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
    await screen.findByText('이 자재의 적치 요청이 2건 있습니다');

    await user.click(screen.getByRole('button', { name: '전체 요청 보기' }));

    expect(await screen.findByText('PT-2026-0099')).toBeTruthy();
  });

  it('LOT 의 대기 지시가 없으면 안내하고 목록은 그대로 둔다', async () => {
    mount([lotRoute(), lotTasksRoute([])]);
    await screen.findByRole('button', { name: /RM-1001/ });

    await scanListLot(LOT_NO);

    expect(await screen.findByText('이 자재의 적치 요청이 없습니다')).toBeTruthy();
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

  const putAt = async (code: string, confirm = '이 위치에 적치') => {
    scan(code);
    await userEvent.setup().click(await screen.findByRole('button', { name: confirm }));
  };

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

    const title = await screen.findByRole('heading', { name: /^적치 대기 자재 목록/u });
    expect(within(title).getByText(messages.putaway.direct.count('4'))).toBeTruthy();
    expect(screen.queryByText(/적치 대기 LOT \d+건/u)).toBeNull();
    expect(screen.queryByText(/적치 요청 \d+건/u)).toBeNull();

    const table = screen.getByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .filter((th) => th.getAttribute('scope') === 'colgroup')
        .map((th) => th.textContent),
    ).toEqual(['대성정밀', '한빛케미칼', messages.putaway.direct.noInboundLot]);

    const row = within(table).getByText('RM-1001').closest('tr') as HTMLElement;
    expect(row).toHaveTextContent('수지A');
    await waitFor(() => expect(row).toHaveTextContent('3,000EA'));
    expect(within(row).getByText('1/3')).toHaveAccessibleName(
      messages.putaway.direct.progressLabel(1, 3),
    );
    expect(table).not.toHaveTextContent('RM-LOT-');
    expect(table).not.toHaveTextContent('IL-2026');
    const legacy = within(table).getByText('GK-3003').closest('tr') as HTMLElement;
    expect(legacy).toHaveTextContent('1,000EA');
    expect(legacy).toHaveTextContent('—');
    expect(within(table).getAllByRole('button')).toHaveLength(3);
    expect(screen.getByRole('button', { name: /PT-2026-0007/ })).toBeTruthy();
  });

  it('생산에 부족한 자재가 있으면 맨 위에 모아 도착 기한을 보이고, 품목으로 찾는다', async () => {
    const user = userEvent.setup();
    mount([], {
      pendingLots: [
        pendingLot(),
        pendingLot({
          lotId: 42,
          lotNo: 'RS-LOT-0004',
          itemId: 32,
          itemCode: 'RS-2002',
          itemName: '레진',
          inboundLotNo: 'IL-20261117-0007',
          shortageQty: 300,
          shortageDate: '2026-12-26',
        }),
      ],
    });

    const table = await screen.findByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .filter((th) => th.getAttribute('scope') === 'colgroup')
        .map((th) => th.textContent),
    ).toEqual([messages.common.shortage.label, '대성정밀']);
    expect(within(table).getByText('RS-2002').closest('tr')).toHaveTextContent('12-26');

    const title = screen.getByRole('heading', { name: /^적치 대기 자재 목록/u });
    await user.click(screen.getByRole('button', { name: messages.common.itemFilter.toggle }));
    await user.type(screen.getByRole('searchbox'), '수지');
    expect(within(screen.getByRole('table')).queryByText('RS-2002')).toBeNull();
    expect(title).toHaveTextContent(messages.putaway.direct.count('1'));
    expect(screen.queryByRole('columnheader', { name: messages.common.shortage.date })).toBeNull();

    await user.type(screen.getByRole('searchbox'), '없음');
    expect(screen.getByText(messages.common.itemFilter.noMatch)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: messages.common.itemFilter.toggle }));
    expect(within(screen.getByRole('table')).getByText('RS-2002')).toBeTruthy();
  });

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

  it('적치 대기 줄은 품목 칸 밖을 눌러도 연다', async () => {
    const user = userEvent.setup();
    mount([lotsLookup([pendingLot(), SECOND])], { pendingLots: [pendingLot(), SECOND] });

    const open = await screen.findByRole('button', {
      name: messages.putaway.direct.open('RM-1001', '수지A'),
    });
    const qtyCell = open.closest('tr')?.querySelector('.putaway-table__num');
    expect(qtyCell).toBeTruthy();
    await user.click(qtyCell as HTMLElement);

    expect(
      await screen.findByRole('dialog', { name: messages.putaway.direct.pick.title }),
    ).toBeTruthy();
  });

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
    expect(screen.queryByRole('table', { name: messages.putaway.direct.lotList })).toBeNull();
    expect(screen.queryByRole('button', { name: messages.putaway.historyLink })).toBeNull();

    scan('RM-LOT-0102');

    const table = await screen.findByRole('table', { name: messages.putaway.direct.lotList });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText(messages.putaway.direct.lotCount(2))).toBeTruthy();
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
    const banner = (await screen.findByText('자재 A열에 적치했습니다')).closest(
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
      await screen.findByText(messages.putaway.direct.partial('자재 A열', 1, 2))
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
    const tree = screen.getByRole('tree', { name: messages.putaway.direct.designatedLabel });
    await waitFor(() =>
      expect(treeLines(tree)).toEqual([
        '1 원자재창고WH01',
        '2 A구역',
        '3 랙 01',
        '4 3단',
        '1 외부창고WH05',
        '2 창고 전체',
      ]),
    );
    expect(screen.queryByText(/공장 안 모든 창고/u)).toBeNull();
    expect(screen.getByText(messages.putaway.direct.scanMore)).toBeTruthy();
  });

  const aliasedLocations: Record<string, Record<string, unknown>> = {
    '5': { locationCode: 'WH01-A01-03', aliasName: 'A1.3', parentLocationId: 51 },
    '51': { locationCode: 'WH01-A01', aliasName: 'A1', parentLocationId: 50 },
    '50': { locationCode: 'WH01-Z01', aliasName: null, parentLocationId: null },
  };

  const aliasedRoute: StubRoute = {
    match: (req) => /^\/mdm\/locations\/\d+$/u.test(new URL(req.url).pathname),
    respond: (req) => {
      const id = new URL(req.url).pathname.split('/').at(-1) ?? '';
      const found = aliasedLocations[id];

      return found === undefined
        ? jsonResponse({}, { status: 404 })
        : jsonResponse({
            location: { locationId: Number(id), locationName: found.locationCode, ...found },
          });
    },
  };

  it('위치 계층의 중간 단계도 별칭으로 보이고, 별칭이 없는 단계만 위치코드를 보인다', async () => {
    const path = '원자재창고 › WH01-Z01 › WH01-A01 › WH01-A01-03';
    mount(
      [
        aliasedRoute,
        warehousesRoute,
        lookupRoute((lotNo) => ({
          lotId: 41,
          lotNo,
          found: true,
          eligible: true,
          lot: pendingLot(),
          designated: [
            {
              ...designated[0],
              locations: [
                {
                  locationId: 5,
                  locationCode: 'WH01-A01-03',
                  locationPath: path,
                  aliasName: 'A1.3',
                },
              ],
            },
          ],
        })),
        {
          match: (req) => new URL(req.url).pathname.endsWith('/location-check'),
          respond: () =>
            jsonResponse({ ...verdicts['WH01-A01-03'], locationId: 5, locationPath: path }),
        },
      ],
      { pendingLots: [pendingLot()] },
    );
    await openPending();

    const tree = screen.getByRole('tree', { name: messages.putaway.direct.designatedLabel });
    await waitFor(() =>
      expect(treeLines(tree)).toEqual(['1 원자재창고WH01', '2 WH01-Z01', '3 A1', '4 A1.3']),
    );

    scan('WH01-A01-03');

    expect(await screen.findByText('원자재창고 › WH01-Z01 › A1 › A1.3')).toBeTruthy();
  });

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
    await waitFor(() => expect(treeLines(tree)).toEqual(['1 원자재창고WH01', '2 지정 위치 없음']));
  });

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
    expect(await screen.findAllByText('자재 A열에 적치했습니다')).toHaveLength(1);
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
    expect(
      screen.queryByRole('tree', { name: messages.putaway.direct.designatedLabel }),
    ).toBeNull();
    expect(seen).toHaveLength(0);
  });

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
    expect(screen.getByText(messages.putaway.rejected.count('1'))).toBeTruthy();
    expect(
      screen.getByRole('link', { name: messages.taskFlow.rejectedNotice.actionLabel }),
    ).toBeTruthy();
  });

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
    expect(screen.queryByText('자재 A열에 적치했습니다')).toBeNull();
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
    expect(screen.queryByText('자재 A열에 적치했습니다')).toBeNull();
  });

  it('US2-3 기록 직후 결과 알림은 「위치에 적치했습니다」와 품목코드 · 수량만 — LOT 번호 · 입고 전표는 없고 ✕ 로 닫는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([eligible(), checkRoute(), putawayRoute(seen)], { pendingLots: [pendingLot()] });
    await openPending();
    await putAt('WH01-A01-03');

    const banner = (await screen.findByText('자재 A열에 적치했습니다')).closest(
      '[role="status"]',
    ) as HTMLElement;
    expect(banner).toHaveTextContent('RM-1001 1000 EA');
    expect(banner).not.toHaveTextContent(PENDING_NO);
    expect(
      screen.queryByText(messages.putaway.direct.receipt('GR-20261118-0003', '원자재창고')),
    ).toBeNull();

    await user.click(within(banner).getByRole('button', { name: messages.putaway.result.close }));
    expect(screen.queryByText('자재 A열에 적치했습니다')).toBeNull();
  });

  it('FR-003 조회 실패·연결 끊김에도 적치 기록 입구가 보인다', async () => {
    const failed = mount([], { tasksStatus: 500 });
    expect(await screen.findByText(messages.httpError.loadServer)).toBeTruthy();
    expect(screen.getByRole('button', { name: messages.putaway.historyLink })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /^적치 대기 자재 목록/u })).toBeNull();
    failed.unmount();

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
    expect(screen.queryByText('RM-LOT-0777')).toBeNull();
    expect(screen.getByText('RM-1001')).toBeTruthy();
    expect(tone.played).toBeGreaterThan(0);
  });

  it('US5-4·Q13 이미 적치된 LOT 은 그 자리를 문장으로 말하고 ✕ 로 닫는다', async () => {
    const user = userEvent.setup();
    mount([
      {
        match: (req) => new URL(req.url).searchParams.get('locationCode') === 'WH01-A01-03',
        respond: () =>
          jsonResponse({
            items: [location({ locationCode: 'WH01-A01-03', aliasName: 'A1.3' })],
            page,
          }),
      },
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
    expect(await screen.findByText('원자재창고 A1.3에 있습니다')).toBeTruthy();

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

  describe('넣을 수량과 일부 적치(#3200)', () => {
    const d = messages.putaway.direct;
    const boxedLot = (overrides: Record<string, unknown> = {}) =>
      pendingLot({ qty: 10000, lotQty: 10000, boxCount: 20, qtyPerBox: 500, ...overrides });

    const listRoute = (lots: () => unknown[]): StubRoute => ({
      match: (req) => new URL(req.url).pathname === '/logistics/putaway-pending-lots',
      respond: () => {
        const items = lots();
        return jsonResponse({ items, page: { page: 1, size: 100, total: items.length } });
      },
    });

    const putawayAnswer = (overrides: Record<string, unknown>) => () =>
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
          ...overrides,
        },
        { status: 201 },
      );

    const open = async (lot: Record<string, unknown>, extra: StubRoute[] = []) => {
      mount([eligible(lot as ReturnType<typeof pendingLot>), checkRoute(), ...extra], {
        pendingLots: [lot],
      });
      await openPending();
    };

    const field = (name: string): HTMLInputElement =>
      screen.getByRole('textbox', { name }) as HTMLInputElement;

    const enter = (name: string, value: string): void => {
      fireEvent.change(field(name), { target: { value } });
    };

    const bodyOf = async (request: Request | undefined): Promise<Record<string, unknown>> =>
      (await request!.json()) as Record<string, unknown>;

    it('위치를 스캔하면 남은 박스 수를 채워 보이고 그대로 적치하면 수량을 싣지 않는다', async () => {
      const seen: Request[] = [];
      await open(boxedLot(), [putawayRoute(seen)]);

      expect(screen.getByText('20박스 10,000 EA')).toBeTruthy();
      expect(screen.queryByRole('textbox', { name: d.putBoxes })).toBeNull();

      scan('WH01-A01-03');
      await screen.findByText(d.verdict.DESIGNATED);

      expect(field(d.putBoxes).value).toBe('20');
      expect(screen.getByText('/ 20')).toBeTruthy();
      expect(screen.getByText('10,000 EA')).toBeTruthy();
      expect(screen.queryByText(d.restAfter, { exact: false })).toBeNull();

      await userEvent.setup().click(screen.getByRole('button', { name: d.confirmUndesignated }));
      await waitFor(() => {
        expect(seen).toHaveLength(1);
      });
      expect(await bodyOf(seen[0])).not.toHaveProperty('qty');
      expect(await screen.findByText('자재 A열에 적치했습니다')).toBeTruthy();
    });

    it('박스 수를 줄이면 수량과 적치 후 잔량을 보이고 그 수량만 보낸 뒤 같은 LOT 화면에 남는다', async () => {
      const seen: Request[] = [];
      const user = userEvent.setup();
      await open(boxedLot(), [
        putawayRoute(seen, putawayAnswer({ qty: 6000, remainingQty: 4000 })),
        listRoute(() => [boxedLot({ qty: 4000, boxCount: 8 })]),
      ]);

      scan('WH01-A01-03');
      await screen.findByText(d.verdict.DESIGNATED);
      enter(d.putBoxes, '12');

      expect(screen.getByText('6,000 EA')).toBeTruthy();
      expect(screen.getByText('8박스 4,000 EA')).toBeTruthy();

      await user.click(screen.getByRole('button', { name: d.confirmUndesignated }));
      await waitFor(() => {
        expect(seen).toHaveLength(1);
      });
      expect(await bodyOf(seen[0])).toMatchObject({ locationId: 5, qty: 6000 });

      expect(await screen.findByText('자재 A열에 12박스를 적치했습니다')).toBeTruthy();
      expect(screen.getByText(d.restLabel)).toBeTruthy();
      expect(screen.getByText('8박스 4,000 EA')).toBeTruthy();
      const placed = screen.getByRole('table', { name: d.placedTitle });
      expect(within(placed).getAllByRole('row')).toHaveLength(2);
      expect(within(placed).getByText('자재 A열')).toBeTruthy();
      expect(within(placed).getByText('12')).toBeTruthy();
      expect(within(placed).getByText('6,000 EA')).toBeTruthy();
      expect(screen.getByText('남은 8박스를 둘 위치를 스캔해 주세요')).toBeTruthy();
      expect(screen.getByRole('tree', { name: d.designatedLabel })).toBeTruthy();
    });

    it('남은 박스를 다른 위치에 모두 넣으면 수량 없이 보내고 목록으로 돌아간다', async () => {
      const seen: Request[] = [];
      const user = userEvent.setup();
      let left = [boxedLot({ qty: 4000, boxCount: 8 })];
      await open(boxedLot(), [
        putawayRoute(seen, () =>
          seen.length === 1
            ? putawayAnswer({ qty: 6000, remainingQty: 4000 })()
            : putawayAnswer({
                qty: 4000,
                remainingQty: 0,
                locationId: 9,
                locationCode: 'WH01-B02-01',
                putawayModeCode: 'UNDESIGNATED',
              })(),
        ),
        listRoute(() => left),
      ]);

      scan('WH01-A01-03');
      await screen.findByText(d.verdict.DESIGNATED);
      enter(d.putBoxes, '12');
      await user.click(screen.getByRole('button', { name: d.confirmUndesignated }));
      await screen.findByText('자재 A열에 12박스를 적치했습니다');

      left = [];
      scan('WH01-B02-01');
      await screen.findByText(d.verdict.UNDESIGNATED);
      expect(field(d.putBoxes).value).toBe('8');
      expect(screen.getByText('/ 8')).toBeTruthy();
      expect(screen.queryByText('자재 A열에 12박스를 적치했습니다')).toBeNull();

      await user.click(screen.getByRole('button', { name: d.confirmUndesignated }));
      await waitFor(() => {
        expect(seen).toHaveLength(2);
      });
      const second = await bodyOf(seen[1]);
      expect(second).toMatchObject({ locationId: 9, confirmUndesignated: true });
      expect(second).not.toHaveProperty('qty');
      await waitFor(() => {
        expect(screen.queryByRole('textbox', { name: d.putBoxes })).toBeNull();
      });
      expect(await screen.findByLabelText(/자재 LOT 스캔/)).toBeTruthy();
    });

    it('서버가 알려 준 남은 양으로 잔량을 고친다', async () => {
      const seen: Request[] = [];
      await open(boxedLot(), [
        putawayRoute(seen, putawayAnswer({ qty: 6000, remainingQty: 3800 })),
        listRoute(() => [boxedLot({ qty: 3800, boxCount: 8 })]),
      ]);

      scan('WH01-A01-03');
      await screen.findByText(d.verdict.DESIGNATED);
      enter(d.putBoxes, '12');
      await userEvent.setup().click(screen.getByRole('button', { name: d.confirmUndesignated }));

      expect(await screen.findByText('8박스 3,800 EA')).toBeTruthy();
    });

    it('남은 박스 수보다 많거나 틀린 값이면 적치 단추를 막고 까닭을 보인다', async () => {
      const seen: Request[] = [];
      await open(boxedLot(), [putawayRoute(seen)]);

      scan('WH01-A01-03');
      await screen.findByText(d.verdict.DESIGNATED);

      enter(d.putBoxes, '21');
      expect(screen.getByText(d.tooManyBoxes)).toBeTruthy();
      expect(
        (screen.getByRole('button', { name: d.confirmUndesignated }) as HTMLButtonElement).disabled,
      ).toBe(true);

      enter(d.putBoxes, '0');
      expect(screen.getByText(d.invalidBoxes)).toBeTruthy();

      enter(d.putBoxes, '');
      expect(screen.queryByText(d.invalidBoxes)).toBeNull();
      expect(
        (screen.getByRole('button', { name: d.confirmUndesignated }) as HTMLButtonElement).disabled,
      ).toBe(true);
      expect(seen).toHaveLength(0);
    });

    it('수량으로 입력으로 바꾸면 수량을 직접 적고 박스 수를 올림해 보인다', async () => {
      const seen: Request[] = [];
      const user = userEvent.setup();
      await open(boxedLot(), [
        putawayRoute(seen, putawayAnswer({ qty: 6100, remainingQty: 3900 })),
        listRoute(() => [boxedLot({ qty: 3900, boxCount: 8 })]),
      ]);

      scan('WH01-A01-03');
      await screen.findByText(d.verdict.DESIGNATED);
      enter(d.putBoxes, '12');
      await user.click(screen.getByRole('button', { name: d.byQty }));

      expect(field(d.putQty).value).toBe('6000');
      enter(d.putQty, '6100');
      expect(screen.getByText('13박스')).toBeTruthy();
      expect(screen.getByText('8박스 3,900 EA')).toBeTruthy();

      enter(d.putQty, '10001');
      expect(screen.getByText(d.tooMuchQty)).toBeTruthy();

      enter(d.putQty, '6100');
      await user.click(screen.getByRole('button', { name: d.confirmUndesignated }));
      await waitFor(() => {
        expect(seen).toHaveLength(1);
      });
      expect(await bodyOf(seen[0])).toMatchObject({ qty: 6100 });
      expect(await screen.findByText('자재 A열에 6,100 EA 적치했습니다')).toBeTruthy();
    });

    it('박스당 수량이 없는 LOT 은 수량으로만 입력한다', async () => {
      const seen: Request[] = [];
      await open(pendingLot(), [
        putawayRoute(seen, putawayAnswer({ qty: 400, remainingQty: 600 })),
        listRoute(() => [pendingLot({ qty: 600 })]),
      ]);

      expect(screen.getByText('1000 EA')).toBeTruthy();
      scan('WH01-A01-03');
      await screen.findByText(d.verdict.DESIGNATED);

      expect(field(d.putQty).value).toBe('1000');
      expect(screen.getByText('/ 1,000')).toBeTruthy();
      expect(screen.queryByRole('button', { name: d.byBox })).toBeNull();
      expect(screen.queryByRole('button', { name: d.byQty })).toBeNull();

      enter(d.putQty, '400');
      expect(screen.getByText('600 EA')).toBeTruthy();
      await userEvent.setup().click(screen.getByRole('button', { name: d.confirmUndesignated }));
      await waitFor(() => {
        expect(seen).toHaveLength(1);
      });
      expect(await bodyOf(seen[0])).toMatchObject({ qty: 400 });
      expect(await screen.findByText('자재 A열에 400 EA 적치했습니다')).toBeTruthy();
      expect(screen.getByText(d.scanRest)).toBeTruthy();
      const placed = screen.getByRole('table', { name: d.placedTitle });
      expect(within(placed).queryByText(d.placedColumns.boxes)).toBeNull();
    });

    it('박스마다 번호를 매긴 LOT 은 수량을 묻지 않고 전부 적치한다', async () => {
      const seen: Request[] = [];
      await open(boxedLot({ qty: 500, lotQty: 500, boxCount: 1, lotUnitCode: 'BOX' }), [
        putawayRoute(seen),
      ]);

      expect(screen.getByText('500 EA')).toBeTruthy();
      scan('WH01-A01-03');
      await screen.findByText(d.verdict.DESIGNATED);

      expect(screen.queryByRole('textbox', { name: d.putBoxes })).toBeNull();
      expect(screen.queryByRole('textbox', { name: d.putQty })).toBeNull();
      await userEvent.setup().click(screen.getByRole('button', { name: d.confirmUndesignated }));
      await waitFor(() => {
        expect(seen).toHaveLength(1);
      });
      expect(await bodyOf(seen[0])).not.toHaveProperty('qty');
    });

    it('일부만 적치해 둔 LOT 을 열면 잔량과 적치한 위치를 보인다', async () => {
      await open(
        boxedLot({
          qty: 4000,
          boxCount: 8,
          putAways: [
            {
              goodsReceiptId: 300,
              warehouseName: '원자재창고',
              locationCode: 'WH01-A01-03',
              locationPath: '원자재창고 › A구역 › 랙 01 › 3단',
              qty: 6000,
              receiptDatetime: '2026-11-18T01:00:00Z',
            },
          ],
        }),
      );

      expect(screen.getByText(d.restLabel)).toBeTruthy();
      expect(screen.getByText('8박스 4,000 EA')).toBeTruthy();
      const placed = screen.getByRole('table', { name: d.placedTitle });
      expect(within(placed).getByText('12')).toBeTruthy();
      expect(within(placed).getByText('6,000 EA')).toBeTruthy();
      expect(screen.getByText('남은 8박스를 둘 위치를 스캔해 주세요')).toBeTruthy();
    });

    it('일부 적치가 거절되면 LOT 화면을 닫고 거절을 알린다', async () => {
      const seen: Request[] = [];
      await open(boxedLot(), [
        putawayRoute(seen, () =>
          jsonResponse(
            { errors: [{ scope: 'field', field: 'qty', code: 'RANGE', message: '서버 문구' }] },
            { status: 400 },
          ),
        ),
      ]);

      scan('WH01-A01-03');
      await screen.findByText(d.verdict.DESIGNATED);
      enter(d.putBoxes, '12');
      await userEvent.setup().click(screen.getByRole('button', { name: d.confirmUndesignated }));

      expect(await screen.findByText('자재 A열에 적치하지 못했습니다')).toBeTruthy();
      expect(screen.queryByRole('table', { name: d.placedTitle })).toBeNull();
    });

    it('수량 칸을 누르면 숫자판이 열리고 적은 값이 칸에 들어간다', async () => {
      const user = userEvent.setup();
      await open(boxedLot());

      scan('WH01-A01-03');
      await screen.findByText(d.verdict.DESIGNATED);
      await user.click(field(d.putBoxes));

      const pad = await waitFor(() => {
        const found = document.querySelector<HTMLElement>('.docked-pad');
        if (found === null) throw new Error('숫자판이 열리지 않았습니다');

        return found;
      });
      expect(within(pad).getByText(d.putBoxes)).toBeTruthy();
      await user.click(within(pad).getByRole('button', { name: '7' }));

      expect(field(d.putBoxes).value).toBe('7');
      expect(document.querySelector('.putaway.docked-pad-open')).not.toBeNull();
    });
  });
});
