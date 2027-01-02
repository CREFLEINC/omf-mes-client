import { messages } from '@omf-mes/i18n';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
  itemTextsRoute,
} from '../../test/api-harness';
import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { lot, receipt, receiptLineFixtures, WORK_ORDER_ID } from './fixtures';
import { MaterialInputScanScreen } from './screen';
import { SUBMIT, enteredPart, enteredRow } from './test-helpers';
import { PuToastHost } from '../../patterns/pop-uniform';
import { popGateDeniedText } from '../../patterns/pop-process-gate';

const DENIED_TEXT = popGateDeniedText({ processName: null }, 'canInputMaterial');

const t = messages.materialInputScan;

beforeEach(() => {
  globalThis.localStorage.clear();
});
const unsent = messages.popChrome.header.unsent;

const RECORDED = t.entered.sent;

const TERMINAL_ID = 7901;
const PROCESS_ID = 7902;
const WORKER_NO = 'SAMPLE-W-0001';

const ROUTE = `/pop/material-input?workOrderId=${String(WORK_ORDER_ID)}`;

const GATED: PopIdentity = {
  terminalId: TERMINAL_ID,
  processes: [{ processId: PROCESS_ID }],
  equipment: null,
  workerNo: WORKER_NO,
};

const RECEIPTS_PATH = '/logistics/shopfloor-receipts';
const LOTS_PATH = '/trace/lots';
const CODE_VALUES_PATH = '/mdm/code-values';
const CONSUMPTIONS_PATH = '/production/material-consumptions';
const TERMINAL_PROCESSES_PATH = `/mdm/terminals/${String(TERMINAL_ID)}/processes`;
const WATCH_PATH = `/production/work-orders/${String(WORK_ORDER_ID)}/watch`;
const WORK_SESSION_ID = 7601;

const PENDING_KEY = 'omf-mes.material-input-scan.pending';
const OUTBOX_KEY = 'omf-mes.material-input-scan.outbox';

const storedPending = (): { material: { lotId: number } }[] =>
  JSON.parse(globalThis.localStorage.getItem(PENDING_KEY) ?? '[]') as {
    material: { lotId: number };
  }[];

const storedOutbox = (): { body: unknown }[] =>
  JSON.parse(globalThis.localStorage.getItem(OUTBOX_KEY) ?? '[]') as { body: unknown }[];

const pendingItem = (workOrderId: number) => ({
  id: 'sample-pending-1',
  workOrderId,
  workerNo: WORKER_NO,
  workSessionId: null,
  material: {
    lotId: 7301,
    lotNo: 'SAMPLE-LOT-0001',
    itemId: 7201,
    uomId: 7401,
    statusCode: 'NORMAL',
    isHeld: false,
    fourMChange: null,
  },
  qty: '7',
  scannedAt: '2026-10-26T09:00:00.000Z',
});

const isGet = (request: Request, pathname: string): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === pathname;

const isPost = (request: Request, pathname: string): boolean =>
  request.method === 'POST' && new URL(request.url).pathname === pathname;

const sessionsRoute = (items: unknown[]): StubRoute => ({
  match: (request) => isGet(request, WATCH_PATH),
  respond: () =>
    jsonResponse({
      workOrderId: WORK_ORDER_ID,
      workOrderNo: 'SAMPLE-WO-0001',
      statusCode: 'IN_PROGRESS',
      versionNo: 1,
      openSessions: items,
    }),
});

const openSession = (workSessionId = WORK_SESSION_ID) => ({
  workSessionId,
  terminalId: TERMINAL_ID,
});

const backdrop = (lots: unknown[]): StubRoute[] => [
  sessionsRoute([openSession()]),
  {
    match: (request) => isGet(request, RECEIPTS_PATH),
    respond: () => jsonResponse({ items: [receipt()], page: { page: 1, size: 50, total: 1 } }),
  },
  {
    match: (request) => isGet(request, `${RECEIPTS_PATH}/7001`),
    respond: () => jsonResponse({ shopfloorReceipt: receipt(), lines: receiptLineFixtures }),
  },
  {
    match: (request) => isGet(request, CODE_VALUES_PATH),
    respond: () => jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } }),
  },
  {
    match: (request) => isGet(request, '/mdm/uoms'),
    respond: () =>
      jsonResponse({
        items: [{ uomId: 7401, uomCode: 'EA', uomName: '개', decimalScale: 0, isActive: true }],
        page: { page: 1, size: 50, total: 1 },
      }),
  },
  itemTextsRoute((itemId) => ({
    itemCode: `SAMPLE-ITEM-${String(itemId)}`,
    itemName: '합성 품목',
  })),
  {
    match: (request) => isGet(request, TERMINAL_PROCESSES_PATH),
    respond: () => jsonResponse({ items: [{ processId: PROCESS_ID, canInputMaterial: true }] }),
  },
  {
    match: (request) => isGet(request, LOTS_PATH),
    respond: (request) => {
      const lotNo = new URL(request.url).searchParams.get('lotNo');
      const items =
        lotNo === null ? lots : lots.filter((one) => (one as { lotNo?: string }).lotNo === lotNo);

      return jsonResponse({ items, page: { page: 1, size: 50, total: items.length } });
    },
  },
];

interface Sent {
  headers: Headers;
  body: unknown;
}

const UNLINKED_LABEL = '출고 미귀속';

const consumption = (lotId: number, overrides: Record<string, unknown> = {}) => ({
  materialConsumptionId: 6000 + lotId,
  consumptionNo: `SAMPLE-MC-${String(lotId)}`,
  workOrderId: WORK_ORDER_ID,
  itemId: 7201,
  lotId,
  consumptionTypeCode: 'NORMAL',
  inputQty: 12,
  uomId: 7401,
  occurredAt: '2026-08-28T09:00:00+09:00',
  workerId: 1,
  terminalId: 1,
  actualUseProcessId: 7902,
  statusCode: 'RECORDED',
  ...overrides,
});

