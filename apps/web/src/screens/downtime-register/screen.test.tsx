import { messages } from '@omf-mes/i18n';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { PuToastHost } from '../../patterns/pop-uniform';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import {
  downtime,
  EQUIPMENT_CODE,
  EQUIPMENT_ID,
  ongoingDowntime,
  PROCESS_ID,
  TERMINAL_ID,
  WORKER_NO,
} from './fixtures';
import { DowntimeRegisterScreen } from './screen';

const t = messages.downtimeRegister;

const DOWNTIMES_PATH = '/maintenance/downtimes';
const SUMMARY_PATH = '/maintenance/downtimes/summary';
const BREAKDOWNS_PATH = '/maintenance/breakdowns';
const TERMINAL_PATH = `/mdm/terminals/${String(TERMINAL_ID)}/processes`;
const CODE_VALUES_PATH = '/mdm/code-values';
const closePath = (downtimeId: number): string => `${DOWNTIMES_PATH}/${String(downtimeId)}:close`;

const ROUTE = `/pop/downtime?equipmentId=${String(EQUIPMENT_ID)}&equipmentCode=${EQUIPMENT_CODE}`;

interface RecordedRequest {
  method: string;
  url: URL;
  headers: Headers;
  body: unknown;
}

const createRecordingFetch = (
  routes: StubRoute[],
): { fetch: StubFetch; requests: RecordedRequest[] } => {
  const requests: RecordedRequest[] = [];
  const stub = createStubFetch(routes);

  const fetch: StubFetch = async (request) => {
    const clone = request.clone();
    let body: unknown = null;
    try {
      body = request.method === 'POST' ? await clone.json() : null;
    } catch {
      body = null;
    }

    requests.push({
      method: request.method,
      url: new URL(request.url),
      headers: new Headers(request.headers),
      body,
    });

    return stub(request);
  };

  return { fetch, requests };
};

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

const downtimeListRoute = (
  options: { ongoing?: unknown[]; today?: unknown[] } = {},
): StubRoute => ({
  match: (request) => isGet(request, DOWNTIMES_PATH),
  respond: (request) => {
    const openOnly = new URL(request.url).searchParams.get('openOnly') === 'true';
    const items = openOnly ? (options.ongoing ?? []) : (options.today ?? []);

    return jsonResponse({ items, page: { page: 1, size: 50, total: items.length } });
  },
});

const summaryRoute = (actualDowntimeMinutes = 112): StubRoute => ({
  match: (request) => isGet(request, SUMMARY_PATH),
  respond: () =>
    jsonResponse({
      operatingMinutes: 480,
      actualDowntimeMinutes,
      openIntervalCount: 0,
      overlappingIntervalCount: 0,
    }),
});

const breakdownsRoute = (items: unknown[] = []): StubRoute => ({
  match: (request) => isGet(request, BREAKDOWNS_PATH),
  respond: () => jsonResponse({ items, page: { page: 1, size: 50, total: items.length } }),
});

const reasonsRoute = (
  items: { code: string; codeName: string }[] = [
    { code: 'EQUIPMENT_FAILURE', codeName: '설비 고장' },
    { code: 'MOLD_CHANGE', codeName: '금형 교체' },
  ],
): StubRoute => ({
  match: (request) => isGet(request, CODE_VALUES_PATH),
  respond: () => jsonResponse({ items, page: { page: 1, size: 50, total: items.length } }),
});

const gateRoute = (canInputResult = true): StubRoute => ({
  match: (request) => isGet(request, TERMINAL_PATH),
  respond: () =>
    jsonResponse({
      items: [{ terminalId: TERMINAL_ID, processId: PROCESS_ID, canInputResult }],
      page: { page: 1, size: 50, total: 1 },
    }),
});

const createRoute = (): StubRoute => ({
  match: (request) => request.method === 'POST' && new URL(request.url).pathname === DOWNTIMES_PATH,
  respond: () => jsonResponse(downtime({ downtimeId: 5299 }), { status: 201 }),
});

