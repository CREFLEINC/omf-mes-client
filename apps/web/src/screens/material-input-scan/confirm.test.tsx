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
} from '../../test/api-harness';
import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { POP_WORK_ENTRY_PATH } from '../../patterns/pop-screen-catalog';
import { expandItemGroups } from '../../test/item-groups';
import { lot, receipt, receiptLineFixtures, WORK_ORDER_ID } from './fixtures';
import { MaterialInputScanScreen } from './screen';
import { PuToastHost } from '../../patterns/pop-uniform';
import { popGateDeniedText } from '../../patterns/pop-process-gate';

const DENIED_TEXT = popGateDeniedText({ processName: null }, 'canInputMaterial');

const t = messages.materialInputScan;

beforeEach(() => {
  globalThis.localStorage.clear();
});
const unsent = messages.popChrome.header.unsent;

const qtyPart =
  (text: string) =>
  (_content: string, element: Element | null): boolean =>
    element?.classList.contains('mi-prog-text') === true && element.textContent === text;

const RECORDED = /^[1-9]\d* \/ /;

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
const WORK_SESSIONS_PATH = '/production/work-sessions';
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
  match: (request) => isGet(request, WORK_SESSIONS_PATH),
  respond: () => jsonResponse({ items, page: { page: 1, size: 50, total: items.length } }),
});

const openSession = (workSessionId = WORK_SESSION_ID) => ({
  workSessionId,
  workOrderId: WORK_ORDER_ID,
  sessionNo: 2,
  terminalId: TERMINAL_ID,
  shiftId: 1,
  startedAt: '2026-09-01T08:00:00+09:00',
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
  {
    match: (request) =>
      request.method === 'GET' && /^\/mdm\/items\/\d+$/.test(new URL(request.url).pathname),
    respond: (request) => {
      const itemId = Number(new URL(request.url).pathname.split('/').pop());

      return jsonResponse({
        item: { itemId, itemCode: `SAMPLE-ITEM-${String(itemId)}`, itemName: '합성 품목' },
        editability: {},
      });
    },
  },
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
  within(screen.getByRole('list', { name: t.scanned.materialsLabel })).getByRole('button', {
    pressed: true,
  });

const scannedList = (): HTMLElement => screen.getByRole('list', { name: t.scanned.materialsLabel });

const nothingScanned = (): boolean =>
  within(scannedList()).queryByText(t.scanned.pendingMark) === null &&
  within(scannedList()).queryByText(RECORDED) === null;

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
    await user.click(screen.getByRole('button', { name: t.scanned.keypadSubmit }));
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

describe('투입 기록 — 결과를 어떻게 말하는가', () => {
  it('현장 수령 줄 없이 받아 준 투입에도 「출고 미귀속」을 붙이지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], okRoute([consumption(7301)]));

    await prepare(user, [['SAMPLE-LOT-0001', '12']]);
    await within(scannedList()).findByText(RECORDED);

    expect(screen.queryByText(UNLINKED_LABEL)).toBeNull();
  });

  it('실사용 공정이 채워져 와도 그것만으로는 표시가 붙지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], okRoute([consumption(7301, { shopfloorReceiptLineId: 7101 })]));

    await prepare(user, [['SAMPLE-LOT-0001', '12']]);
    await within(scannedList()).findByText(RECORDED);

    const item = within(scannedList()).getByText('SAMPLE-LOT-0001').closest('li');
    expect(item).not.toBeNull();
    expect(within(item as HTMLElement).queryByText(UNLINKED_LABEL)).toBeNull();
    expect(within(item as HTMLElement).getByText(RECORDED)).toBeTruthy();
  });

  it('기록된 줄에 기록 표시가 붙는다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], okRoute([consumption(7301)]));

    await prepare(user, [['SAMPLE-LOT-0001', '12']]);

    expect(await within(scannedList()).findByText(RECORDED)).toBeTruthy();
  });

  it('보낸 투입은 칸 없이 고칠 수 없다고 말한다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], okRoute([consumption(7301)]));

    await prepare(user, [['SAMPLE-LOT-0001', '12']]);
    await within(scannedList()).findByText(RECORDED);
    expect(screen.getByText(t.scan.outcomes.recorded('예시 자재 A', '12 EA'))).toBeTruthy();
    expect(screen.queryByText(/SAMPLE-LOT-0001 /)).toBeNull();

    expect(
      screen.queryByRole('button', { name: t.scanned.removeMaterial('SAMPLE-LOT-0001') }),
    ).toBeNull();
    expect(screen.queryByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'))).toBeNull();
    expect(screen.getByRole('textbox', { name: t.qty.title })).toBeDisabled();
    expect(screen.getByRole('button', { name: t.scanned.keypadSubmit })).toBeDisabled();
  });

  it('기록한 뒤에도 담은 목록이 남는다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], okRoute([consumption(7301)]));

    await prepare(user, [['SAMPLE-LOT-0001', '12']]);
    await within(scannedList()).findByText(RECORDED);

    expect(within(scannedList()).getByText('SAMPLE-LOT-0001')).toBeTruthy();
  });

  it('첫 건부터 실패하면 실패로 말한다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], {
      match: (request) => isPost(request, CONSUMPTIONS_PATH),
      respond: () => new Response(null, { status: 403 }),
    });

    await prepare(user, [['SAMPLE-LOT-0001', '12']]);

    expect(await screen.findByText(t.confirm.failed)).toBeTruthy();
    expect(screen.getByText(messages.httpError.forbidden)).toBeTruthy();

    expect(within(scannedList()).queryByText(RECORDED)).toBeNull();
    await waitFor(() => {
      expect(nothingScanned()).toBe(true);
    });
  });
});

