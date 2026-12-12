import { messages } from '@omf-mes/i18n';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { toPlantDateTimeParts } from '../../patterns/plant-time';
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
  breakdown,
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

  it('끝난 구간이 섞여 오면 진행 중으로 그리지 않는다', async () => {
    renderScreen([
      downtimeListRoute({ ongoing: [downtime()] }),
      summaryRoute(),
      breakdownsRoute(),
      gateRoute(),
    ]);

    await flush();

    expect(screen.queryByRole('region', { name: t.ongoing.title })).toBeNull();
    expect(screen.queryByText(t.ongoing.blocksNew)).toBeNull();
  });

  it('진행 중이 없으면 그 구획이 아예 서지 않는다', async () => {
    renderScreen([downtimeListRoute(), summaryRoute(), breakdownsRoute(), gateRoute()]);

    await flush();

    expect(screen.queryByRole('region', { name: t.ongoing.title })).toBeNull();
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

  it('끊긴 채 종료하면 종료 시각이 서버 도착 시각임을 그 자리에서 알린다', async () => {
    setOnline(false);

    renderScreen([
      downtimeListRoute({ ongoing: [ongoingDowntime({ downtimeId: 5202 })] }),
      summaryRoute(),
      breakdownsRoute(),
      gateRoute(),
    ]);

    fireEvent.click(await screen.findByRole('button', { name: t.ongoing.close }));

    expect(await screen.findByText(t.ongoing.closedQueued)).toBeTruthy();
    expect(screen.queryByText(t.ongoing.closed)).toBeNull();

    setOnline(true);
  });

  it('진행 중이 있으면 새 저장을 막고 먼저 할 일을 말한다', async () => {
    renderScreen([
      downtimeListRoute({ ongoing: [ongoingDowntime()] }),
      summaryRoute(),
      breakdownsRoute(),
      gateRoute(),
    ]);

    await screen.findByRole('region', { name: t.ongoing.title });
    const saveButton = screen.getByRole('button', { name: t.actions.save });
    expect(saveButton).toBeDisabled();
    expect(saveButton).toHaveAttribute('title', t.ongoing.blocksNew);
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

  it('시작 시각과 사유가 차기 전에는 「실적 저장」이 잠긴다 (스펙 §5-1 활성 조건)', async () => {
    renderScreen(baseRoutes());

    await flush();
    const saveButton = screen.getByRole('button', { name: t.actions.save });
    expect(saveButton).toBeDisabled();

    typeInterval(['2026-08-11', '14:20'], ['2026-08-11', '15:07']);
    expect(saveButton).toBeDisabled();

    await chooseReason();
    expect(saveButton).toBeEnabled();
  });

  it('⛔ 아무것도 손대지 않은 화면은 조용히 맞이한다 — 빈 화면을 경고로 맞이하지 않는다', async () => {
    renderScreen(baseRoutes());

    await flush();

    expect(screen.queryByText(t.actions.needStarted)).not.toBeInTheDocument();
    expect(screen.queryByText(t.actions.needReason)).not.toBeInTheDocument();
  });

  it('한 칸이라도 건드리면 무엇이 모자란지 말한다 — 사유를 고르면 시작 시각을 가리킨다', async () => {
    renderScreen(baseRoutes());

    await flush();
    await chooseReason();

    expect(screen.getByRole('button', { name: t.actions.save })).toHaveAttribute(
      'title',
      t.actions.needStarted,
    );
  });

  it('시작 시각만 차면 이번엔 사유를 말한다 — 한 번에 하나씩 가리킨다', async () => {
    renderScreen(baseRoutes());

    await flush();
    typeInterval(['2026-08-11', '14:20'], ['2026-08-11', '15:07']);

    expect(screen.getByRole('button', { name: t.actions.save })).toHaveAttribute(
      'title',
      t.actions.needReason,
    );
  });

  it('아직 아무것도 적지 않았으면 「다시 입력」이 잠긴다 — 비울 것이 없다', async () => {
    renderScreen(baseRoutes());

    await flush();
    expect(screen.getByRole('button', { name: t.actions.reset })).toBeDisabled();

    typeInterval(['2026-08-11', '14:20']);
    expect(screen.getByRole('button', { name: t.actions.reset })).toBeEnabled();
  });

  it('받았는데 0건이면 「등록된 사유가 없다」고 말한다 — 연결을 의심시키지 않는다', async () => {
    renderScreen([reasonsRoute([]), ...baseRoutes()]);

    expect(await screen.findByText(t.errors.reasonsEmpty)).toBeTruthy();
    expect(screen.queryByText(t.errors.reasonsLoadFailed)).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: t.reason.detail })).toBeDisabled();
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

  it('단말 게이팅이 닫혀 있으면 막고, 판정하지 못한 것과 다른 말을 한다', async () => {
    renderScreen([
      downtimeListRoute(),
      summaryRoute(),
      breakdownsRoute(),
      gateRoute(false),
      createRoute(),
    ]);

    expect(await screen.findByText(t.errors.gateDenied)).toBeTruthy();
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

describe('DowntimeRegisterScreen — 합계만 못 받았을 때', () => {
  it('오늘 기록 조회가 실패해도 구획은 서 있고 그 자리에서 다시 시도한다', async () => {
    renderScreen([
      {
        match: (request) =>
          isGet(request, DOWNTIMES_PATH) &&
          new URL(request.url).searchParams.get('openOnly') !== 'true',
        respond: () => new Response('', { status: 500 }),
      },
      downtimeListRoute(),
      summaryRoute(),
      breakdownsRoute(),
      gateRoute(),
    ]);

    expect(await screen.findByText(t.today.title)).toBeInTheDocument();
    expect(await screen.findByText(t.today.loadFailed)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.today.retry })).toBeInTheDocument();
  });

  it('⛔ 500 이 실어 보낸 개발자 문장을 화면에 내지 않는다', async () => {
    renderScreen([
      {
        match: (request) => isGet(request, DOWNTIMES_PATH),
        respond: () =>
          jsonResponse({ code: 'NOT_FOUND', message: '씨앗에 없는 자원입니다.' }, { status: 500 }),
      },
      downtimeListRoute(),
      summaryRoute(),
      breakdownsRoute(),
      gateRoute(),
    ]);

    await screen.findByText(t.today.title);

    expect(screen.queryByText('씨앗에 없는 자원입니다.')).not.toBeInTheDocument();
  });

  it('보이는 줄은 서버 목록이므로 **「내 단말 입력분만」이라 부르지 않는다**', async () => {
    renderScreen([
      downtimeListRoute({ today: [downtime()] }),
      {
        match: (request) => isGet(request, SUMMARY_PATH),
        respond: () =>
          jsonResponse(
            { errors: [{ scope: 'screen', code: 'SAMPLE_FAIL', message: '합성 실패' }] },
            { status: 500 },
          ),
      },
      breakdownsRoute(),
      gateRoute(),
    ]);

    expect(await screen.findByText(new RegExp(t.errors.summaryUnavailable))).toBeTruthy();
    expect(screen.queryByText(t.today.localOnly)).toBeNull();
    expect(screen.queryByText(t.today.localOnlyDescription)).toBeNull();
  });
});

describe('DowntimeRegisterScreen — 고장 연결', () => {
  it('연결한 고장의 정지 시각을 **제안만** 하고 자동으로 넣지 않는다', async () => {
    renderScreen([
      downtimeListRoute(),
      summaryRoute(),
      breakdownsRoute([breakdown({ stoppedAt: '2026-08-11T14:20:00+07:00' })]),
      gateRoute(),
      createRoute(),
    ]);

    fireEvent.click(await screen.findByRole('combobox', { name: t.breakdown.title }));
    fireEvent.click(await screen.findByRole('option', { name: /SAMPLE-MLF-0088/ }));

    const startDate = screen.getByLabelText(`${t.interval.startedAt} ${t.interval.date}`);

    expect(screen.getByText(t.breakdown.suggestStart('14:20'))).toBeTruthy();
    expect(startDate).toHaveAttribute('data-value', '');

    fireEvent.click(screen.getByRole('button', { name: t.breakdown.applySuggestion }));

    await waitFor(() => {
      expect(startDate).toHaveAttribute('data-value', '2026-08-11');
    });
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

describe('DowntimeRegisterScreen — 시간이 흐른 뒤', () => {
  it('20분 열어 둔 뒤 [지금]으로 찍어도 미래 시각으로 막지 않는다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-08-11T09:00:00+07:00'));

    const { requests } = renderScreen([
      downtimeListRoute(),
      summaryRoute(),
      breakdownsRoute(),
      gateRoute(),
      createRoute(),
    ]);

    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20 * 60_000);
    });

    fireEvent.click(screen.getAllByRole('button', { name: t.interval.now })[0] as HTMLElement);
    await chooseReason();
    save();

    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.queryByText(t.errors.future)).toBeNull();
    expect(postedBodies(requests)).toHaveLength(1);
  }, 15_000);
});