const renderScreen = (
  lots: unknown[],
  postRoute: StubRoute,
  extra: StubRoute[] = [],
  routeState?: unknown,
) => {
  const sent: Sent[] = [];
  const stub = createStubFetch([...extra, ...backdrop(lots), postRoute]);

  const fetch: StubFetch = async (request) => {
    if (isPost(request, CONSUMPTIONS_PATH)) {
      sent.push({ headers: request.headers, body: await request.clone().json() });
    }

    return stub(request);
  };

  renderWithProviders(
    <PopIdentityProvider value={GATED}>
      <>
        <PuToastHost />
        <MaterialInputScanScreen />
      </>
      <Here />
    </PopIdentityProvider>,
    { fetch, route: ROUTE, routeState },
  );

  return sent;
};

const Here = () => {
  const { pathname, search } = useLocation();

  return <p>지금: {`${pathname}${search}`}</p>;
};

const editor = (): HTMLElement =>
  enteredPart().querySelector<HTMLElement>('[aria-current="true"]') as HTMLElement;

const scannedList = enteredPart;

const okRoute = (bodies: unknown[]): StubRoute => {
  let call = 0;

  return {
    match: (request) => isPost(request, CONSUMPTIONS_PATH),
    respond: () => {
      const body = bodies[call] ?? bodies[bodies.length - 1];
      call += 1;

      return jsonResponse(body, { status: 201 });
    },
  };
};

const prepare = async (
  user: ReturnType<typeof userEvent.setup>,
  entries: readonly (readonly [string, string])[],
): Promise<void> => {
  for (const [code, qty] of entries) {
    await user.type(screen.getByLabelText(t.scan.label), `${code}{Enter}`);
    await screen.findByLabelText(t.scanned.qtyLabel(code));
    await user.clear(screen.getByLabelText(t.scanned.qtyLabel(code)));
    await user.type(screen.getByLabelText(t.scanned.qtyLabel(code)), qty);
    await user.click(screen.getByRole('button', { name: SUBMIT }));
  }
};

const prepareWithoutRecord = async (
  user: ReturnType<typeof userEvent.setup>,
  code: string,
  qty: string,
): Promise<void> => {
  await user.type(screen.getByLabelText(t.scan.label), `${code}{Enter}`);
  await screen.findByLabelText(t.scanned.qtyLabel(code));
  await user.clear(screen.getByLabelText(t.scanned.qtyLabel(code)));
  if (qty !== '') await user.type(screen.getByLabelText(t.scanned.qtyLabel(code)), qty);
};

describe('투입 기록 — 무엇이 나가는가', () => {
  it('필수 여섯만 싣고 보내지 않기로 한 칸은 넣지 않는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]));

    await prepare(user, [['SAMPLE-LOT-0001', '12']]);

    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });

    const body = sent[0]?.body as Record<string, unknown>;
    expect(body).toMatchObject({
      workOrderId: WORK_ORDER_ID,
      itemId: 7201,
      lotId: 7301,
      inputQty: 12,
      uomId: 7401,
    });
    expect(typeof body.occurredAt).toBe('string');

    expect(body).not.toHaveProperty('consumptionTypeCode');
    expect(body).not.toHaveProperty('workerId');
    expect(body).not.toHaveProperty('terminalId');
    expect(body).not.toHaveProperty('traceAccuracyCode');
    expect(body).not.toHaveProperty('allocationMethodCode');
  });

  it('멱등 키와 귀속 사번을 헤더로 싣는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]));

    await prepare(user, [['SAMPLE-LOT-0001', '12']]);

    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });

    expect(sent[0]?.headers.get('Idempotency-Key')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(sent[0]?.headers.get('X-Worker-No')).toBe(WORKER_NO);
    expect(sent[0]?.headers.get('If-Match')).toBeNull();
  });

  it('자재가 둘이면 키도 둘이고 서로 다르다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen(
      [lot(), lot({ lotId: 7302, lotNo: 'SAMPLE-LOT-0002' })],
      okRoute([consumption(7301), consumption(7302)]),
    );

    await prepare(user, [
      ['SAMPLE-LOT-0001', '12'],
      ['SAMPLE-LOT-0002', '5'],
    ]);

    await waitFor(() => {
      expect(sent).toHaveLength(2);
    });

    const keys = sent.map((one) => one.headers.get('Idempotency-Key'));
    expect(new Set(keys).size).toBe(2);
  });
});

describe('투입 기록 — 보내지 않는 경우', () => {
  it('수량이 없으면 기록을 눌러도 나가지 않는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]));

    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '');
    await user.click(screen.getByRole('button', { name: SUBMIT }));

    expect(sent).toHaveLength(0);

    expect(screen.queryByText(t.confirm.reasons.qtyMissing)).toBeNull();
  });

  it('기록한 직후 같은 칸으로 한 번 더 기록되지 않는다', async () => {
    const user = userEvent.setup();

    let releasePost = (): void => undefined;
    const postHeld = new Promise<void>((resolve) => {
      releasePost = resolve;
    });

    const sent: Sent[] = [];
    const stub = createStubFetch([...backdrop([lot()]), okRoute([consumption(7301)])]);
    const fetch: StubFetch = async (request) => {
      if (isPost(request, CONSUMPTIONS_PATH)) {
        sent.push({ headers: request.headers, body: await request.clone().json() });
        await postHeld;
      }

      return stub(request);
    };

    renderWithProviders(
      <PopIdentityProvider value={GATED}>
        <>
          <PuToastHost />
          <MaterialInputScanScreen />
        </>
      </PopIdentityProvider>,
      { fetch, route: ROUTE },
    );

    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '12');
    await user.click(screen.getByRole('button', { name: SUBMIT }));

    await within(scannedList()).findByText(RECORDED);

    expect(screen.getByRole('button', { name: SUBMIT })).toBeDisabled();

    releasePost();
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
  });

  it('0을 치면 오류를 말하고 나가지 않는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]));

    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '0');

    expect(screen.getByText(t.scanned.qtyProblems.notPositive)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: SUBMIT }));

    expect(sent).toHaveLength(0);
  });
});