describe('투입 기록 — 보내지 않는 경우', () => {
  it('수량이 없으면 기록을 눌러도 나가지 않는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]));

    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '');
    await user.click(screen.getByRole('button', { name: t.scanned.keypadSubmit }));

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
    await user.click(screen.getByRole('button', { name: t.scanned.keypadSubmit }));

    await within(scannedList()).findByText(RECORDED);

    expect(screen.getByRole('button', { name: t.scanned.keypadSubmit })).toBeDisabled();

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
    await user.click(screen.getByRole('button', { name: t.scanned.keypadSubmit }));

    expect(sent).toHaveLength(0);
  });
});

describe('투입 기록 — 담은 목록의 표시', () => {
  it('기록 전에는 기록 표시가 붙지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], okRoute([consumption(7301)]));

    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '12');

    const item = within(scannedList()).getByText('SAMPLE-LOT-0001').closest('li');
    expect(item).not.toBeNull();
    expect(within(item as HTMLElement).queryByText(UNLINKED_LABEL)).toBeNull();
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
    expect(screen.getByRole('button', { name: t.scanned.keypadSubmit })).toBeDisabled();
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
        match: (request) => isGet(request, WORK_SESSIONS_PATH),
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

    expect(screen.getByText(t.remaining.done)).toBeTruthy();
    expect(sent).toHaveLength(1);
  });

  it('「작업지시」 단추는 투입 전에는 꺼져 있다', async () => {
    renderScreen([lot()], okRoute([consumption(7301)]), [recordedRoute([])]);

    expect(await screen.findByText(t.remaining.scan)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.scanned.toWorkOrders })).toBeDisabled();
  });

  it('투입 등록을 하면 「작업지시」 단추가 켜지고 누르면 작업지시 목록으로 간다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], okRoute([consumption(7301)]), [recordedRoute([])]);

    await prepare(user, [['SAMPLE-LOT-0001', '12']]);
    await within(scannedList()).findByText(RECORDED);
    const button = screen.getByRole('button', { name: t.scanned.toWorkOrders });
    expect(button).toBeEnabled();

    await user.click(button);
    expect(await screen.findByText(`지금: ${POP_WORK_ENTRY_PATH}`)).toBeTruthy();
  });

  it('이미 투입한 기록이 있는 작업지시는 처음부터 「작업지시」 단추가 켜져 있다', async () => {
    renderScreen([lot()], okRoute([consumption(7301)]), [
      recordedRoute([consumption(7301, { inputQty: 30 })]),
    ]);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: t.scanned.toWorkOrders })).toBeEnabled();
    });
  });

  it('미전송 투입은 다음 작업을 막지 않고 「다음 스캔 때 전송합니다」라고 말한다', async () => {
    const user = userEvent.setup();
    renderScreen(
      [lot(), lot({ lotId: 7302, lotNo: 'SAMPLE-LOT-0002', itemId: 7202 })],
      okRoute([consumption(7301)]),
      [recordedRoute([])],
    );

    await prepare(user, [['SAMPLE-LOT-0001', '12']]);
    await within(scannedList()).findByText(RECORDED);
    await prepareWithoutRecord(user, 'SAMPLE-LOT-0002', '5');

    expect(screen.getByText(t.remaining.sending('예시 자재 B', '5 EA'))).toBeTruthy();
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
    expect(screen.queryByText(t.scanned.pendingHint)).toBeNull();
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
    const list = await screen.findByRole('list', { name: t.scanned.materialsLabel });
    await waitFor(() => {
      expandItemGroups(list);
      expect(within(list).getByText('SAMPLE-LOT-0099')).toBeTruthy();
    });
    return within(list).getByText('SAMPLE-LOT-0099');
  };

  it('수령 기록이 없는 자재 LOT은 출고 잔량을 미리 채운다', async () => {
    const user = userEvent.setup();
    renderScreen([lot({ lotId: 7399, lotNo: 'SAMPLE-LOT-0099' })], okRoute([consumption(7399)]), [
      recordedRoute([]),
      issuedRoute([{}]),
    ]);

    await screen.findByText('잔량 80 EA');
    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0099{Enter}');
    const field = await screen.findByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0099'));

    expect(field).toHaveProperty('value', '80');
    expect(screen.queryByText(t.scanned.manualReasons.unknown)).toBeNull();
    expect(screen.getByText(t.scanned.pendingHint)).toBeTruthy();
  });

  it('수령 기록이 없는 자재 LOT을 다시 스캔하면 출고 잔량에서 이미 투입한 양을 뺀 만큼 채운다', async () => {
    const user = userEvent.setup();
    renderScreen([lot({ lotId: 7399, lotNo: 'SAMPLE-LOT-0099' })], okRoute([consumption(7399)]), [
      recordedRoute([consumption(7399, { inputQty: 30 })]),
      issuedRoute([{ inputState: 'SCANNED' }]),
      recordedLotRoute,
    ]);

    await recordedRow();
    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0099{Enter}');
    const field = await screen.findByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0099'));

    expect(field).toHaveProperty('value', '50');
  });

  it('출고 잔량을 모두 투입한 자재 LOT은 채우지 않고 추가 투입으로 안내한다', async () => {
    const user = userEvent.setup();
    renderScreen([lot({ lotId: 7399, lotNo: 'SAMPLE-LOT-0099' })], okRoute([consumption(7399)]), [
      recordedRoute([consumption(7399, { inputQty: 80 })]),
      issuedRoute([{ inputState: 'SCANNED' }]),
      recordedLotRoute,
    ]);

    await recordedRow();
    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0099{Enter}');

    expect(await screen.findByRole('button', { name: t.scanned.extraInput })).toBeTruthy();
    expect(screen.queryByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0099'))).toBeNull();
  });

  it('단위가 다른 출고 줄로는 채우지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen([lot({ lotId: 7399, lotNo: 'SAMPLE-LOT-0099' })], okRoute([consumption(7399)]), [
      recordedRoute([]),
      issuedRoute([{ uomId: 7402, uomCode: 'KG' }]),
    ]);

    await screen.findByText('잔량 80 KG');
    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0099{Enter}');

    expect(await screen.findByText(t.scanned.manualReasons.unknown)).toBeTruthy();
    expect(screen.getByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0099'))).toHaveProperty(
      'value',
      '',
    );
  });

  it('수령 기록이 없는 LOT의 줄에도 품목명과 품목코드를 함께 보인다', async () => {
    const user = userEvent.setup();
    renderScreen([lot({ lotId: 7399, lotNo: 'SAMPLE-LOT-0099' })], okRoute([consumption(7399)]), [
      recordedRoute([]),
    ]);

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0099{Enter}');
    await screen.findByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0099'));
    expandItemGroups(scannedList());
    const row = (await within(scannedList()).findByText('SAMPLE-LOT-0099')).closest(
      'li',
    ) as HTMLElement;

    expect(await within(row).findByText('합성 품목 (SAMPLE-ITEM-7201)')).toBeTruthy();
  });

  it('같은 품목 두 번째 LOT 을 스캔해 투입하면 묶음은 접힌 채 수량 합계만 바뀐다', async () => {
    const user = userEvent.setup();
    renderScreen(
      [lot(), lot({ lotId: 7399, lotNo: 'SAMPLE-LOT-0099' })],
      okRoute([consumption(7399, { inputQty: 5 })]),
      [
        recordedRoute([consumption(7301, { inputQty: 30 }), consumption(7399, { inputQty: 10 })]),
        issuedRoute([{ inputState: 'SCANNED' }]),
        recordedLotRoute,
      ],
    );
    const group = (): HTMLElement =>
      within(scannedList()).getByRole('button', {
        name: (name) => name.endsWith(t.groups.lotCount(2)),
      });

    const list = await screen.findByRole('list', { name: t.scanned.materialsLabel });
    expect(await within(list).findByText(qtyPart(t.pairs.progress('40', null, 'EA')))).toBeTruthy();
    expect(group().getAttribute('aria-expanded')).toBe('false');

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0099{Enter}');
    const field = await screen.findByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0099'));
    await user.clear(field);
    await user.type(field, '5');
    await user.click(screen.getByRole('button', { name: t.scanned.keypadSubmit }));

    expect(
      await within(group()).findByText(qtyPart(t.pairs.progress('45', null, 'EA'))),
    ).toBeTruthy();
    expect(group().getAttribute('aria-expanded')).toBe('false');
    expect(within(scannedList()).queryByText('SAMPLE-LOT-0099')).toBeNull();
  });

  it('이미 기록된 투입을 줄에 보이고, 스캔하면 남은 수령 양을 미리 채운다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], okRoute([consumption(7301)]), [
      recordedRoute([consumption(7301, { inputQty: 30 })]),
    ]);

    const row = (): HTMLElement =>
      within(scannedList()).getByText('SAMPLE-LOT-0001').closest('li') as HTMLElement;
    expect(await screen.findByText(qtyPart('30 / 100 EA'))).toBeTruthy();
    expect(within(row()).getByText(RECORDED)).toBeTruthy();

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');
    const field = await screen.findByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'));
    expect(field).toHaveProperty('value', '70');
    expect(within(editor()).getByText(t.pairs.progressLabel)).toBeTruthy();
    expect(within(editor()).getByText(qtyPart('30 / 100 EA'))).toBeTruthy();
  });

  it('기록 목록을 못 받으면 수령 수량을 미리 채운다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], okRoute([consumption(7301)]), [
      {
        match: (request) => isGet(request, CONSUMPTIONS_PATH),
        respond: () => new Response(null, { status: 500 }),
      },
    ]);

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');
    const field = await screen.findByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'));
    await waitFor(() => {
      expect(field).toHaveProperty('value', '100');
    });
  });

  it('기록된 LOT을 다시 스캔하면 잔량을 채우고, 다시 기록하면 누계가 는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301), consumption(7301)]), [
      recordedRoute([]),
    ]);

    await prepare(user, [['SAMPLE-LOT-0001', '12']]);
    expect(await within(scannedList()).findByText(qtyPart('12 / 100 EA'))).toBeTruthy();

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');
    const field = await screen.findByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'));
    expect(field).toHaveProperty('value', '88');
    expect(within(editor()).getByText(qtyPart('12 / 100 EA'))).toBeTruthy();
    expect(screen.getByText(t.remaining.sending('예시 자재 A', '88 EA'))).toBeTruthy();

    await user.clear(field);
    await user.type(field, '8');
    await user.click(screen.getByRole('button', { name: t.scanned.keypadSubmit }));

    expect(await within(scannedList()).findByText(qtyPart('20 / 100 EA'))).toBeTruthy();
    await waitFor(() => {
      expect(sent).toHaveLength(2);
    });
    expect(sent.map((one) => (one.body as { inputQty: number }).inputQty)).toEqual([12, 8]);
  });

  it('기록된 LOT의 줄을 누르기만 하면 보이기만 하고 다음 작업을 막지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], okRoute([consumption(7301)]), [recordedRoute([])]);

    await prepare(user, [['SAMPLE-LOT-0001', '12']]);
    await within(scannedList()).findByText(RECORDED);

    const row = within(scannedList()).getByText('SAMPLE-LOT-0001').closest('button') as HTMLElement;
    await user.click(row);
    expect(screen.queryByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'))).toBeNull();
    expect(screen.getByRole('textbox', { name: t.qty.title })).toBeDisabled();
    expect(screen.getByText(t.remaining.done)).toBeTruthy();
  });

  it('스캔하면 잔량으로 잡고, 다음 스캔에서 (고친 양으로) 보낸다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen(
      [lot(), lot({ lotId: 7302, lotNo: 'SAMPLE-LOT-0002', itemId: 7202 })],
      okRoute([consumption(7301), consumption(7302)]),
      [recordedRoute([])],
    );

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');
    const field = await screen.findByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'));
    expect(field).toHaveProperty('value', '100');
    expect(screen.getByText(t.scanned.pendingHint)).toBeTruthy();
    expect(
      screen.getByRole('button', { name: t.scanned.undoMaterial('SAMPLE-LOT-0001') }),
    ).toBeTruthy();
    expect(sent).toHaveLength(0);

    await user.clear(field);
    await user.type(field, '30');
    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0002{Enter}');

    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect((sent[0]?.body as { lotId: number; inputQty: number }).inputQty).toBe(30);
    expect((sent[0]?.body as { lotId: number }).lotId).toBe(7301);
  });

  it('[취소]는 창의 투입을 보내지 않고 버린다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]), [recordedRoute([])]);

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');
    await user.click(
      await screen.findByRole('button', { name: t.scanned.undoMaterial('SAMPLE-LOT-0001') }),
    );

    expect(await screen.findByText(t.scan.outcomes.undone('예시 자재 A'))).toBeTruthy();
    expect(within(scannedList()).queryByText(t.scanned.pendingMark)).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it('스캔하면 「미전송」으로 저장하고, 다음 스캔에서 보내며 지운다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen(
      [lot(), lot({ lotId: 7302, lotNo: 'SAMPLE-LOT-0002', itemId: 7202 })],
      okRoute([consumption(7301)]),
      [recordedRoute([])],
    );

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');
    await screen.findByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'));
    expect(storedPending()).toHaveLength(1);
    expect(within(editor()).getByText(t.scanned.pendingState)).toBeTruthy();
    expect(sent).toHaveLength(0);

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0002{Enter}');
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(storedPending()).toHaveLength(1);
    expect(storedPending()[0]?.material.lotId).toBe(7302);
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
    expect(storedPending()).toHaveLength(0);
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
    await user.click(screen.getByRole('button', { name: t.scanned.keypadSubmit }));

    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(storedPending()).toHaveLength(0);
    expect(screen.queryByText(t.scanned.pendingState)).toBeNull();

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
    expect(await screen.findByText(t.remaining.sending('예시 자재 A', '7 EA'))).toBeTruthy();

    await user.click(
      screen.getByRole('button', { name: t.scanned.undoMaterial('SAMPLE-LOT-0001') }),
    );
    expect(storedPending()).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it('다른 W/O에서 남은 「미전송」은 열 때 보내고 한 번 알린다', async () => {
    globalThis.localStorage.setItem(PENDING_KEY, JSON.stringify([pendingItem(WORK_ORDER_ID + 1)]));
    const sent = renderScreen([lot()], okRoute([consumption(7301)]), [recordedRoute([])]);

    expect(await screen.findByText(t.scan.outcomes.leftoversSent(1))).toBeTruthy();
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect((sent[0]?.body as { workOrderId: number }).workOrderId).toBe(WORK_ORDER_ID + 1);
    expect(storedPending()).toHaveLength(0);
  });

  it('다 투입한 LOT을 스캔하면 정보만 보이고, [추가 투입]을 눌러야 입력이 열리며 그때 막는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]), [
      recordedRoute([consumption(7301, { inputQty: 100 })]),
    ]);

    await screen.findByText(qtyPart('100 / 100 EA'));
    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');

    expect(await screen.findByText(t.scan.outcomes.allInput('예시 자재 A'))).toBeTruthy();
    expect(screen.queryByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'))).toBeNull();
    expect(storedPending()).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: t.scanned.extraInput }));
    const field = screen.getByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'));
    expect(screen.getByText(t.remaining.record('예시 자재 A'))).toBeTruthy();

    await user.type(field, '3');
    await user.click(screen.getByRole('button', { name: t.scanned.keypadSubmit }));
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
  });

  it('완료와 과투입을 칩으로 보이고 음수를 보이지 않으며, 잔량은 편집 영역에만 둔다', async () => {
    const user = userEvent.setup();
    renderScreen(
      [lot(), lot({ lotId: 7302, lotNo: 'SAMPLE-LOT-0002', itemId: 7202 })],
      okRoute([consumption(7301)]),
      [
        recordedRoute([
          consumption(7301, { inputQty: 30 }),
          consumption(7302, { materialConsumptionId: 6999, lotId: 7302, inputQty: 185 }),
          consumption(7303, { materialConsumptionId: 6998, lotId: 7303, inputQty: 0.5 }),
        ]),
      ],
    );

    const rowOf = (lotNo: string): HTMLElement =>
      within(scannedList()).getByText(lotNo).closest('li') as HTMLElement;

    expect(await screen.findByText(qtyPart('30 / 100 EA'))).toBeTruthy();
    expect(within(rowOf('SAMPLE-LOT-0001')).queryByText(t.scanned.completeMark)).toBeNull();
    expect(within(rowOf('SAMPLE-LOT-0002')).getByText(t.scanned.overMark('5 EA'))).toBeTruthy();
    expect(within(rowOf('SAMPLE-LOT-0003')).getByText(t.scanned.overMark('0.5 EA'))).toBeTruthy();
    expect(screen.queryByText(/(^|\s|\/)-\d/)).toBeNull();
    expect(within(scannedList()).queryByText(/잔량/)).toBeNull();

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');
    expect(await screen.findByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'))).toHaveProperty(
      'value',
      '70',
    );
  });

  it('불출량에 닿은 줄은 「투입 완료」다', async () => {
    renderScreen([lot()], okRoute([consumption(7301)]), [
      recordedRoute([consumption(7301, { inputQty: 100 })]),
    ]);

    const row = (
      await within(await screen.findByRole('list', { name: t.scanned.materialsLabel })).findByText(
        'SAMPLE-LOT-0001',
      )
    ).closest('li') as HTMLElement;
    expect(await within(row).findByText(t.scanned.completeMark)).toBeTruthy();
    expect(within(row).getByText(qtyPart('100 / 100 EA'))).toBeTruthy();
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

  it('투입이 남았으면 투입 전용 안내를 두지 않는다', async () => {
    renderScreen([lot()], okRoute([consumption(7301)]), [
      recordedRoute([consumption(7301, { inputQty: 12 })]),
    ]);

    const list = await screen.findByRole('list', { name: t.scanned.materialsLabel });
    await within(list).findByText('SAMPLE-LOT-0001');
    expect(screen.queryByText(t.inputOnly.title)).toBeNull();
  });

  it('실적 입력도 하는 단말은 투입을 마쳐도 투입 전용 안내를 두지 않는다', async () => {
    renderScreen([lot()], okRoute([consumption(7301)]), [
      {
        match: (request) => isGet(request, TERMINAL_PROCESSES_PATH),
        respond: () =>
          jsonResponse({
            items: [{ processId: PROCESS_ID, canInputMaterial: true, canInputResult: true }],
          }),
      },
      recordedRoute([consumption(7301, { inputQty: 100 })]),
    ]);

    const row = (
      await within(await screen.findByRole('list', { name: t.scanned.materialsLabel })).findByText(
        'SAMPLE-LOT-0001',
      )
    ).closest('li') as HTMLElement;
    await within(row).findByText(t.scanned.completeMark);
    expect(screen.queryByText(t.inputOnly.title)).toBeNull();
  });

  it('할 일이 남은 줄을 위에 두고, 방금 끝낸 줄은 다음 스캔까지 제자리에 둔다', async () => {
    const user = userEvent.setup();
    renderScreen(
      [
        lot(),
        lot({ lotId: 7302, lotNo: 'SAMPLE-LOT-0002', itemId: 7202 }),
        lot({ lotId: 7303, lotNo: 'SAMPLE-LOT-0003', itemId: 7203 }),
      ],
      okRoute([consumption(7302)]),
      [
        recordedRoute([
          consumption(7301, { inputQty: 100 }),
          consumption(7302, { materialConsumptionId: 6999, lotId: 7302, inputQty: 30 }),
        ]),
      ],
    );

    const order = (): string[] =>
      within(scannedList())
        .getAllByRole('listitem')
        .map((item) => within(item).getByText(/^SAMPLE-LOT-/).textContent ?? '');

    await waitFor(() => {
      expect(order()).toEqual(['SAMPLE-LOT-0002', 'SAMPLE-LOT-0003', 'SAMPLE-LOT-0001']);
    });
    expect(screen.getByText(t.scanned.summaryWaiting(2))).toBeTruthy();
    expect(screen.getByText(t.scanned.summaryDone(1))).toBeTruthy();

    await prepare(user, [['SAMPLE-LOT-0002', '150']]);
    await within(scannedList()).findByText(qtyPart('180 / 180 EA'));
    expect(order()).toEqual(['SAMPLE-LOT-0002', 'SAMPLE-LOT-0003', 'SAMPLE-LOT-0001']);
    expect(screen.getByText(t.scanned.summaryWaiting(1))).toBeTruthy();
    expect(screen.getByText(t.scanned.summaryDone(2))).toBeTruthy();
    expect(
      within(scannedList()).getByText('SAMPLE-LOT-0002').closest('li')?.querySelector('.is-done'),
    ).not.toBeNull();

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0003{Enter}');
    await waitFor(() => {
      expect(order()).toEqual(['SAMPLE-LOT-0003', 'SAMPLE-LOT-0001', 'SAMPLE-LOT-0002']);
    });
  });

  it('투입 중인 줄을 맨 위에 두고, 다음 스캔에서 끝난 줄을 아래로 내린다', async () => {
    const user = userEvent.setup();
    renderScreen(
      [lot(), lot({ lotId: 7302, lotNo: 'SAMPLE-LOT-0002', itemId: 7202 })],
      okRoute([consumption(7302, { materialConsumptionId: 6999, lotId: 7302, inputQty: 180 })]),
      [recordedRoute([consumption(7301, { inputQty: 30 })])],
    );

    const order = (): string[] =>
      within(scannedList())
        .getAllByRole('listitem')
        .map((item) => within(item).getByText(/^SAMPLE-LOT-/).textContent ?? '');
    const rowOf = (lotNo: string): HTMLElement =>
      within(scannedList()).getByText(lotNo).closest('li') as HTMLElement;

    await screen.findByText(qtyPart('30 / 100 EA'));
    await waitFor(() => {
      expect(order()).toEqual(['SAMPLE-LOT-0001', 'SAMPLE-LOT-0002', 'SAMPLE-LOT-0003']);
    });

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0002{Enter}');
    await waitFor(() => {
      expect(order()).toEqual(['SAMPLE-LOT-0002', 'SAMPLE-LOT-0001', 'SAMPLE-LOT-0003']);
    });
    expect(within(rowOf('SAMPLE-LOT-0002')).getByText(t.scanned.pendingMark)).toBeTruthy();
    expect(screen.getByText(t.scanned.summaryWaiting(3))).toBeTruthy();
    expect(screen.getByText(t.scanned.summaryDone(0))).toBeTruthy();

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');
    await waitFor(() => {
      expect(order()).toEqual(['SAMPLE-LOT-0001', 'SAMPLE-LOT-0003', 'SAMPLE-LOT-0002']);
    });
    expect(within(rowOf('SAMPLE-LOT-0002')).getByText(t.scanned.completeMark)).toBeTruthy();
    expect(within(rowOf('SAMPLE-LOT-0001')).getByRole('button', { pressed: true })).toBeTruthy();
    expect(screen.getByText(t.scanned.summaryWaiting(2))).toBeTruthy();
    expect(screen.getByText(t.scanned.summaryDone(1))).toBeTruthy();
  });

  it('목록 줄과 편집 영역을 제목 줄과 정보 영역으로 나눈다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], okRoute([consumption(7301)]), [
      recordedRoute([consumption(7301, { inputQty: 100 })]),
    ]);

    await screen.findByText(qtyPart('100 / 100 EA'));
    const row = within(scannedList()).getByText('SAMPLE-LOT-0001').closest('li') as HTMLElement;
    const head = row.querySelector('.pu-item-top') as HTMLElement;
    const info = row.querySelector('.pu-item-sub') as HTMLElement;
    expect(within(head).getByText(/^예시 자재 A/)).toBeTruthy();
    expect(within(head).getByText(t.scanned.completeMark)).toBeTruthy();
    expect(within(head).queryByText('SAMPLE-LOT-0001')).toBeNull();
    expect(within(info).getByText(t.pairs.lotLabel)).toBeTruthy();
    expect(within(info).getByText('SAMPLE-LOT-0001')).toBeTruthy();
    expect(within(info).getByText(t.pairs.progressLabel)).toBeTruthy();
    expect(within(info).getByText(qtyPart('100 / 100 EA'))).toBeTruthy();
    expect(within(info).getByRole('progressbar')).toBeTruthy();

    expect(within(row).queryByRole('button', { pressed: false })).toBeNull();
    expect(within(row).queryByRole('button', { pressed: true })).toBeNull();
    await user.click(
      within(row).getByRole('button', { name: t.cancelInput.openLabel('SAMPLE-LOT-0001') }),
    );
    expect(await screen.findByRole('dialog', { name: t.cancelInput.title })).toBeTruthy();
  });

  it('서버가 실적에 맞춰 뺀 투입만 있는 LOT 는 [투입 취소]가 없다', async () => {
    renderScreen([lot()], okRoute([consumption(7301)]), [
      recordedRoute([
        consumption(7301, { inputQty: 60, consumptionTypeCode: 'IN_PROCESS_AUTO' }),
        consumption(7301, {
          materialConsumptionId: 6990,
          inputQty: 40,
          consumptionTypeCode: 'BACKFLUSH',
        }),
      ]),
    ]);

    await screen.findByText(qtyPart('100 / 100 EA'));
    const row = within(scannedList()).getByText('SAMPLE-LOT-0001').closest('li') as HTMLElement;
    expect(
      within(row).queryByRole('button', { name: t.cancelInput.openLabel('SAMPLE-LOT-0001') }),
    ).toBeNull();
  });

  it('서버가 뺀 투입이 더 최근이어도 사람이 넣은 투입을 취소 대상으로 잡는다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], okRoute([consumption(7301)]), [
      recordedRoute([
        consumption(7301, { inputQty: 30, occurredAt: '2026-08-28T09:00:00+09:00' }),
        consumption(7301, {
          materialConsumptionId: 6990,
          inputQty: 70,
          consumptionTypeCode: 'IN_PROCESS_AUTO',
          occurredAt: '2026-08-28T09:30:00+09:00',
        }),
      ]),
    ]);

    await screen.findByText(qtyPart('100 / 100 EA'));
    const row = within(scannedList()).getByText('SAMPLE-LOT-0001').closest('li') as HTMLElement;
    await user.click(
      within(row).getByRole('button', { name: t.cancelInput.openLabel('SAMPLE-LOT-0001') }),
    );

    const dialog = await screen.findByRole('dialog', { name: t.cancelInput.title });
    expect(within(dialog).getByText(/ 30 EA$/)).toBeTruthy();
    expect(within(dialog).queryByText(/ 70 EA$/)).toBeNull();
  });

  it('기록이 받아들여지면 투입 기록을 다시 읽는다', async () => {
    const user = userEvent.setup();
    let reads = 0;
    renderScreen([lot()], okRoute([consumption(7301)]), [
      recordedRoute([], () => {
        reads += 1;
      }),
    ]);

    await waitFor(() => {
      expect(reads).toBe(1);
    });
    await prepare(user, [['SAMPLE-LOT-0001', '12']]);

    await waitFor(() => {
      expect(reads).toBeGreaterThanOrEqual(2);
    });
  });
});

