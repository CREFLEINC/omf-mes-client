import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import {
  PopIdentityProvider,
  UNKNOWN_POP_IDENTITY,
  type PopIdentity,
} from '../../patterns/pop-identity';
import { SCAN_TIMEOUT_MS } from '../../patterns/pop-scan-timeout';
import { lot, mold, receipt, receiptLineFixtures, WORK_ORDER_ID } from './fixtures';
import { MaterialInputScanScreen } from './screen';
import { SUBMIT, isPendingLot } from './test-helpers';
import { PuToastHost } from '../../patterns/pop-uniform';
import { popGateUnidentifiedText } from '../../patterns/pop-process-gate';

const t = messages.materialInputScan;

beforeEach(() => {
  globalThis.localStorage.clear();
});
const UNIDENTIFIED_TEXT = popGateUnidentifiedText(t.confirm.reasons.unidentified, null);

const scannedHas = isPendingLot;

const ROUTE = `/pop/material-input?workOrderId=${String(WORK_ORDER_ID)}`;
const RECEIPTS_PATH = '/logistics/shopfloor-receipts';
const LOTS_PATH = '/trace/lots';
const MOLDS_PATH = '/mdm/molds';
const CODE_VALUES_PATH = '/mdm/code-values';
const TERMINAL_ID = 7901;
const PROCESS_ID = 7902;
const TERMINAL_PROCESSES_PATH = `/mdm/terminals/${String(TERMINAL_ID)}/processes`;

const WORKER_NO = 'SAMPLE-W-0001';

const GATED: PopIdentity = {
  terminalId: TERMINAL_ID,
  processes: [{ processId: PROCESS_ID }],
  equipment: null,
  workerNo: WORKER_NO,
};

const gateRoute = (canInputMaterial: boolean): StubRoute => ({
  match: (request) => isGet(request, TERMINAL_PROCESSES_PATH),
  respond: () => jsonResponse({ items: [{ processId: PROCESS_ID, canInputMaterial }] }),
});

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

const codeValuesRoute = (): StubRoute => ({
  match: (request) => isGet(request, CODE_VALUES_PATH),
  respond: () =>
    jsonResponse({
      items: [
        {
          codeValueId: 7501,
          codeGroupId: 7500,
          code: 'NORMAL',
          codeName: '정상',
          displayOrder: 1,
          isActive: true,
        },
        {
          codeValueId: 7502,
          codeGroupId: 7500,
          code: 'INSPECTION_PENDING',
          codeName: '검사 대기',
          displayOrder: 2,
          isActive: true,
        },
      ],
      page: { page: 1, size: 50, total: 2 },
    }),
});

const receiptRoutes = (): StubRoute[] => [
  codeValuesRoute(),
  {
    match: (request) => isGet(request, RECEIPTS_PATH),
    respond: () => jsonResponse({ items: [receipt()], page: { page: 1, size: 50, total: 1 } }),
  },
  {
    match: (request) => isGet(request, `${RECEIPTS_PATH}/7001`),
    respond: () => jsonResponse({ shopfloorReceipt: receipt(), lines: receiptLineFixtures }),
  },
];

const listBody = (items: unknown[]) => ({
  items,
  page: { page: 1, size: 50, total: items.length },
});

const isExactLotQuery = (request: Request): boolean =>
  new URL(request.url).searchParams.has('lotNo');

const lotsRoute = (items: unknown[]): StubRoute => ({
  match: (request) => isGet(request, LOTS_PATH),
  respond: (request) =>
    jsonResponse(listBody(isExactLotQuery(request) ? items.slice(0, 1) : items)),
});

const partialOnlyLotsRoute = (items: unknown[]): StubRoute => ({
  match: (request) => isGet(request, LOTS_PATH),
  respond: (request) => jsonResponse(listBody(isExactLotQuery(request) ? [] : items)),
});

const moldsRoute = (items: unknown[]): StubRoute => ({
  match: (request) => isGet(request, MOLDS_PATH),
  respond: () => jsonResponse(listBody(items)),
});

const SESSIONS_PATH = '/production/work-sessions';
const WATCH_PATH = `/production/work-orders/${String(WORK_ORDER_ID)}/watch`;
const WORK_SESSION_ID = 7950;
const CONFIRM_MOLD_PATH = `${SESSIONS_PATH}/${String(WORK_SESSION_ID)}:confirm-mold`;