describe('MaterialInputScanScreen — 세션', () => {
  const confirmOnce = (user: ReturnType<typeof userEvent.setup>): Promise<void> =>
    prepare(user, [['SAMPLE-LOT-0001', '12']]);

  it('열린 세션이 하나면 그 번호를 싣는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]));

    await confirmOnce(user);

    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]?.body).toHaveProperty('workSessionId', WORK_SESSION_ID);
  });

  it('열린 세션이 없으면(작업 시작 전) 투입을 막고 시작하라고 알린다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]), [sessionsRoute([])]);

    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '12');

    expect(await screen.findByText(t.confirm.reasons.notStarted)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: SUBMIT })).toBeDisabled();
    expect(sent).toHaveLength(0);
  });

  it('열린 세션이 여럿이면 매달지 않는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]), [
      sessionsRoute([openSession(), openSession(7602)]),
    ]);

    await confirmOnce(user);

    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]?.body).not.toHaveProperty('workSessionId');
  });

  it('세션 조회가 실패해도 투입을 막지 않는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]), [
      {
        match: (request) => isGet(request, WATCH_PATH),
        respond: () => new Response(null, { status: 500 }),
      },
    ]);

    await confirmOnce(user);

    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]?.body).not.toHaveProperty('workSessionId');
  });
});