describe('MaterialInputScanScreen — 담은 자재의 품목·수량', () => {
  it('LOT 번호와 함께 품목·수량·단위를 보인다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], okRoute([consumption(7301)]));

    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '12');

    const row = within(scannedList()).getByText('SAMPLE-LOT-0001').closest('li') as HTMLElement;
    expect(within(row).getByText('예시 자재 A (SAMPLE-MAT-A)')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: t.scanned.keypadSubmit }));
    expect(await within(row).findByText(qtyPart('12 / 100 EA'))).toBeTruthy();
  });

  it('단위를 풀지 못하면 수량 뒤에 번호를 붙이지 않는다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], okRoute([consumption(7301)]), [
      {
        match: (request) => isGet(request, '/mdm/uoms'),
        respond: () => new Response(null, { status: 500 }),
      },
    ]);

    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '12');

    const row = within(scannedList()).getByText('SAMPLE-LOT-0001').closest('li') as HTMLElement;
    await user.click(screen.getByRole('button', { name: t.scanned.keypadSubmit }));
    expect(await within(row).findByText(qtyPart('12 / 100'))).toBeTruthy();
    expect(screen.queryByText(/7401/)).toBeNull();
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
    await user.click(screen.getByRole('button', { name: t.scanned.keypadSubmit }));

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
    await user.click(screen.getByRole('button', { name: t.scanned.keypadSubmit }));

    await screen.findByText(unsent(1));
    globalThis.dispatchEvent(new Event('online'));

    await waitFor(() => {
      expect(sent.length).toBeGreaterThanOrEqual(2);
    });

    const keys = sent.map((one) => one.headers.get('Idempotency-Key'));
    expect(new Set(keys).size).toBe(1);
  });

  it('단말 권한으로 서버가 거부하면(401) 서버 문구를 그대로 보인다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], {
      match: (request) => isPost(request, CONSUMPTIONS_PATH),
      respond: () =>
        jsonResponse(
          {
            errors: [
              {
                scope: 'screen',
                code: 'PERMISSION_DENIED',
                message:
                  '이 단말에는 이 W/O 공정의 자재 투입 권한이 없습니다. 관리웹 시스템 관리 › 단말기-공정 매핑에서 해당 공정의 「자재 투입」을 켜세요.',
              },
            ],
          },
          { status: 401 },
        ),
    });

    await prepare(user, [['SAMPLE-LOT-0001', '12']]);

    expect(
      await screen.findByText(
        '이 단말에는 이 W/O 공정의 자재 투입 권한이 없습니다. 관리웹 시스템 관리 › 단말기-공정 매핑에서 해당 공정의 「자재 투입」을 켜세요.',
        { exact: false },
      ),
    ).toBeTruthy();
  });

  it('401 이 아닌 거부(404)의 서버 몸체는 보이지 않고 일반 문구를 쓴다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], {
      match: (request) => isPost(request, CONSUMPTIONS_PATH),
      respond: () => jsonResponse({ message: 'Not Found' }, { status: 404 }),
    });

    await prepare(user, [['SAMPLE-LOT-0001', '12']]);

    expect(await screen.findByText(messages.httpError.description, { exact: false })).toBeTruthy();
    expect(screen.queryByText(/Not Found/)).toBeNull();
  });

  it('서버가 거부하면 그 건만 목록에서 내린다', async () => {
    const user = userEvent.setup();

    let call = 0;
    renderScreen([lot(), lot({ lotId: 7302, lotNo: 'SAMPLE-LOT-0002' })], {
      match: (request) => isPost(request, CONSUMPTIONS_PATH),
      respond: () => {
        call += 1;

        return call === 1
          ? jsonResponse(consumption(7301), { status: 201 })
          : new Response(null, { status: 409 });
      },
    });

    await prepare(user, [
      ['SAMPLE-LOT-0001', '12'],
      ['SAMPLE-LOT-0002', '5'],
    ]);

    const rowOf = (lotNo: string): HTMLElement =>
      within(scannedList()).getByText(lotNo).closest('li') as HTMLElement;
    await waitFor(() => {
      expect(within(rowOf('SAMPLE-LOT-0002')).queryByText(t.scanned.pendingMark)).toBeNull();
    });

    expect(within(scannedList()).getByText('SAMPLE-LOT-0001')).toBeTruthy();
    expect(within(scannedList()).getByText(RECORDED)).toBeTruthy();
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

    const record = screen.getByRole('button', { name: t.scanned.keypadSubmit });
    expect(record).toHaveProperty('disabled', true);

    await user.click(record);
    expect(sent).toHaveLength(0);
    expect(within(scannedList()).queryByText(RECORDED)).toBeNull();
  });

  it('권한이 닫혀도 수량은 칠 수 있다', async () => {
    const user = userEvent.setup();
    const stub = createStubFetch([...deniedBackdrop([lot()]), okRoute([consumption(7301)])]);

    renderWithProviders(
      <PopIdentityProvider value={GATED}>
        <>
          <PuToastHost />
          <MaterialInputScanScreen />
        </>
      </PopIdentityProvider>,
      { fetch: stub, route: ROUTE },
    );

    await screen.findByText(DENIED_TEXT);
    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '');

    await user.click(screen.getByRole('button', { name: '7' }));
    expect(screen.getByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'))).toHaveProperty(
      'value',
      '7',
    );
  });
});