const openSession = {
  workSessionId: WORK_SESSION_ID,
  workOrderId: WORK_ORDER_ID,
  sessionNo: 1,
  terminalId: TERMINAL_ID,
  startedAt: '2026-12-26T08:00:00+07:00',
  statusCode: 'RUNNING',
};

const sessionRoutes = ({ plannedMoldId }: { plannedMoldId: number }): StubRoute[] => [
  {
    match: (request) => isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}`),
    respond: () =>
      jsonResponse({
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'SAMPLE-WO-0001',
        statusCode: 'IN_PROGRESS',
        plannedMoldId,
      }),
  },
  {
    match: (request) => isGet(request, WATCH_PATH),
    respond: () =>
      jsonResponse({
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'SAMPLE-WO-0001',
        statusCode: 'IN_PROGRESS',
        versionNo: 1,
        openSessions: [{ workSessionId: WORK_SESSION_ID, terminalId: TERMINAL_ID }],
      }),
  },
  {
    match: (request) =>
      request.method === 'POST' && new URL(request.url).pathname === CONFIRM_MOLD_PATH,
    respond: () =>
      jsonResponse({
        ...openSession,
        moldId: plannedMoldId,
        moldConfirmedAt: '2026-12-26T01:10:00Z',
      }),
  },
];

interface RecordedRequest {
  method: string;
  url: URL;
}

const renderScreen = (
  routes: StubRoute[],
  identity: PopIdentity = { ...UNKNOWN_POP_IDENTITY, workerNo: WORKER_NO },
) => {
  const requests: RecordedRequest[] = [];
  const stub = createStubFetch([...receiptRoutes(), ...routes]);
  const fetch: StubFetch = async (request) => {
    requests.push({ method: request.method, url: new URL(request.url) });

    return stub(request);
  };

  const view = renderWithProviders(
    <PopIdentityProvider value={identity}>
      <>
        <PuToastHost />
        <MaterialInputScanScreen />
      </>
    </PopIdentityProvider>,
    { fetch, route: ROUTE },
  );

  return { ...view, requests };
};

const scanCode = async (user: ReturnType<typeof userEvent.setup>, code: string): Promise<void> => {
  const field = screen.getByLabelText(t.scan.label);

  await user.type(field, `${code}{Enter}`);
};

describe('MaterialInputScanScreen — 스캔', () => {
  it('읽은 코드로 자재LOT을 찾아 담는다 — 정확 일치를 먼저 묻는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([lotsRoute([lot()])]);

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();

    const lotRequest = requests.find((request) => request.url.pathname === LOTS_PATH);
    expect(lotRequest?.url.searchParams.get('lotNo')).toBe('SAMPLE-LOT-0001');
  });

  it('정확 일치로 집으면 부분 검색을 잇지 않는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([lotsRoute([lot()])]);

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    const lotRequests = requests.filter((request) => request.url.pathname === LOTS_PATH);
    expect(lotRequests).toHaveLength(1);
    expect(lotRequests[0]?.url.searchParams.has('q')).toBe(false);
  });

  it('정확 일치가 비면 부분 검색으로 외부 식별자를 훑는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([partialOnlyLotsRoute([lot()])]);

    await scanCode(user, 'SAMPLE-EXT-0001');

    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();

    const lotRequests = requests.filter((request) => request.url.pathname === LOTS_PATH);
    expect(lotRequests.map((request) => request.url.searchParams.has('lotNo'))).toEqual([
      true,
      false,
    ]);
  });

  it('읽은 값의 대소문자를 바꾸지 않는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([lotsRoute([]), moldsRoute([])]);

    await scanCode(user, 'sample-Lot-0001');
    await screen.findByText(t.scan.outcomes.notFound('sample-Lot-0001'));

    const lotRequest = requests.find((request) => request.url.pathname === LOTS_PATH);
    expect(lotRequest?.url.searchParams.get('lotNo')).toBe('sample-Lot-0001');
  });

  it('자재에서 못 찾으면 금형을 찾는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([lotsRoute([]), moldsRoute([mold()])]);

    await scanCode(user, 'SAMPLE-MLD-01');

    expect(await screen.findByText(t.scan.outcomes.mold('합성 금형 가를'))).toBeTruthy();
    expect(requests.some((request) => request.url.pathname === MOLDS_PATH)).toBe(true);
  });

  it('계획 금형을 스캔하면 열린 작업에 금형 확인을 남긴다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([
      lotsRoute([]),
      moldsRoute([mold()]),
      ...sessionRoutes({ plannedMoldId: 7601 }),
    ]);
    await waitFor(() => {
      expect(requests.some((request) => request.url.pathname === WATCH_PATH)).toBe(true);
    });

    await scanCode(user, 'SAMPLE-MLD-01');

    await waitFor(() => {
      expect(requests.filter((request) => request.url.pathname === CONFIRM_MOLD_PATH)).toHaveLength(
        1,
      );
    });
  });

  it('계획과 다른 금형을 스캔하면 금형 확인을 남기지 않는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([
      lotsRoute([]),
      moldsRoute([mold()]),
      ...sessionRoutes({ plannedMoldId: 7699 }),
    ]);
    await waitFor(() => {
      expect(requests.some((request) => request.url.pathname === WATCH_PATH)).toBe(true);
    });

    await scanCode(user, 'SAMPLE-MLD-01');
    await screen.findByText(t.scan.outcomes.mold('합성 금형 가를'));

    expect(requests.some((request) => request.url.pathname === CONFIRM_MOLD_PATH)).toBe(false);
  });

  it('자재에서 찾았으면 금형은 묻지 않는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([lotsRoute([lot()]), moldsRoute([mold()])]);

    await scanCode(user, 'SAMPLE-LOT-0001');
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));

    expect(requests.some((request) => request.url.pathname === MOLDS_PATH)).toBe(false);
  });

  it('조회가 도는 동안 겹쳐 보내지 않는다', async () => {
    const user = userEvent.setup();

    let releaseLots = (): void => undefined;
    const lotsHeld = new Promise<void>((resolve) => {
      releaseLots = resolve;
    });

    const requests: RecordedRequest[] = [];
    const stub = createStubFetch([...receiptRoutes(), lotsRoute([lot()])]);
    const fetch: StubFetch = async (request) => {
      requests.push({ method: request.method, url: new URL(request.url) });
      if (isGet(request, LOTS_PATH)) await lotsHeld;

      return stub(request);
    };

    renderWithProviders(
      <PopIdentityProvider value={{ ...UNKNOWN_POP_IDENTITY, workerNo: WORKER_NO }}>
        <>
          <PuToastHost />
          <MaterialInputScanScreen />
        </>
      </PopIdentityProvider>,
      { fetch, route: ROUTE },
    );

    const field = screen.getByLabelText(t.scan.label);
    await user.type(field, 'SAMPLE-LOT-0001{Enter}');
    await waitFor(() => {
      expect(requests.filter((request) => request.url.pathname === LOTS_PATH)).toHaveLength(1);
    });

    await user.type(field, 'SAMPLE-LOT-0002{Enter}');

    expect(requests.filter((request) => request.url.pathname === LOTS_PATH)).toHaveLength(1);

    releaseLots();
    await screen.findByText(t.scan.outcomes.material('예시 자재 A를'));
  });

  const renderHeld = (hold: (lotNo: string) => Promise<void> | undefined) => {
    const asked: string[] = [];
    const lots = [1, 2, 4].map((n) =>
      lot({ lotId: 7300 + n, itemId: 7200 + n, lotNo: `SAMPLE-LOT-000${String(n)}` }),
    );
    const stub = createStubFetch([
      ...receiptRoutes(),
      {
        match: (request) => isGet(request, LOTS_PATH),
        respond: (request) => {
          const params = new URL(request.url).searchParams;
          const code = params.get('lotNo') ?? params.get('q');

          return jsonResponse(listBody(lots.filter((one) => one.lotNo === code)));
        },
      },
      moldsRoute([]),
    ]);
    const fetch: StubFetch = async (request) => {
      if (isGet(request, LOTS_PATH)) {
        const lotNo = new URL(request.url).searchParams.get('lotNo');
        if (lotNo !== null) {
          asked.push(lotNo);
          await hold(lotNo);
        }
      }

      return stub(request);
    };
    renderWithProviders(
      <PopIdentityProvider value={{ ...UNKNOWN_POP_IDENTITY, workerNo: WORKER_NO }}>
        <PuToastHost />
        <MaterialInputScanScreen />
      </PopIdentityProvider>,
      { fetch, route: ROUTE },
    );

    return asked;
  };

  it('조회 중에 들어온 스캔은 순서대로 한 번씩 조회하고, 못 찾은 것이 있어도 다음을 처리한다', async () => {
    const user = userEvent.setup();
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const asked = renderHeld((lotNo) => (lotNo === 'SAMPLE-LOT-0001' ? held : undefined));

    for (const code of [
      'SAMPLE-LOT-0001',
      'SAMPLE-LOT-0001',
      'SAMPLE-LOT-0002',
      'NO-SUCH-LOT',
      'SAMPLE-LOT-0002',
      'SAMPLE-LOT-0004',
    ])
      await scanCode(user, code);
    expect(asked).toEqual(['SAMPLE-LOT-0001']);

    release();

    await waitFor(() => {
      expect(scannedHas('SAMPLE-LOT-0004')).toBe(true);
    });
    expect(asked).toEqual(['SAMPLE-LOT-0001', 'SAMPLE-LOT-0002', 'NO-SUCH-LOT', 'SAMPLE-LOT-0004']);
    expect(scannedHas('SAMPLE-LOT-0002')).toBe(true);
    expect(screen.getByText(messages.popUniform.scan.missed(1, 'NO-SUCH-LOT'))).toBeTruthy();
  });

  it('응답이 없으면 조회를 끊고 처리하지 못한 번호를 알린 뒤 다시 스캔을 받는다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      let isSilent = true;
      const asked = renderHeld(() => (isSilent ? new Promise(() => undefined) : undefined));

      await scanCode(user, 'SAMPLE-LOT-0001');
      await scanCode(user, 'SAMPLE-LOT-0002');
      await act(() => vi.advanceTimersByTimeAsync(SCAN_TIMEOUT_MS));

      expect(
        await screen.findByText(
          messages.popUniform.scan.missed(2, 'SAMPLE-LOT-0001, SAMPLE-LOT-0002'),
        ),
      ).toBeTruthy();
      expect(screen.getByText(messages.popUniform.scan.timedOut)).toBeTruthy();

      isSilent = false;
      await scanCode(user, 'SAMPLE-LOT-0002');

      await waitFor(() => {
        expect(scannedHas('SAMPLE-LOT-0002')).toBe(true);
      });
      expect(asked).toEqual(['SAMPLE-LOT-0001', 'SAMPLE-LOT-0002']);
      expect(screen.getByText(messages.popUniform.scan.missed(1, 'SAMPLE-LOT-0001'))).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('빈 값으로는 조회하지 않는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([lotsRoute([lot()])]);

    await user.type(screen.getByLabelText(t.scan.label), '   {Enter}');

    expect(requests.some((request) => request.url.pathname === LOTS_PATH)).toBe(false);
  });
});

describe('MaterialInputScanScreen — 분할 LOT 번호 (008)', () => {
  const ORIGINAL_LOT_NO = 'SYN-MAT-A|1000|261117|100330|0001';
  const SPLIT_LOT_NO = 'SYN-MAT-A|300|261117|100330|0001-S1';
  const original = lot({ lotId: 7311, lotNo: ORIGINAL_LOT_NO, initialQty: 1000 });
  const split = lot({ lotId: 7312, lotNo: SPLIT_LOT_NO, initialQty: 300 });

  const exactLotsRoute = (lots: { lotNo: string }[]): StubRoute => ({
    match: (request) => isGet(request, LOTS_PATH),
    respond: (request) => {
      const params = new URL(request.url).searchParams;
      const lotNo = params.get('lotNo');
      const q = params.get('q') ?? '';

      return jsonResponse(
        listBody(
          lotNo === null
            ? lots.filter((one) => one.lotNo.includes(q))
            : lots.filter((one) => one.lotNo === lotNo),
        ),
      );
    },
  });

  const lotQueries = (requests: RecordedRequest[]): (string | null)[] =>
    requests
      .filter((request) => request.method === 'GET' && request.url.pathname === LOTS_PATH)
      .map(
        (request) =>
          request.url.searchParams.get('lotNo') ?? `q=${request.url.searchParams.get('q') ?? ''}`,
      );

  it('US3-3 분할 LOT 번호(`|`·`-S1`)를 정확 일치로 찾아 분할 LOT 을 담는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([exactLotsRoute([original, split]), moldsRoute([])]);

    await scanCode(user, SPLIT_LOT_NO);

    await waitFor(() => {
      expect(scannedHas(SPLIT_LOT_NO)).toBe(true);
    });
    expect(scannedHas(ORIGINAL_LOT_NO)).toBe(false);
    expect(lotQueries(requests)).toEqual([SPLIT_LOT_NO]);
  });

  it('US3-4 원래 LOT 라벨을 읽으면 원래 LOT 이 담긴다 — 분할 LOT 과 섞이지 않는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen([exactLotsRoute([original, split]), moldsRoute([])]);

    await scanCode(user, ORIGINAL_LOT_NO);

    await waitFor(() => {
      expect(scannedHas(ORIGINAL_LOT_NO)).toBe(true);
    });
    expect(scannedHas(SPLIT_LOT_NO)).toBe(false);

    await scanCode(user, SPLIT_LOT_NO);

    await waitFor(() => {
      expect(scannedHas(SPLIT_LOT_NO)).toBe(true);
    });
    expect(scannedHas(ORIGINAL_LOT_NO)).toBe(true);
    expect(lotQueries(requests)).toEqual([ORIGINAL_LOT_NO, SPLIT_LOT_NO]);
  });
});

describe('MaterialInputScanScreen — 단말 게이팅', () => {
  it('단말을 모르면 게이팅을 조회하지 않는다', async () => {
    const { requests } = renderScreen([lotsRoute([lot()])]);

    await screen.findByText(UNIDENTIFIED_TEXT);
    expect(requests.some((request) => request.url.pathname.includes('/processes'))).toBe(false);
  });
});

describe('MaterialInputScanScreen — 투입 스캔 미사용 공정', () => {
  const workOrderRoute = (materialInputManaged: boolean): StubRoute => ({
    match: (request) => isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}`),
    respond: () =>
      jsonResponse({
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'SAMPLE-WO-0001',
        workOrderTypeCode: 'NORMAL',
        processId: PROCESS_ID,
        processName: '합성 포장',
        materialInputManaged,
      }),
  });

  it('US6-4 W/O 공정이 투입 스캔을 쓰지 않으면 안내를 보이고 스캔 칸·[투입 등록]을 막고 [생산 작업으로]를 연다', async () => {
    renderScreen([lotsRoute([lot()]), gateRoute(true), workOrderRoute(false)], GATED);

    expect(await screen.findByText(t.inputScanOff.title)).toBeTruthy();
    expect(screen.getByText(t.inputScanOff.body)).toBeTruthy();
    expect(screen.getByLabelText(t.scan.label)).toBeDisabled();
    expect(screen.getByRole('button', { name: SUBMIT })).toBeDisabled();
  });
});