describe('MaterialInputScanScreen — 투입 기록과 다음 작업', () => {
  const recordedRoute = (items: unknown[], onCall?: () => void): StubRoute => ({
    match: (request) => isGet(request, CONSUMPTIONS_PATH),
    respond: () => {
      onCall?.();

      return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
    },
  });

  it('기록하면 그것으로 끝나고 남은 일이 없다고 말한다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]), [recordedRoute([])]);

    expect(await screen.findByText(t.remaining.scan)).toBeTruthy();
    expect(screen.queryByRole('button', { name: '투입 확정' })).toBeNull();

    await prepare(user, [['SAMPLE-LOT-0001', '12']]);
    await within(scannedList()).findByText(RECORDED);
    expect(sent).toHaveLength(1);

    expect(screen.getByText(t.remaining.next)).toBeTruthy();
    expect(sent).toHaveLength(1);
  });

  it('불출량을 모르는 LOT은 직접 입력으로 돌리고 다음 작업을 막는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen(
      [lot({ lotId: 7399, lotNo: 'SAMPLE-LOT-0099' })],
      okRoute([consumption(7399)]),
      [recordedRoute([])],
    );

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0099{Enter}');
    expect(await screen.findByText(t.scanned.manualReasons.unknown)).toBeTruthy();
    expect(screen.getByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0099'))).toHaveProperty(
      'value',
      '',
    );
    expect(sent).toHaveLength(0);
  });

  const issuedRoute = (rows: Record<string, unknown>[]): StubRoute => ({
    match: (request) =>
      isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}/issued-lots`),
    respond: () =>
      jsonResponse({
        items: rows.map((row) => ({
          lotId: 7399,
          lotNo: 'SAMPLE-LOT-0099',
          itemId: 7201,
          itemCode: 'SAMPLE-MAT-A',
          itemName: '예시 자재 A',
          lotTypeCode: 'MATERIAL',
          uomId: 7401,
          uomCode: 'EA',
          issuedQty: 80,
          remainingQty: 80,
          inputState: 'NONE',
          inputRequired: true,
          ...row,
        })),
      }),
  });

  const recordedLotRoute: StubRoute = {
    match: (request) => isGet(request, '/trace/lots/7399'),
    respond: () => jsonResponse({ lot: lot({ lotId: 7399, lotNo: 'SAMPLE-LOT-0099' }) }),
  };

  const recordedRow = async (): Promise<HTMLElement> => {
    await waitFor(() => {
      expect(enteredRow('SAMPLE-LOT-0099')).toBeTruthy();
    });
    return enteredRow('SAMPLE-LOT-0099');
  };

  it('기록된 LOT을 다시 스캔하면 잔량을 채우고, 다시 기록하면 누계가 는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301), consumption(7301)]), [
      recordedRoute([]),
    ]);

    await prepare(user, [['SAMPLE-LOT-0001', '12']]);
    expect(await within(scannedList()).findByText('12 EA')).toBeTruthy();

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');
    const field = await screen.findByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'));
    expect(field).toHaveProperty('value', '88');
    expect(within(editor()).getByText('88 EA')).toBeTruthy();
    expect(within(scannedList()).getByText('12 EA')).toBeTruthy();
    expect(screen.getByText(t.remaining.record('예시 자재 A'))).toBeTruthy();

    await user.clear(field);
    await user.type(field, '8');
    await user.click(screen.getByRole('button', { name: SUBMIT }));

    expect(await within(scannedList()).findByText('20 EA')).toBeTruthy();
    await waitFor(() => {
      expect(sent).toHaveLength(2);
    });
    expect(sent.map((one) => (one.body as { inputQty: number }).inputQty)).toEqual([12, 8]);
  });

  it('다음 자재를 스캔해도 보내지 않고, [투입 등록] 한 번에 모두 보낸다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen(
      [lot(), lot({ lotId: 7302, lotNo: 'SAMPLE-LOT-0002', itemId: 7202 })],
      okRoute([consumption(7301), consumption(7302)]),
      [recordedRoute([])],
    );

    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '30');
    await prepareWithoutRecord(user, 'SAMPLE-LOT-0002', '5');
    await user.click(enteredRow('SAMPLE-LOT-0001'));
    expect(await screen.findByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'))).toHaveProperty(
      'value',
      '30',
    );
    expect(within(scannedList()).getAllByText(t.entered.pending)).toHaveLength(2);
    expect(screen.getByText(t.remaining.recordMany(2))).toBeTruthy();
    expect(sent).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: t.scanned.submitCount(2) }));
    await waitFor(() => {
      expect(sent).toHaveLength(2);
    });
    expect(sent.map((one) => one.body)).toMatchObject([
      { lotId: 7301, inputQty: 30 },
      { lotId: 7302, inputQty: 5 },
    ]);
    expect(storedPending()).toHaveLength(0);
  });

  it('수량이 없는 자재가 섞이면 아무것도 보내지 않고 그 자재를 알린다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen(
      [lot(), lot({ lotId: 7302, lotNo: 'SAMPLE-LOT-0002', itemId: 7202 })],
      okRoute([consumption(7301)]),
      [recordedRoute([])],
    );

    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '');
    await prepareWithoutRecord(user, 'SAMPLE-LOT-0002', '5');

    expect(await screen.findByText(t.remaining.qtyNeeded('예시 자재 A'))).toBeTruthy();
    expect(screen.getByRole('button', { name: t.scanned.keypadSubmit })).toBeDisabled();
    expect(sent).toHaveLength(0);
  });

  it('거절된 자재는 이유와 함께 「등록 전」으로 남고, 화면을 다시 열어도 남아 다시 등록할 수 있다', async () => {
    const user = userEvent.setup();
    const reject: StubRoute = {
      match: (request) => isPost(request, CONSUMPTIONS_PATH),
      respond: () =>
        jsonResponse(
          { errors: [{ scope: 'field', field: 'lotId', code: 'INVALID', message: '합성 거절' }] },
          { status: 400 },
        ),
    };
    renderScreen([lot()], reject, [recordedRoute([])]);
    await prepare(user, [['SAMPLE-LOT-0001', '12']]);
    expect(await screen.findByText('합성 거절')).toBeTruthy();
    expect(storedPending()).toMatchObject([{ qty: '12', failReason: '합성 거절' }]);
    expect(storedOutbox()).toHaveLength(0);

    cleanup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]), [recordedRoute([])]);
    expect(await screen.findByText('합성 거절')).toBeTruthy();
    expect(within(enteredRow('SAMPLE-LOT-0001')).getByText(t.entered.failedMark)).toBeTruthy();
    expect(sent).toHaveLength(0);

    await user.click(await screen.findByRole('button', { name: t.scanned.submitQty('12 EA') }));
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(screen.queryByText('합성 거절')).toBeNull();
    expect(storedPending()).toHaveLength(0);
  });

  it('같은 LOT 의 등록 완료 줄에는 「등록 실패」를 붙이지 않는다', async () => {
    const user = userEvent.setup();
    const reject: StubRoute = {
      match: (request) => isPost(request, CONSUMPTIONS_PATH),
      respond: () =>
        jsonResponse(
          { errors: [{ scope: 'field', field: 'lotId', code: 'INVALID', message: '합성 거절' }] },
          { status: 400 },
        ),
    };
    renderScreen([lot()], reject, [recordedRoute([consumption(7301, { inputQty: 12 })])]);
    await waitFor(() => {
      expect(enteredRow('SAMPLE-LOT-0001')).toBeTruthy();
    });

    await prepare(user, [['SAMPLE-LOT-0001', '30']]);
    expect(await screen.findByText('합성 거절')).toBeTruthy();

    const marks = within(scannedList()).getAllByText(t.entered.failedMark);
    expect(marks).toHaveLength(1);
    expect(marks[0]?.closest('tr')).toBe(editor());
    expect(within(scannedList()).getByText('12 EA')).toBeTruthy();
  });

  it('[취소]는 창의 투입을 보내지 않고 버린다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]), [recordedRoute([])]);

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');
    await user.click(
      await screen.findByRole('button', { name: t.scanned.removeMaterial('SAMPLE-LOT-0001') }),
    );

    expect(await screen.findByText(t.scanned.removed('예시 자재 A'))).toBeTruthy();
    expect(within(scannedList()).queryByText(t.entered.pending)).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it('여러 건이 차례로 거절돼도 각 자재의 수량이 그대로 돌아온다', async () => {
    const user = userEvent.setup();
    const reject: StubRoute = {
      match: (request) => isPost(request, CONSUMPTIONS_PATH),
      respond: () =>
        jsonResponse(
          { errors: [{ scope: 'field', field: 'lotId', code: 'INVALID', message: '합성 거절' }] },
          { status: 400 },
        ),
    };
    const sent = renderScreen(
      [lot(), lot({ lotId: 7302, lotNo: 'SAMPLE-LOT-0002', itemId: 7202 })],
      reject,
      [recordedRoute([])],
    );
    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '30');
    await prepareWithoutRecord(user, 'SAMPLE-LOT-0002', '5');
    await user.click(screen.getByRole('button', { name: t.scanned.submitCount(2) }));

    await waitFor(() => {
      expect(within(scannedList()).getAllByText(t.entered.failedMark)).toHaveLength(2);
    });
    expect(sent).toHaveLength(2);
    expect(storedPending()).toMatchObject([
      { material: { lotId: 7301 }, qty: '30' },
      { material: { lotId: 7302 }, qty: '5' },
    ]);
  });

  it('등록하지 않고 화면을 나갔다 오면 보내지 않고 「등록 전」으로 남는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]), [recordedRoute([])]);
    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '30');

    cleanup();
    await new Promise((resolve) => globalThis.setTimeout(resolve, 10));
    const sentLater = renderScreen([lot()], okRoute([consumption(7301)]), [recordedRoute([])]);

    expect(await screen.findByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'))).toHaveProperty(
      'value',
      '30',
    );
    expect(within(editor()).getByText(t.entered.pending)).toBeTruthy();
    expect(storedOutbox()).toHaveLength(0);
    expect([...sent, ...sentLater]).toHaveLength(0);
  });

  it('지난 투입 기록의 단위가 섞였으면 잔량으로 자동 투입하지 않는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]), [
      recordedRoute([
        consumption(7301, { materialConsumptionId: 9102, inputQty: 3, uomId: 7499 }),
        consumption(7301, { materialConsumptionId: 9101 }),
      ]),
    ]);

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');
    await screen.findByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'));
    expect(screen.getByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'))).toHaveProperty(
      'value',
      '',
    );
    expect(sent).toHaveLength(0);
  });

  it('「미전송」을 고쳐 [투입 등록]하면 한 번만 보내고 저장소에 남기지 않는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]), [recordedRoute([])]);

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');
    const field = await screen.findByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'));
    expect(storedPending()).toHaveLength(1);

    await user.clear(field);
    await user.type(field, '8');
    await user.click(screen.getByRole('button', { name: SUBMIT }));

    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(storedPending()).toHaveLength(0);
    expect(within(scannedList()).queryByText(t.entered.pending)).toBeNull();

    cleanup();
    await new Promise((resolve) => globalThis.setTimeout(resolve, 10));
    expect(storedOutbox()).toHaveLength(0);
    expect(sent).toHaveLength(1);
  });

  it('다시 불러온 「미전송」은 그대로 남고 [취소]로 버릴 수 있다', async () => {
    const user = userEvent.setup();
    globalThis.localStorage.setItem(PENDING_KEY, JSON.stringify([pendingItem(WORK_ORDER_ID)]));
    const sent = renderScreen([lot()], okRoute([consumption(7301)]), [recordedRoute([])]);

    const field = await screen.findByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'));
    expect(field).toHaveProperty('value', '7');

    await user.click(
      screen.getByRole('button', { name: t.scanned.removeMaterial('SAMPLE-LOT-0001') }),
    );
    expect(storedPending()).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it('다른 W/O에서 등록하지 않은 투입은 보내지도 지우지도 않는다', async () => {
    globalThis.localStorage.setItem(PENDING_KEY, JSON.stringify([pendingItem(WORK_ORDER_ID + 1)]));
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]), [recordedRoute([])]);

    await prepare(user, [['SAMPLE-LOT-0001', '12']]);
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect((sent[0]?.body as { workOrderId: number }).workOrderId).toBe(WORK_ORDER_ID);
    expect(storedPending()).toMatchObject([{ workOrderId: WORK_ORDER_ID + 1, qty: '7' }]);
  });

  it('다 투입한 LOT을 스캔하면 정보만 보이고, [추가 투입]을 눌러야 입력이 열리며 그때 막는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]), [
      recordedRoute([consumption(7301, { inputQty: 100 })]),
    ]);

    await waitFor(() => {
      expect(within(enteredRow('SAMPLE-LOT-0001')).getByText('100 EA')).toBeTruthy();
    });
    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');

    expect(await screen.findByText(t.scan.outcomes.allInput('예시 자재 A'))).toBeTruthy();
    expect(screen.queryByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'))).toBeNull();
    expect(storedPending()).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: t.scanned.extraInput }));
    const field = screen.getByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'));
    expect(screen.getByText(t.remaining.record('예시 자재 A'))).toBeTruthy();

    await user.type(field, '3');
    await user.click(screen.getByRole('button', { name: SUBMIT }));
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
  });

  it('실적 입력 기능이 없는 단말은 투입을 모두 마치면 투입 스캔만 하는 단말이라고 알린다', async () => {
    renderScreen([lot()], okRoute([consumption(7301)]), [
      recordedRoute([
        consumption(7301, { inputQty: 100 }),
        consumption(7302, { itemId: 7202, inputQty: 180 }),
        consumption(7303, { itemId: 7203, inputQty: 50 }),
      ]),
    ]);

    expect(await screen.findByText(t.inputOnly.title)).toBeTruthy();
    expect(screen.getByText(t.inputOnly.body)).toBeTruthy();
  });
});

describe('#3136 투입을 다 마치면 「작업 이어하기」로 실적 등록 화면에 간다', () => {
  const CONTINUE = t.confirm.continueWork;
  const recordedRoute = (items: unknown[]): StubRoute => ({
    match: (request) => isGet(request, CONSUMPTIONS_PATH),
    respond: () => jsonResponse({ items, page: { page: 1, size: 200, total: items.length } }),
  });
  const resultCapable: StubRoute = {
    match: (request) => isGet(request, TERMINAL_PROCESSES_PATH),
    respond: () =>
      jsonResponse({
        items: [{ processId: PROCESS_ID, canInputMaterial: true, canInputResult: true }],
      }),
  };
  const issuedOk: StubRoute = {
    match: (request) =>
      isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}/issued-lots`),
    respond: () => jsonResponse({ items: [], pendingIssues: [], requirements: [] }),
  };
  beforeEach(() => {
    globalThis.localStorage.clear();
  });
  const allInput = recordedRoute([
    consumption(7301, { inputQty: 100 }),
    consumption(7302, { itemId: 7202, inputQty: 180 }),
    consumption(7303, { itemId: 7203, inputQty: 50 }),
  ]);

  it('실적 입력 단말에서 미완료가 0 이면 우측 하단 버튼이 「작업 이어하기」가 되고, 누르면 같은 W/O 실적 화면으로 간다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], okRoute([consumption(7301)]), [resultCapable, issuedOk, allInput]);

    const button = await screen.findByRole('button', { name: CONTINUE });
    expect(screen.queryByText(t.inputOnly.title)).toBeNull();

    await user.click(button);
    expect(
      await screen.findByText(`지금: /pop/production-result?workOrderId=${String(WORK_ORDER_ID)}`),
    ).toBeTruthy();
  });

  it('다 마친 뒤에도 LOT 을 스캔해 수량을 입력하는 동안은 다시 「투입 등록」 버튼이다', async () => {
    const user = userEvent.setup();
    renderScreen([lot({ lotId: 7399, lotNo: 'SAMPLE-LOT-EXTRA' })], okRoute([consumption(7399)]), [
      resultCapable,
      issuedOk,
      allInput,
    ]);

    await screen.findByRole('button', { name: CONTINUE });
    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-EXTRA{Enter}');

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: CONTINUE })).toBeNull();
    });
    expect(screen.getByRole('button', { name: SUBMIT })).toBeTruthy();
  });

  it('출고 LOT 조회에 실패하면(미완료를 모른다) 「작업 이어하기」를 보이지 않는다', async () => {
    renderScreen([lot()], okRoute([consumption(7301)]), [
      resultCapable,
      {
        match: (request) =>
          isGet(request, `/production/work-orders/${String(WORK_ORDER_ID)}/issued-lots`),
        respond: () => jsonResponse({ title: '오류' }, { status: 500 }),
      },
      allInput,
    ]);

    await waitFor(() => {
      expect(within(enteredRow('SAMPLE-LOT-0003')).getByText('50 EA')).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: CONTINUE })).toBeNull();
  });

  it('아직 서버로 가지 않은 투입(미전송)이 있으면 「작업 이어하기」를 보이지 않는다 — 화면을 떠나면 전송이 멈춘다', async () => {
    globalThis.localStorage.setItem(
      OUTBOX_KEY,
      JSON.stringify([
        {
          idempotencyKey: 'sample-unsent-1',
          workerNo: '1001',
          body: {
            workOrderId: WORK_ORDER_ID,
            itemId: 7203,
            lotId: 7303,
            inputQty: 1,
            uomId: 7401,
            occurredAt: '2026-08-28T09:00:00+09:00',
          },
        },
      ]),
    );
    const held: StubRoute = {
      match: (request) => isPost(request, CONSUMPTIONS_PATH),
      respond: () => new Promise<Response>(() => undefined),
    };
    renderScreen([lot()], held, [resultCapable, issuedOk, allInput]);

    expect(await screen.findByText(unsent(1))).toBeTruthy();
    await waitFor(() => {
      expect(within(enteredRow('SAMPLE-LOT-0003')).getByText('50 EA')).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: CONTINUE })).toBeNull();
  });

  it('미완료가 남아 있으면 「작업 이어하기」를 보이지 않는다', async () => {
    renderScreen([lot()], okRoute([consumption(7301)]), [
      resultCapable,
      issuedOk,
      recordedRoute([consumption(7301, { inputQty: 100 })]),
    ]);

    await waitFor(() => {
      expect(within(enteredRow('SAMPLE-LOT-0001')).getByText('100 EA')).toBeTruthy();
    });
    expect(screen.queryByRole('button', { name: CONTINUE })).toBeNull();
  });

  it('투입 전용 단말(실적 입력 권한 없음)은 다 마쳐도 「작업 이어하기」 없이 안내만 낸다', async () => {
    renderScreen([lot()], okRoute([consumption(7301)]), [issuedOk, allInput]);

    expect(await screen.findByText(t.inputOnly.title)).toBeTruthy();
    expect(screen.queryByRole('button', { name: CONTINUE })).toBeNull();
  });
});