const closeRoute = (downtimeId: number): StubRoute => ({
  match: (request) =>
    request.method === 'POST' && new URL(request.url).pathname === closePath(downtimeId),
  respond: () => jsonResponse(downtime({ downtimeId })),
});

const IDENTIFIED: PopIdentity = {
  terminalId: TERMINAL_ID,
  processes: [{ processId: PROCESS_ID }],
  equipment: null,
  workerNo: WORKER_NO,
};

const renderScreen = (
  routes: StubRoute[],
  identity: PopIdentity = IDENTIFIED,
  route: string = ROUTE,
) => {
  const { fetch, requests } = createRecordingFetch([...routes, reasonsRoute()]);
  const result = renderWithProviders(
    <PopIdentityProvider value={identity}>
      <DowntimeRegisterScreen />
      <PuToastHost />
    </PopIdentityProvider>,
    { fetch, route },
  );

  return { ...result, requests };
};

const flush = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

const setOnline = (value: boolean): void => {
  Object.defineProperty(globalThis.navigator, 'onLine', { value, configurable: true });
};

const padTimeField = (prefix: string, date: string, time: string): void => {
  fireEvent.click(screen.getByLabelText(`${prefix} ${t.interval.date}`));

  const dialog = screen.getByRole('dialog');
  const keypad = screen.getByRole('group', { name: messages.popUniform.keypad.region });
  const put = (cell: string, digits: string): void => {
    fireEvent.click(within(dialog).getByRole('button', { name: cell }));
    fireEvent.click(
      within(keypad).getByRole('button', { name: messages.popUniform.keypad.clearAll }),
    );
    for (const digit of digits) {
      fireEvent.click(within(keypad).getByRole('button', { name: digit }));
    }
  };

  put(t.interval.pad.year, date.slice(0, 4));
  put(t.interval.pad.month, date.slice(5, 7));
  put(t.interval.pad.day, date.slice(8, 10));
  put(t.interval.pad.hour, time.slice(0, 2));
  put(t.interval.pad.minute, time.slice(3, 5));
  fireEvent.click(within(dialog).getByRole('button', { name: messages.popUniform.dialog.confirm }));
};

const typeInterval = (start: [string, string], end?: [string, string]): void => {
  padTimeField(t.interval.startedAt, start[0], start[1]);

  if (end === undefined) return;

  padTimeField(t.interval.endedAt, end[0], end[1]);
};

const chooseReason = async (): Promise<void> => {
  fireEvent.click(screen.getByRole('combobox', { name: t.reason.detail }));
  fireEvent.click(await screen.findByRole('option', { name: '금형 교체' }));
};

const save = (): void => {
  fireEvent.click(screen.getByRole('button', { name: t.actions.save }));
};

const postedBodies = (requests: RecordedRequest[]): RecordedRequest[] =>
  requests.filter(
    (request) => request.method === 'POST' && request.url.pathname === DOWNTIMES_PATH,
  );

beforeEach(() => {
  setOnline(true);
  globalThis.localStorage.clear();
});

afterEach(() => {
  globalThis.localStorage.clear();
  vi.useRealTimers();
});