describe('MaterialInputScanScreen — 출고됐지만 아직 투입 안 한 LOT', () => {
  const ISSUED_PATH = `/production/work-orders/${String(WORK_ORDER_ID)}/issued-lots`;
  const scanWorkOrder: StubRoute = {
    match: (request) => isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}`),
    respond: () =>
      jsonResponse({
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'SAMPLE-WO-0001',
        workOrderTypeCode: 'NORMAL',
        processId: PROCESS_ID,
        processName: '합성 조립',
        materialInputManaged: true,
      }),
  };
  const issuedRow = (extra: Record<string, unknown>) => ({
    lotId: 1,
    lotNo: 'SYN-A-LOT1',
    itemId: 1,
    itemCode: 'SYN-A',
    itemName: '합성 자재 A',
    uomId: 1,
    uomCode: 'EA',
    issuedQty: 120,
    fieldReturnQty: 0,
    warehouseReturnQty: 0,
    returnedQty: 0,
    scrappedQty: 0,
    filledQty: 0,
    remainingQty: 120,
    inputState: 'SCANNED',
    inputRequired: true,
    lastIssuedAt: '2026-11-30T08:10:00+07:00',
    ...extra,
  });
  const issuedRoute = (items: unknown[]): StubRoute => ({
    match: (request) => isGet(request, ISSUED_PATH),
    respond: () => jsonResponse({ items }),
  });

  it('#480 출고 목록이 비었으면(추적 시스템 연동 작업지시 등) 막지 않고 판정을 서버에 맡긴다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen(
      [lotsRoute([lot()]), gateRoute(true), scanWorkOrder, issuedRoute([])],
      GATED,
    );
    await waitFor(() => {
      expect(requests.some((request) => request.url.pathname === ISSUED_PATH)).toBe(true);
    });
    await screen.findByText('SAMPLE-LOT-0001');
    expect(screen.queryByText(t.issuedLots.emptyTitle)).toBeNull();

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(await screen.findByText(t.scan.outcomes.material('예시 자재 A를'))).toBeTruthy();
  });

  const INPUT_CHECK_PATH = `/production/work-orders/${String(WORK_ORDER_ID)}/input-check`;
  const inputCheckRoute = (respond: () => Response): StubRoute => ({
    match: (request) => isGet(request, INPUT_CHECK_PATH),
    respond,
  });
  const NOT_IN_BOM = '자재 명세에 없는 품목입니다.';

  it('#2312 BOM 명세에 없는 품목 LOT 은 출고 목록이 비어도 스캔 즉시 서버 사유로 막는다', async () => {
    const user = userEvent.setup();
    const { requests } = renderScreen(
      [
        lotsRoute([lot()]),
        gateRoute(true),
        scanWorkOrder,
        issuedRoute([]),
        inputCheckRoute(() =>
          jsonResponse({ accepted: false, code: 'INVALID', field: 'itemId', message: NOT_IN_BOM }),
        ),
      ],
      GATED,
    );
    await screen.findByText('SAMPLE-LOT-0001');

    await scanCode(user, 'SAMPLE-LOT-0001');

    expect(
      await screen.findByText(t.scan.outcomes.rejected(NOT_IN_BOM, 'SAMPLE-LOT-0001')),
    ).toBeTruthy();
    expect(scannedHas('SAMPLE-LOT-0001')).toBe(false);
    const checked = requests.find((request) => request.url.pathname === INPUT_CHECK_PATH);
    expect(checked?.url.searchParams.get('lotId')).toBe(String(lot().lotId));
  });

  const checkedLot = lot({ lotId: 7399, lotNo: 'SAMPLE-LOT-0099', lotTypeCode: 'MATERIAL' });
  const scanChecked = async (check: Record<string, unknown>) => {
    const user = userEvent.setup();
    const view = renderScreen(
      [
        lotsRoute([checkedLot]),
        gateRoute(true),
        scanWorkOrder,
        issuedRoute([issuedRow({ inputState: 'NONE' })]),
        inputCheckRoute(() => jsonResponse(check)),
      ],
      GATED,
    );
    await screen.findByRole('region', { name: t.issuedLots.title });
    await scanCode(user, 'SAMPLE-LOT-0099');
    return { user, ...view };
  };

  const issuedLater = (): { route: StubRoute; open: () => void } => {
    let isOpen = false;
    return {
      route: {
        match: (request) => isGet(request, ISSUED_PATH),
        respond: () =>
          jsonResponse({
            items: isOpen
              ? [
                  issuedRow({
                    lotId: 7399,
                    lotNo: 'SAMPLE-LOT-0099',
                    itemId: 7201,
                    uomId: 7401,
                    lotTypeCode: 'MATERIAL',
                    remainingQty: 80,
                    inputState: 'NONE',
                  }),
                ]
              : [],
          }),
      },
      open: () => {
        isOpen = true;
      },
    };
  };

  it('US6-10 투입 스캔 미사용 공정은 미투입 목록을 묻지도 그리지도 않는다', async () => {
    const { requests } = renderScreen(
      [
        lotsRoute([lot()]),
        gateRoute(true),
        {
          ...scanWorkOrder,
          respond: () =>
            jsonResponse({
              workOrderId: WORK_ORDER_ID,
              workOrderNo: 'SAMPLE-WO-0001',
              workOrderTypeCode: 'NORMAL',
              processId: PROCESS_ID,
              processName: '합성 포장',
              materialInputManaged: false,
            }),
        },
        issuedRoute([issuedRow({ inputState: 'NONE' })]),
      ],
      GATED,
    );

    expect(await screen.findByText(t.inputScanOff.title)).toBeTruthy();
    expect(screen.queryByText('SYN-A-LOT1')).toBeNull();
    expect(requests.some((request) => request.url.pathname === ISSUED_PATH)).toBe(false);
  });
});