describe('MaterialInputScanScreen — 미전송 큐', () => {
  it('보내는 동안 미전송 건수를 헤더가 낸다', async () => {
    const user = userEvent.setup();

    let releasePost = (): void => undefined;
    const postHeld = new Promise<void>((resolve) => {
      releasePost = resolve;
    });

    const stub = createStubFetch([...backdrop([lot()]), okRoute([consumption(7301)])]);
    const fetch: StubFetch = async (request) => {
      if (isPost(request, CONSUMPTIONS_PATH)) await postHeld;

      return stub(request);
    };

    renderWithProviders(
      <PopIdentityProvider value={GATED}>
        <>
          <PuToastHost />
          <MaterialInputScanScreen />
        </>
      </PopIdentityProvider>,
      { fetch, route: ROUTE },
    );

    await screen.findByLabelText(t.scan.label);
    expect(screen.queryByText(unsent(1))).toBeNull();

    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '12');
    await user.click(screen.getByRole('button', { name: SUBMIT }));

    expect(await within(scannedList()).findByText(RECORDED)).toBeTruthy();
    expect(await screen.findByText(unsent(1))).toBeTruthy();

    releasePost();
    await waitFor(() => {
      expect(screen.queryByText(unsent(1))).toBeNull();
    });
  });

  it('키는 큐 항목에 붙어 있어 재전송해도 바뀌지 않는다', async () => {
    const user = userEvent.setup();

    let attempt = 0;
    const sent: Sent[] = [];
    const stub = createStubFetch([...backdrop([lot()])]);
    const fetch: StubFetch = async (request) => {
      if (isPost(request, CONSUMPTIONS_PATH)) {
        sent.push({ headers: request.headers, body: await request.clone().json() });
        attempt += 1;

        if (attempt === 1) throw new TypeError('Failed to fetch');

        return jsonResponse(consumption(7301), { status: 201 });
      }

      return stub(request);
    };

    renderWithProviders(
      <PopIdentityProvider value={GATED}>
        <>
          <PuToastHost />
          <MaterialInputScanScreen />
        </>
      </PopIdentityProvider>,
      { fetch, route: ROUTE },
    );

    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '12');
    await user.click(screen.getByRole('button', { name: SUBMIT }));

    await screen.findByText(unsent(1));
    globalThis.dispatchEvent(new Event('online'));

    await waitFor(() => {
      expect(sent.length).toBeGreaterThanOrEqual(2);
    });

    const keys = sent.map((one) => one.headers.get('Idempotency-Key'));
    expect(new Set(keys).size).toBe(1);
  });
});