describe('MaterialInputScanScreen — 큐가 살아남는가', () => {
  it('담은 건이 브라우저 저장소에 남는다', async () => {
    const user = userEvent.setup();
    globalThis.localStorage.clear();

    const stub = createStubFetch([...backdrop([lot()])]);
    const fetch: StubFetch = async (request) => {
      if (isPost(request, CONSUMPTIONS_PATH)) throw new TypeError('Failed to fetch');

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
    await user.click(screen.getByRole('button', { name: t.scanned.keypadSubmit }));

    await waitFor(() => {
      const stored: unknown = JSON.parse(
        globalThis.localStorage.getItem('omf-mes.material-input-scan.outbox') ?? '[]',
      );
      expect(Array.isArray(stored) && stored.length).toBe(1);
    });

    globalThis.localStorage.clear();
  });

  it('통신 실패 뒤 스스로 다시 시도한다', async () => {
    const user = userEvent.setup();
    globalThis.localStorage.clear();

    let attempt = 0;
    const stub = createStubFetch([...backdrop([lot()])]);
    const fetch: StubFetch = async (request) => {
      if (isPost(request, CONSUMPTIONS_PATH)) {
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
    await user.click(screen.getByRole('button', { name: t.scanned.keypadSubmit }));

    await waitFor(() => {
      expect(attempt).toBe(1);
    });

    await waitFor(
      () => {
        expect(attempt).toBe(2);
      },
      { timeout: 12_000 },
    );

    globalThis.localStorage.clear();
  }, 15_000);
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
  const rowOf = (lotNo: string): HTMLElement => {
    const row = within(scannedList())
      .getAllByRole('listitem')
      .find((item) => within(item).queryByText(lotNo) !== null);
    if (row === undefined) throw new Error(`${lotNo} 줄이 없다`);

    return row;
  };
  const rejectRoute = (status: number, body: unknown): StubRoute => ({
    match: (request) => isPost(request, CONSUMPTIONS_PATH),
    respond: () => jsonResponse(body, { status }),
  });

  it('US2-1·SC-004 반제품을 스캔하면 불출 줄 없이도 남은 전량을 채우고, 칩·근거를 보이며, 다음 스캔에서 그 양으로 보낸다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen(
      [wipLot(), lot()],
      okRoute([consumption(7351, { inputQty: 40 }), consumption(7301)]),
      [noRecords],
    );

    await user.type(screen.getByLabelText(t.scan.label), `${WIP_LOT_NO}{Enter}`);
    const field = await screen.findByLabelText(t.scanned.qtyLabel(WIP_LOT_NO));
    expect(field).toHaveProperty('value', '40');
    expect(await screen.findByText('SAMPLE-ITEM-7251 40 EA')).toBeTruthy();
    expect(screen.queryByText(/투입량에 채웠습니다/)).toBeNull();
    expect(screen.getByRole('button', { name: t.scanned.undoMaterial(WIP_LOT_NO) })).toBeTruthy();
    expect(sent).toHaveLength(0);

    const row = rowOf(WIP_LOT_NO);
    expect(within(row).getByText(t.wip.chip(10, '가공'))).toBeTruthy();
    expect(within(row).getByText('실적 100 · 투입 60 · 남은 수량 40 EA')).toBeTruthy();
    expect(within(row).getByText(t.scanned.pendingMark)).toBeTruthy();

    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');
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
    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]?.body).toMatchObject({ lotId: 7351, inputQty: 30 });
    await waitFor(() => {
      expect(
        within(rowOf(WIP_LOT_NO)).getByText('실적 100 · 투입 90 · 남은 수량 10 EA'),
      ).toBeTruthy();
    });
    expect(within(rowOf(WIP_LOT_NO)).queryByText(UNLINKED_LABEL)).toBeNull();

    await user.type(screen.getByLabelText(t.scan.label), `${WIP_LOT_NO}{Enter}`);
    await waitFor(() => {
      expect(screen.getByLabelText(t.scanned.qtyLabel(WIP_LOT_NO))).toHaveProperty('value', '10');
    });
  });

  it('US2-5 남은 수량을 넘겨 서버가 409 WIP_QTY_EXCEEDED 로 거절하면 남은·실적·이미 투입을 말한다', async () => {
    const user = userEvent.setup();
    renderScreen(
      [wipLot()],
      rejectRoute(409, {
        errors: [
          {
            scope: 'field',
            field: 'inputQty',
            code: 'WIP_QTY_EXCEEDED',
            message: '남은 수량을 넘습니다 (남은 30)',
          },
        ],
        meta: { remainingQty: 30, producedQty: 100 },
      }),
      [noRecords],
    );

    await prepare(user, [[WIP_LOT_NO, '40']]);

    expect(await screen.findByText(t.confirm.failed)).toBeTruthy();
    expect(
      screen.getByText(
        '남은 수량(30 EA)보다 많이 넣었습니다. 실적 100 중 70 은 이미 투입했습니다.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/40 EA 투입$/)).toBeNull();
  });

  it('남은 투입 가능 수량보다 많이 넣으면 칸 아래 알리고 단추를 잠가 보내지도 넘어가지도 않는다(omf-all-around#376 10번)', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([wipLot()], okRoute([consumption(7351)]), [noRecords]);

    await prepare(user, [[WIP_LOT_NO, '50']]);

    expect(await screen.findByText(t.scanned.qtyProblems.overWipLeft('40 EA'))).toBeTruthy();
    expect(screen.getByRole('button', { name: t.scanned.keypadSubmit })).toBeDisabled();
    expect(sent).toHaveLength(0);
  });

  it('미전송 반제품을 남은 수량보다 많게 고친 채 다른 LOT 을 스캔하면 그 스캔을 받지 않고 보내지도 않는다(PR #1857 리뷰)', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([wipLot(), lot()], okRoute([consumption(7351), consumption(7301)]), [
      noRecords,
    ]);

    await prepareWithoutRecord(user, WIP_LOT_NO, '50');
    await user.type(screen.getByLabelText(t.scan.label), 'SAMPLE-LOT-0001{Enter}');

    expect(await screen.findAllByText(t.scan.outcomes.overWipLeft('40 EA'))).not.toHaveLength(0);
    expect(screen.queryByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'))).toBeNull();
    expect(screen.getByLabelText(t.scanned.qtyLabel(WIP_LOT_NO))).toHaveProperty('value', '50');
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

  it('소수 자릿수가 있는 단위면 「.」이 켜지고 그 자릿수까지만 받는다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], okRoute([consumption(7301)]), [uomRoute(3, 'KG')]);

    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '');
    await screen.findAllByText('KG');

    for (const key of ['3', '2', '.', '4', '0', '2', '9']) {
      await user.click(screen.getByRole('button', { name: key }));
    }
    expect(screen.getByLabelText(t.scanned.qtyLabel('SAMPLE-LOT-0001'))).toHaveProperty(
      'value',
      '32.402',
    );
  });

  it('소수점만 누른 중간 값은 오류로 보이지 않고 등록만 막힌다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], okRoute([consumption(7301)]), [uomRoute(3, 'KG')]);

    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '');
    await screen.findAllByText('KG');
    for (const key of ['3', '2', '.']) {
      await user.click(screen.getByRole('button', { name: key }));
    }

    expect(screen.queryByText(t.scanned.qtyProblems.format)).toBeNull();
    expect(screen.getByRole('button', { name: t.scanned.keypadSubmit })).toBeDisabled();
  });

  it('키보드로 단위 소수 자릿수를 넘게 치면 알리고 등록을 막는다', async () => {
    const user = userEvent.setup();
    const sent = renderScreen([lot()], okRoute([consumption(7301)]));

    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '1.5');
    await screen.findAllByText('EA');

    expect(screen.getByText(t.scanned.qtyProblems.tooManyDecimals(0))).toBeTruthy();
    const record = screen.getByRole('button', { name: t.scanned.keypadSubmit });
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
    await user.click(screen.getByRole('button', { name: t.scanned.keypadSubmit }));
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
  });

  it('소수 자릿수가 0인 단위면 「.」이 꺼진다', async () => {
    const user = userEvent.setup();
    renderScreen([lot()], okRoute([consumption(7301)]));

    await prepareWithoutRecord(user, 'SAMPLE-LOT-0001', '');
    await screen.findAllByText('EA');

    expect(screen.getByRole('button', { name: '.' })).toBeDisabled();
  });
});

describe('[작업 시작 취소] — 투입 탭에는 없다', () => {
  const firstRunning = { ...openSession(), sessionNo: 1, statusCode: 'RUNNING' };
  const cancelStartName = messages.workStart.actions.cancelStart;

  it('이 단말이 연 첫 작업이어도 투입 화면에는 두지 않는다', async () => {
    renderScreen([lot()], okRoute([consumption(7301)]), [sessionsRoute([firstRunning])]);

    await screen.findByRole('button', { name: t.scanned.keypadSubmit });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('button', { name: cancelStartName })).not.toBeInTheDocument();
  });
});