const durationText = (): string | undefined =>
  document.querySelector('.dt-dur')?.textContent ?? undefined;

describe('DowntimeRegisterScreen — 구간을 치기 전', () => {
  it('산출할 수 없으면 이유를 적지 않고 「—」로 둔다 — 0분과도 갈라진다', async () => {
    renderScreen([downtimeListRoute(), summaryRoute(), breakdownsRoute(), gateRoute()]);

    await flush();

    const empty = `${t.interval.duration} ${t.interval.durationAuto}`;
    expect(durationText()).toBe(empty);

    typeInterval(['2026-08-11', '14:20']);
    expect(durationText()).toBe(empty);

    fireEvent.click(screen.getByLabelText(t.interval.stillOngoing));
    expect(durationText()).toBe(empty);
  });

  it('구간이 갖춰지면 길이를 낸다', async () => {
    renderScreen([downtimeListRoute(), summaryRoute(), breakdownsRoute(), gateRoute()]);

    await flush();
    typeInterval(['2026-08-11', '14:20'], ['2026-08-11', '15:07']);

    expect(durationText()).toBe(`${t.interval.duration} 47분`);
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

  it('오류는 그 칸 바로 아래 한 줄로 서고, 칸과 읽어 주는 연결로 이어진다', async () => {
    renderScreen([downtimeListRoute(), summaryRoute(), breakdownsRoute(), gateRoute()]);

    await flush();
    padTimeField(t.interval.startedAt, '2026-08-11', '');

    const message = screen.getByText(t.errors.startedIncomplete);
    const dateField0 = screen.getByLabelText(`${t.interval.startedAt} ${t.interval.date}`);
    expect(message.closest('.pu-field')).toBe(dateField0.closest('.pu-field'));

    const dateField = screen.getByLabelText(`${t.interval.startedAt} ${t.interval.date}`);
    expect(dateField).toHaveAttribute('aria-invalid', 'true');
    expect(dateField.getAttribute('aria-describedby')).toContain(message.id);
  });

  it('시작을 아직 안 쳤어도 끝 칸의 문제를 바로 말한다', async () => {
    renderScreen([downtimeListRoute(), summaryRoute(), breakdownsRoute(), gateRoute()]);

    await flush();
    padTimeField(t.interval.endedAt, '2026-08-11', '');

    expect(await screen.findByText(t.errors.endedIncomplete)).toBeTruthy();
  });
});

describe('DowntimeRegisterScreen — 작업 줄', () => {
  it('[실적 저장]만 주 버튼이고 [지금 종료]·[지금]·[입력 초기화]는 보조 버튼이다', async () => {
    renderScreen([
      downtimeListRoute({ ongoing: [ongoingDowntime()] }),
      summaryRoute(),
      breakdownsRoute(),
      gateRoute(),
    ]);

    await screen.findByRole('region', { name: t.ongoing.title });

    const isPrimary = (button: HTMLElement): boolean => button.classList.contains('primary');
    screen.getAllByRole('button', { name: t.interval.now }).forEach((button) => {
      expect(isPrimary(button)).toBe(false);
    });
    expect(isPrimary(screen.getByRole('button', { name: t.ongoing.close }))).toBe(false);
    expect(isPrimary(screen.getByRole('button', { name: t.actions.reset }))).toBe(false);
    expect(isPrimary(screen.getByRole('button', { name: t.actions.save }))).toBe(true);
  });
});

describe('DowntimeRegisterScreen — 설비를 아직 고르지 않았을 때', () => {
  it('건수를 0으로 말하지 않고 무엇을 해야 나오는지 알린다', async () => {
    renderScreen(
      [downtimeListRoute(), summaryRoute(), breakdownsRoute(), gateRoute()],
      IDENTIFIED,
      '/pop/downtime',
    );

    await flush();

    expect(screen.getAllByText(t.today.notAsked).length).toBeGreaterThan(0);
    expect(screen.queryByText(new RegExp(t.today.summary(0, '')))).toBeNull();
    expect(screen.queryByText(t.today.empty)).toBeNull();
  });

  it('설비가 정해지면 건수를 말한다', async () => {
    renderScreen([
      downtimeListRoute({ today: [downtime()] }),
      summaryRoute(),
      breakdownsRoute(),
      gateRoute(),
    ]);

    await flush();

    expect(screen.queryByText(t.today.notAsked)).toBeNull();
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

  it('단말을 모르면 설비가 아니라 단말 등록을 말한다', async () => {
    renderScreen(
      [downtimeListRoute(), summaryRoute(), breakdownsRoute(), gateRoute()],
      { ...IDENTIFIED, terminalId: null, processes: null },
      '/pop/downtime',
    );

    await flush();

    expect(screen.getByText(t.errors.gateUnidentified)).toBeTruthy();
    expect(screen.queryByText(t.errors.equipmentMissing)).toBeNull();

    expect(screen.getAllByText(t.today.notAskedUnidentified).length).toBeGreaterThan(0);
    expect(screen.queryByText(t.today.notAsked)).toBeNull();
  });
});

describe('DowntimeRegisterScreen — 건수와 합계의 모집단', () => {
  const todayInterval = (): { start: [string, string]; end: [string, string] } => {
    const localDay = (at: Date): string => toPlantDateTimeParts(at.toISOString())?.date ?? '';
    const plantHour = (at: Date): string =>
      (toPlantDateTimeParts(at.toISOString())?.time ?? '00:00').slice(0, 2);

    const now = new Date();
    const day = localDay(now);
    const earlier = new Date(now.getTime() - 60 * 60 * 1000);

    if (localDay(earlier) !== day) return { start: [day, '00:00'], end: [day, '00:00'] };

    return {
      start: [day, `${plantHour(earlier)}:00`],
      end: [day, `${plantHour(earlier)}:30`],
    };
  };

  const echoCreateRoute = (onCreated?: (created: unknown) => void): StubRoute => ({
    match: (request) =>
      request.method === 'POST' && new URL(request.url).pathname === DOWNTIMES_PATH,
    respond: async (request) => {
      const body = (await request.json()) as Record<string, unknown>;
      const created = { ...downtime({ downtimeId: 5299 }), ...body };
      onCreated?.(created);

      return jsonResponse(created, { status: 201 });
    },
  });

  it('서버 합계에 아직 없는 줄이 섞이면 범위를 말한다', async () => {
    renderScreen([
      downtimeListRoute(),
      summaryRoute(),
      breakdownsRoute(),
      gateRoute(),
      echoCreateRoute(),
    ]);

    await flush();
    expect(screen.queryByText(t.today.unsettled(1))).toBeNull();

    const { start, end } = todayInterval();
    typeInterval(start, end);
    await chooseReason();
    save();

    expect(await screen.findByText(t.today.unsettled(1))).toBeTruthy();
    expect(screen.getByText(t.today.unsettledDescription)).toBeTruthy();
  });

  it('서버 목록이 그 건을 알게 되면 범위 안내를 걷는다', async () => {
    let todayItems: unknown[] = [];

    renderScreen([
      {
        match: (request) => isGet(request, DOWNTIMES_PATH),
        respond: (request) => {
          const openOnly = new URL(request.url).searchParams.get('openOnly') === 'true';
          const items = openOnly ? [] : todayItems;

          return jsonResponse({ items, page: { page: 1, size: 50, total: items.length } });
        },
      },
      summaryRoute(),
      breakdownsRoute(),
      gateRoute(),
      echoCreateRoute((created) => {
        todayItems = [created];
      }),
    ]);

    await flush();

    const { start, end } = todayInterval();
    typeInterval(start, end);
    await chooseReason();
    save();

    await waitFor(() => {
      expect(screen.queryByText(t.today.unsettled(1))).toBeNull();
    });

    expect(screen.getByText(new RegExp(t.today.summary(1, '')))).toBeTruthy();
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

  it('공정이 여럿인 단말도 작업지시의 공정으로 판정해 막지 않는다', async () => {
    renderScreen(
      routes(),
      { ...IDENTIFIED, processes: [{ processId: PROCESS_ID }, { processId: PROCESS_ID + 1 }] },
      TAB_ROUTE,
    );

    const mold = await screen.findByRole('button', { name: '금형 교체' });
    await waitFor(() => {
      expect(mold).toBeEnabled();
    });
    fireEvent.click(mold);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.quick.start })).toBeEnabled();
    });
  });

  it('진행 중이면 큰 카드와 [비가동 종료] 하나만 둔다', async () => {
    renderScreen(routes([ongoingDowntime()]), IDENTIFIED, TAB_ROUTE);

    expect(await screen.findByRole('region', { name: t.quick.runningTitle })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.ongoing.close })).toBeEnabled();
    expect(screen.queryByRole('button', { name: t.quick.start })).toBeNull();
  });

  it('[시각 지정]은 종전 입력으로, [지금 시작으로]는 다시 단추판으로', async () => {
    renderScreen(routes(), IDENTIFIED, TAB_ROUTE);

    fireEvent.click(await screen.findByRole('button', { name: t.quick.manual }));
    expect(screen.getByRole('combobox', { name: t.reason.detail })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.save })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: t.quick.back }));
    expect(await screen.findByRole('button', { name: t.quick.start })).toBeInTheDocument();
  });

  it('작업지시 없이(메뉴) 오면 종전 입력 그대로다', async () => {
    renderScreen(routes());

    expect(await screen.findByRole('combobox', { name: t.reason.detail })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.quick.start })).toBeNull();
  });
});