describe('MaterialInputScanScreen — 게이트와 쓰기', () => {
  const deniedBackdrop = (lots: unknown[]): StubRoute[] => [
    {
      match: (request) => isGet(request, TERMINAL_PROCESSES_PATH),
      respond: () => jsonResponse({ items: [{ processId: PROCESS_ID, canInputMaterial: false }] }),
    },
    ...backdrop(lots),
  ];

  it('권한이 닫힌 단말에서는 기록이 나가지 않는다', async () => {
    const user = userEvent.setup();
    const sent: Sent[] = [];
    const stub = createStubFetch([...deniedBackdrop([lot()]), okRoute([consumption(7301)])]);
    const fetch: StubFetch = async (request) => {
      if (isPost(request, CONSUMPTIONS_PATH)) {
        sent.push({ headers: request.headers, body: await request.clone().json() });
      }

      return stub(request);
    };

    renderWithProviders(
      <PopIdentityProvider value={GATED}>
        <>
          <PuToastHost />
          <MaterialInputScanScreen />
        </>
      </PopIdentityProvider>,
      { fetch, route: ROUTE },
    );

    await screen.findByText(DENIED_TEXT);
    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '12');

    const record = screen.getByRole('button', { name: SUBMIT });
    expect(record).toHaveProperty('disabled', true);

    await user.click(record);
    expect(sent).toHaveLength(0);
    expect(within(scannedList()).queryByText(RECORDED)).toBeNull();
  });
});