describe('DowntimeRegisterScreen — 진행 중 구획', () => {
  it('진행 중 구간을 「끝나지 않은 것만」으로 부르고 **기간을 걸지 않는다**', async () => {
    const { requests } = renderScreen([
      downtimeListRoute({ ongoing: [ongoingDowntime()] }),
      summaryRoute(),
      breakdownsRoute(),
      gateRoute(),
    ]);

    await screen.findByRole('region', { name: t.ongoing.title });

    const call = requests.find(
      (request) =>
        request.url.pathname === DOWNTIMES_PATH &&
        request.url.searchParams.get('openOnly') === 'true',
    );

    expect(call).toBeDefined();
    expect(call?.url.searchParams.get('startedFrom')).toBeNull();
    expect(call?.url.searchParams.get('startedTo')).toBeNull();
    expect(call?.url.searchParams.get('equipmentId')).toBe(String(EQUIPMENT_ID));
  });

  it('「지금 종료」가 멱등키와 사번 헤더를 실어 종료를 부른다', async () => {
    const { requests } = renderScreen([
      downtimeListRoute({ ongoing: [ongoingDowntime({ downtimeId: 5201 })] }),
      summaryRoute(),
      breakdownsRoute(),
      gateRoute(),
      closeRoute(5201),
    ]);

    fireEvent.click(await screen.findByRole('button', { name: t.ongoing.close }));

    await waitFor(() => {
      expect(requests.some((request) => request.url.pathname === closePath(5201))).toBe(true);
    });

    const call = requests.find((request) => request.url.pathname === closePath(5201));
    expect(call?.headers.get('X-Worker-No')).toBe(WORKER_NO);
    expect(call?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(call?.body).toBeNull();
  });
});

describe('DowntimeRegisterScreen — 저장', () => {
  const baseRoutes = () => [
    downtimeListRoute(),
    summaryRoute(),
    breakdownsRoute(),
    gateRoute(),
    createRoute(),
  ];

  it('구간과 사유를 채우면 멱등키·사번 헤더와 함께 등록을 부른다', async () => {
    const { requests } = renderScreen(baseRoutes());

    await flush();
    typeInterval(['2026-08-11', '14:20'], ['2026-08-11', '15:07']);
    await chooseReason();
    save();

    await waitFor(() => {
      expect(postedBodies(requests)).toHaveLength(1);
    });

    const call = postedBodies(requests)[0];
    expect(call?.headers.get('X-Worker-No')).toBe(WORKER_NO);
    expect(call?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(call?.body).toMatchObject({
      equipmentId: EQUIPMENT_ID,
      reasonCode: 'MOLD_CHANGE',
    });
    expect((call?.body as { startedAt: string }).startedAt).toMatch(/^2026-08-11T14:20:00/);
    expect((call?.body as { endedAt?: string }).endedAt).toMatch(/^2026-08-11T15:07:00/);
  });

  it('「아직 진행 중」이면 끝 시각을 보내지 않는다 — 별도 깃발도 없다', async () => {
    const { requests } = renderScreen(baseRoutes());

    await flush();
    typeInterval(['2026-08-11', '14:20']);
    fireEvent.click(screen.getByLabelText(t.interval.stillOngoing));
    await chooseReason();
    save();

    await waitFor(() => {
      expect(postedBodies(requests)).toHaveLength(1);
    });

    const body = postedBodies(requests)[0]?.body as Record<string, unknown>;
    expect('endedAt' in body).toBe(false);
    expect(Object.keys(body).sort()).toEqual(['equipmentId', 'reasonCode', 'startedAt']);
  });

  it('끝이 시작보다 앞서면 저장하지 않고 두 칸에 사유를 세운다', async () => {
    const { requests } = renderScreen(baseRoutes());

    await flush();
    typeInterval(['2026-08-11', '14:20'], ['2026-08-11', '13:00']);
    await chooseReason();
    save();
    await flush();

    expect(postedBodies(requests)).toHaveLength(0);
    expect(screen.getAllByText(t.errors.endedBeforeStarted).length).toBeGreaterThan(0);
  });

  it('사번을 모르면 저장을 막고 그 사유를 말한다', async () => {
    const { requests } = renderScreen(baseRoutes(), { ...IDENTIFIED, workerNo: null });

    await flush();
    typeInterval(['2026-08-11', '14:20'], ['2026-08-11', '15:07']);
    await chooseReason();

    expect(screen.getAllByText(messages.popChrome.workerMissing)).toHaveLength(1);
    expect(screen.getByRole('button', { name: t.actions.save })).toBeDisabled();
    expect(postedBodies(requests)).toHaveLength(0);
  });

  it('겹치는 구간이 있으면 경고하되 **막지 않는다**', async () => {
    const { requests } = renderScreen([
      downtimeListRoute({
        today: [
          downtime({
            startedAt: '2026-08-11T13:05:00+07:00',
            endedAt: '2026-08-11T13:20:00+07:00',
          }),
        ],
      }),
      summaryRoute(),
      breakdownsRoute(),
      gateRoute(),
      createRoute(),
    ]);

    await flush();
    typeInterval(['2026-08-11', '13:10'], ['2026-08-11', '13:30']);
    await chooseReason();

    expect(screen.getByText(/겹칩니다/)).toBeTruthy();

    save();

    await waitFor(() => {
      expect(postedBodies(requests)).toHaveLength(1);
    });
  });
});

describe('DowntimeRegisterScreen — 큐가 받아 온 뒤', () => {
  it('종료가 받아들여지면 진행 중 구획이 내려가고 새 저장이 열린다', async () => {
    let ongoingItems: unknown[] = [ongoingDowntime({ downtimeId: 5201 })];

    const { requests } = renderScreen([
      {
        match: (request) => isGet(request, DOWNTIMES_PATH),
        respond: (request) => {
          const openOnly = new URL(request.url).searchParams.get('openOnly') === 'true';
          const items = openOnly ? ongoingItems : [];

          return jsonResponse({ items, page: { page: 1, size: 50, total: items.length } });
        },
      },
      summaryRoute(),
      breakdownsRoute(),
      gateRoute(),
      {
        match: (request) =>
          request.method === 'POST' && new URL(request.url).pathname === closePath(5201),
        respond: () => {
          ongoingItems = [];

          return jsonResponse(downtime({ downtimeId: 5201 }));
        },
      },
    ]);

    fireEvent.click(await screen.findByRole('button', { name: t.ongoing.close }));

    await waitFor(() => {
      expect(requests.some((request) => request.url.pathname === closePath(5201))).toBe(true);
    });

    await waitFor(() => {
      expect(screen.queryByRole('region', { name: t.ongoing.title })).toBeNull();
    });

    expect(screen.queryByText(t.ongoing.blocksNew)).toBeNull();
  });

  it('저장이 받아들여지면 오늘 집계를 다시 부른다', async () => {
    const { requests } = renderScreen([
      downtimeListRoute(),
      summaryRoute(),
      breakdownsRoute(),
      gateRoute(),
      createRoute(),
    ]);

    await flush();
    const before = requests.filter((request) => request.url.pathname === SUMMARY_PATH).length;

    typeInterval(['2026-08-11', '14:20'], ['2026-08-11', '15:07']);
    await chooseReason();
    save();

    await waitFor(() => {
      expect(
        requests.filter((request) => request.url.pathname === SUMMARY_PATH).length,
      ).toBeGreaterThan(before);
    });
  });

  it('거부 배너를 닫을 수 있고, 새 저장을 시작하면 스스로 내려간다', async () => {
    let attempts = 0;

    const { requests } = renderScreen([
      downtimeListRoute(),
      summaryRoute(),
      breakdownsRoute(),
      gateRoute(),
      {
        match: (request) =>
          request.method === 'POST' && new URL(request.url).pathname === DOWNTIMES_PATH,
        respond: () => {
          attempts += 1;

          return attempts === 1
            ? jsonResponse(
                { errors: [{ scope: 'screen', code: 'SAMPLE_REJECT', message: '합성 거부' }] },
                { status: 422 },
              )
            : jsonResponse(downtime({ downtimeId: 5299 }), { status: 201 });
        },
      },
    ]);

    await flush();
    typeInterval(['2026-08-11', '14:20'], ['2026-08-11', '15:07']);
    await chooseReason();
    save();

    const banner = (await screen.findByText(t.errors.saveFailed)).closest('div[role]');
    expect(banner).not.toBeNull();
    expect(postedBodies(requests)).toHaveLength(1);

    await waitFor(() => {
      expect(screen.queryByText(t.actions.saved)).toBeNull();
    });

    fireEvent.click(within(banner as HTMLElement).getByRole('button', { name: '닫기' }));

    await waitFor(() => {
      expect(screen.queryByText(t.errors.saveFailed)).toBeNull();
    });
  });

  it('닫지 않고 새로 저장해도 앞 회차의 거부는 내려간다', async () => {
    let attempts = 0;

    const { requests } = renderScreen([
      downtimeListRoute(),
      summaryRoute(),
      breakdownsRoute(),
      gateRoute(),
      {
        match: (request) =>
          request.method === 'POST' && new URL(request.url).pathname === DOWNTIMES_PATH,
        respond: () => {
          attempts += 1;

          return attempts === 1
            ? jsonResponse(
                { errors: [{ scope: 'screen', code: 'SAMPLE_REJECT', message: '합성 거부' }] },
                { status: 422 },
              )
            : jsonResponse(downtime({ downtimeId: 5299 }), { status: 201 });
        },
      },
    ]);

    await flush();
    typeInterval(['2026-08-11', '14:20'], ['2026-08-11', '15:07']);
    await chooseReason();
    save();

    expect(await screen.findByText(t.errors.saveFailed)).toBeTruthy();

    typeInterval(['2026-08-11', '09:00'], ['2026-08-11', '09:30']);
    await chooseReason();
    save();

    await waitFor(() => {
      expect(postedBodies(requests)).toHaveLength(2);
    });
    await waitFor(() => {
      expect(screen.queryByText(t.errors.saveFailed)).toBeNull();
    });
  });
});

describe('DowntimeRegisterScreen — 오프라인', () => {
  it('끊겨 있으면 오늘 집계를 부르지 않고 보이는 범위를 이름으로 말한다', async () => {
    setOnline(false);

    const { requests } = renderScreen([downtimeListRoute({ ongoing: [] }), gateRoute()]);

    await flush();

    expect(requests.some((request) => request.url.pathname === SUMMARY_PATH)).toBe(false);
    expect(screen.getByText(t.today.localOnly)).toBeTruthy();
    expect(screen.getByText(t.today.localOnlyDescription)).toBeTruthy();
  });

  it('끊긴 동안 저장한 것은 큐에 담기고 미전송 건수가 상시 보인다', async () => {
    setOnline(false);

    renderScreen([downtimeListRoute({ ongoing: [] }), gateRoute()]);

    await flush();
    typeInterval(['2026-08-11', '14:20'], ['2026-08-11', '15:07']);
    await chooseReason();
    save();

    expect(await screen.findByText(t.header.unsent(1))).toBeTruthy();
    expect(screen.getByText(t.actions.queued)).toBeTruthy();
  });
});

describe('DowntimeRegisterScreen — 설비 미지정', () => {
  it('설비가 없으면 조회를 보내지 않고 그 사실을 먼저 말한다', async () => {
    const { fetch, requests } = createRecordingFetch([gateRoute()]);

    renderWithProviders(
      <PopIdentityProvider value={IDENTIFIED}>
        <DowntimeRegisterScreen />
      </PopIdentityProvider>,
      { fetch, route: '/pop/downtime' },
    );

    await flush();

    expect(screen.getByText(t.errors.equipmentMissing)).toBeTruthy();
    expect(requests.some((request) => request.url.pathname.startsWith(DOWNTIMES_PATH))).toBe(false);
  });
});

describe('DowntimeRegisterScreen — 덜 친 종료 시각', () => {
  it('종료 날짜만 넣고 시각을 비우면 **조용히 진행 중으로 저장하지 않는다**', async () => {
    const { requests } = renderScreen([
      downtimeListRoute(),
      summaryRoute(),
      breakdownsRoute(),
      gateRoute(),
      createRoute(),
    ]);

    await flush();
    typeInterval(['2026-08-11', '14:20']);
    padTimeField(t.interval.endedAt, '2026-08-11', '');
    await chooseReason();
    save();
    await flush();

    expect(postedBodies(requests)).toHaveLength(0);
    expect(screen.getByText(t.errors.endedIncomplete)).toBeTruthy();
  });
});

describe('DowntimeRegisterScreen — 단말에 붙은 설비', () => {
  const TERMINAL_EQUIPMENT_ID = 5102;
  const TERMINAL_EQUIPMENT_CODE = 'SAMPLE-PRS-02';

  const withEquipment: PopIdentity = {
    ...IDENTIFIED,
    equipment: {
      equipmentId: TERMINAL_EQUIPMENT_ID,
      equipmentCode: TERMINAL_EQUIPMENT_CODE,
      equipmentName: '합성 설비',
    },
  };

  it('주소에 설비가 없어도 단말이 붙은 설비로 연다', async () => {
    const { requests } = renderScreen(
      [downtimeListRoute({ today: [downtime()] }), summaryRoute(), breakdownsRoute(), gateRoute()],
      withEquipment,
      '/pop/downtime',
    );

    await flush();

    expect(screen.queryByText(t.errors.equipmentMissing)).toBeNull();

    const asked = requests.find((request) => request.url.pathname === DOWNTIMES_PATH);
    expect(asked?.url.searchParams.get('equipmentId')).toBe(String(TERMINAL_EQUIPMENT_ID));
  });

  it('주소가 가리키는 설비가 단말 것보다 앞선다', async () => {
    const { requests } = renderScreen(
      [downtimeListRoute({ today: [downtime()] }), summaryRoute(), breakdownsRoute(), gateRoute()],
      withEquipment,
    );

    await flush();

    const asked = requests.find((request) => request.url.pathname === DOWNTIMES_PATH);
    expect(asked?.url.searchParams.get('equipmentId')).toBe(String(EQUIPMENT_ID));
  });
});

describe('DowntimeRegisterScreen — 생산 작업 비가동 탭', () => {
  const WORK_ORDER_ID = 582;
  const TAB_ROUTE = `${ROUTE}&workOrderId=${String(WORK_ORDER_ID)}`;
  const workOrderRoute = (): StubRoute => ({
    match: (request) => isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}`),
    respond: () =>
      jsonResponse({ workOrderId: WORK_ORDER_ID, processId: PROCESS_ID, processName: '사출' }),
  });
  const routes = (ongoing: unknown[] = []) => [
    downtimeListRoute({ ongoing }),
    summaryRoute(),
    breakdownsRoute(),
    gateRoute(),
    createRoute(),
    workOrderRoute(),
  ];

  it('사유를 고르면 [지금 시작]이 열리고, 누르면 끝 시각 없이 지금 시작을 보낸다', async () => {
    const { requests } = renderScreen(routes(), IDENTIFIED, TAB_ROUTE);

    const start = await screen.findByRole('button', { name: t.quick.start });
    expect(start).toBeDisabled();
    expect(screen.queryByRole('combobox', { name: t.reason.detail })).toBeNull();

    const mold = await screen.findByRole('button', { name: '금형 교체' });
    await waitFor(() => {
      expect(mold).toBeEnabled();
    });
    fireEvent.click(mold);
    expect(screen.getByRole('button', { name: '금형 교체' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await waitFor(() => {
      expect(start).toBeEnabled();
    });
    fireEvent.click(start);

    await waitFor(() => {
      expect(postedBodies(requests)).toHaveLength(1);
    });
    const body = postedBodies(requests)[0]?.body as Record<string, unknown>;
    expect(body).toMatchObject({ equipmentId: EQUIPMENT_ID, reasonCode: 'MOLD_CHANGE' });
    expect('endedAt' in body).toBe(false);
  });
});