describe('MaterialInputScanScreen — 저장소에서 되살린 큐', () => {
  it('모양이 깨진 항목은 버리고 성한 것만 보낸다', async () => {
    globalThis.localStorage.setItem(
      'omf-mes.material-input-scan.outbox',
      JSON.stringify([
        { idempotencyKey: 'broken-1', workerNo: WORKER_NO },
        { idempotencyKey: 'broken-2', body: { workOrderId: 1, itemId: 1, lotId: 1 } },
        {
          idempotencyKey: 'sound-1',
          workerNo: WORKER_NO,
          body: {
            workOrderId: WORK_ORDER_ID,
            itemId: 7201,
            lotId: 7301,
            inputQty: 3,
            uomId: 7401,
            occurredAt: '2026-09-01T09:00:00+09:00',
          },
        },
      ]),
    );

    const sent = renderScreen([lot()], okRoute([consumption(7301)]));

    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]?.headers.get('Idempotency-Key')).toBe('sound-1');

    await waitFor(() => {
      expect(screen.queryByText(/미전송/)).toBeNull();
    });

    globalThis.localStorage.clear();
  });
});

describe('MaterialInputScanScreen — 공정 반제품 투입(피처 016)', () => {
  const WIP_LOT_NO = 'SAMPLE-WIP-0001';
  const wipLot = (overrides: Record<string, unknown> = {}) =>
    lot({
      lotId: 7351,
      lotNo: WIP_LOT_NO,
      itemId: 7251,
      lotTypeCode: 'WIP',
      producedOperation: {
        workOrderId: 7800,
        operationSeq: 10,
        processCode: 'SAMPLE-P10',
        processName: '가공',
      },
      wipProducedQty: 100,
      wipRemainingQty: 40,
      ...overrides,
    });
  const noRecords: StubRoute = {
    match: (request) => isGet(request, CONSUMPTIONS_PATH),
    respond: () => jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } }),
  };
  const rowOf = enteredRow;
  const rejectRoute = (status: number, body: unknown): StubRoute => ({
    match: (request) => isPost(request, CONSUMPTIONS_PATH),
    respond: () => jsonResponse(body, { status }),
  });

  it('US2-1·SC-004 반제품을 스캔하면 불출 줄 없이도 남은 전량을 채우고, 칩·근거를 보이며, 등록하면 그 양으로 보낸다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen(
      [wipLot(), lot()],
      okRoute([consumption(7351, { inputQty: 40 }), consumption(7301)]),
      [noRecords],
    );

    await user.type(screen.getByLabelText(t.scan.label), `${WIP_LOT_NO}{Enter}`);
    const field = await screen.findByLabelText(t.scanned.qtyLabel(WIP_LOT_NO));
    expect(field).toHaveProperty('value', '40');
    expect(screen.queryByText(/투입량에 채웠습니다/)).toBeNull();
    expect(screen.getByRole('button', { name: t.scanned.removeMaterial(WIP_LOT_NO) })).toBeTruthy();
    expect(sent).toHaveLength(0);

    const row = rowOf(WIP_LOT_NO);
    expect(within(row).getByText(t.wip.chip(10, '가공'))).toBeTruthy();
    expect(screen.getByText('실적 100 · 투입 60 · 잔량 40 EA')).toBeTruthy();
    expect(within(row).getByText(t.entered.pending)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: SUBMIT }));
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]?.body).toMatchObject({ lotId: 7351, inputQty: 40, uomId: 7401 });
  });

  it('US2-1 · Q7 줄여서 나눠 넣으면 그 양만 보내고, 줄 근거가 「투입 · 남은」을 따라가며, 다시 스캔하면 남은 양을 채운다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen(
      [wipLot(), lot()],
      okRoute([consumption(7351, { inputQty: 30 }), consumption(7301)]),
      [noRecords],
    );

    await user.type(screen.getByLabelText(t.scan.label), `${WIP_LOT_NO}{Enter}`);
    const field = await screen.findByLabelText(t.scanned.qtyLabel(WIP_LOT_NO));
    await user.clear(field);
    await user.type(field, '30');
    await user.click(screen.getByRole('button', { name: SUBMIT }));
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]?.body).toMatchObject({ lotId: 7351, inputQty: 30 });
    await waitFor(() => {
      expect(within(rowOf(WIP_LOT_NO)).getByText('30 EA')).toBeTruthy();
    });
    expect(within(rowOf(WIP_LOT_NO)).queryByText(UNLINKED_LABEL)).toBeNull();

    await user.type(screen.getByLabelText(t.scan.label), `${WIP_LOT_NO}{Enter}`);
    await waitFor(() => {
      expect(screen.getByLabelText(t.scanned.qtyLabel(WIP_LOT_NO))).toHaveProperty('value', '10');
    });
    expect(screen.getByText('실적 100 · 투입 90 · 잔량 10 EA')).toBeTruthy();
  });

  const rejectFirst = (): StubRoute => {
    let isFirst = true;
    return {
      match: (request) => isPost(request, CONSUMPTIONS_PATH),
      respond: () => {
        if (!isFirst) return jsonResponse(consumption(7351), { status: 201 });
        isFirst = false;
        return jsonResponse(
          { errors: [{ scope: 'field', field: 'inputQty', code: 'X', message: '합성 거절' }] },
          { status: 400 },
        );
      },
    };
  };

  it('다른 LOT 을 스캔해도 거절된 LOT 은 「등록 실패」로 남는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([wipLot(), lot()], rejectFirst(), [noRecords]);

    await prepare(user, [[WIP_LOT_NO, '40']]);
    expect(await screen.findByText(t.confirm.failed)).toBeTruthy();

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');
    await screen.findByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'));
    expect(within(rowOf(WIP_LOT_NO)).getByText(t.entered.failedMark)).toBeTruthy();
    expect(sent).toHaveLength(1);
  });

  it('남은 투입 가능 수량보다 많이 넣으면 칸 아래 알리고 단추를 잠가 보내지도 넘어가지도 않는다(omf-all-around#376 10번)', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([wipLot()], okRoute([consumption(7351)]), [noRecords]);

    await prepare(user, [[WIP_LOT_NO, '50']]);

    expect(await screen.findByText(t.scanned.qtyProblems.overWipLeft('40 EA'))).toBeTruthy();
    expect(screen.getByRole('button', { name: SUBMIT })).toBeDisabled();
    expect(sent).toHaveLength(0);
  });

  it('수량이 넘는 반제품이 남아 있으면 다른 LOT 을 스캔해도 한꺼번에 등록하지 못한다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([wipLot(), lot()], okRoute([consumption(7351), consumption(7301)]), [
      noRecords,
    ]);

    await prepareWithoutRecord(user, WIP_LOT_NO, '50');
    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '10');

    expect(screen.getByRole('button', { name: t.scanned.keypadSubmit })).toBeDisabled();
    expect(sent).toHaveLength(0);
  });

  it('US2-3 화면은 유형으로 막지 않고 앞 공정이 아니라는 서버 400 문구를 그대로 보인다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen(
      [wipLot()],
      rejectRoute(400, {
        errors: [
          {
            scope: 'field',
            field: 'lotId',
            code: 'INVALID',
            message: '이 W/O 의 앞 공정 반제품이 아닙니다',
          },
        ],
      }),
      [noRecords],
    );

    await prepare(user, [[WIP_LOT_NO, '40']]);

    expect(await screen.findByText('이 W/O 의 앞 공정 반제품이 아닙니다')).toBeTruthy();
    expect(sent).toHaveLength(1);
  });

  it('US2-1 남은 수량이 0 인 반제품은 채우지 않고 「모두 투입」으로 보이기만 한다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([wipLot({ wipRemainingQty: 0 })], okRoute([]), [noRecords]);

    await user.type(screen.getByLabelText(t.scan.label), `${WIP_LOT_NO}{Enter}`);

    expect(await screen.findByText(t.wip.allInput('SAMPLE-ITEM-7251'))).toBeTruthy();
    expect(screen.queryByLabelText(t.scanned.qtyLabel(WIP_LOT_NO))).toBeNull();
    expect(sent).toHaveLength(0);
  });
});

describe('MaterialInputScanScreen — 키패드 소수점', () => {
  const uomRoute = (decimalScale: number, uomCode: string): StubRoute => ({
    match: (request) => isGet(request, '/mdm/uoms'),
    respond: () =>
      jsonResponse({
        items: [{ uomId: 7401, uomCode, uomName: uomCode, decimalScale, isActive: true }],
        page: { page: 1, size: 50, total: 1 },
      }),
  });

  it('키보드로 단위 소수 자릿수를 넘게 치면 알리고 등록을 막는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]));

    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '1.5');
    await screen.findAllByText('EA');

    expect(screen.getByText(t.scanned.qtyProblems.tooManyDecimals(0))).toBeTruthy();
    const record = screen.getByRole('button', { name: SUBMIT });
    expect(record).toBeDisabled();
    await user.click(record);
    expect(sent).toHaveLength(0);
  });

  it('단위를 풀지 못하면 자릿수 검사로 막지 않는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]), [
      {
        match: (request) => isGet(request, '/mdm/uoms'),
        respond: () => new Response(null, { status: 500 }),
      },
    ]);

    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '1.5');

    expect(screen.queryByText(t.scanned.qtyProblems.tooManyDecimals(0))).toBeNull();
    await user.click(screen.getByRole('button', { name: SUBMIT }));
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
  });
});
