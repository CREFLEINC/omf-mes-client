import { messages } from '@omf-mes/i18n';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PopIdentityProvider } from '../../../patterns/pop-identity';
import { PuToastHost, type PuKey } from '../../../patterns/pop-uniform';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../../test/api-harness';
import { ProductionFlowScreen } from '../screen';

const t = messages.productionResult.purge;
const WORK_ORDER_ID = 582;
const ROUTE = `/pop/production-result?workOrderId=${String(WORK_ORDER_ID)}&tab=purge`;

const lot = (over: Record<string, unknown> = {}) => ({
  lotId: 1,
  lotNo: 'RM-0001',
  itemId: 1,
  itemCode: 'PC-BK',
  itemName: 'PC 수지 검정',
  uomId: 7,
  uomCode: 'kg',
  issuedQty: 25,
  fieldReturnQty: 0,
  warehouseReturnQty: 0,
  returnedQty: 0,
  scrappedQty: 0,
  filledQty: 0,
  transferredInQty: 0,
  transferredOutQty: 0,
  purgedQty: 0,
  remainingQty: 18.4,
  inputState: 'SCANNED',
  inputRequired: true,
  ...over,
});

const purgeRow = (over: Record<string, unknown> = {}) => ({
  purgeId: 11,
  occurredAt: '2026-12-11T09:05:00+07:00',
  workOrderId: WORK_ORDER_ID,
  lotId: 1,
  lotNo: 'RM-0001',
  itemId: 1,
  itemCode: 'PC-BK',
  itemName: 'PC 수지 검정',
  purgeQty: 2.4,
  uomId: 7,
  uomCode: 'kg',
  workerNo: '100029',
  workerName: '작업자',
  equipmentId: null,
  reasonCode: 'STARTUP',
  reasonName: '가동 시작',
  cancelledAt: null,
  ...over,
});

const pathOf = (request: Request): string => new URL(request.url).pathname;

interface Sent {
  path: string;
  body: unknown;
  headers: Headers;
}

const routes = (
  sent: Sent[],
  options: { lots?: unknown[]; purges?: unknown[]; create?: () => Response } = {},
): StubRoute[] => [
  {
    match: (request) =>
      pathOf(request) === `/production/work-orders/${String(WORK_ORDER_ID)}/issued-lots`,
    respond: () => jsonResponse({ items: options.lots ?? [lot()] }),
  },
  {
    match: (request) =>
      pathOf(request) === '/mdm/code-values' &&
      new URL(request.url).searchParams.get('codeGroupCode') === 'PURGE_REASON',
    respond: () =>
      jsonResponse({
        items: [
          { code: 'STARTUP', codeName: '가동 시작' },
          { code: 'COLOR_CHANGE', codeName: '색상 교체' },
        ],
        page: { page: 1, size: 50, total: 2 },
      }),
  },
  {
    match: (request) => request.method === 'GET' && pathOf(request) === '/production/purges',
    respond: () =>
      jsonResponse({ items: options.purges ?? [], page: { page: 1, size: 200, total: 0 } }),
  },
  {
    match: (request) =>
      request.method === 'POST' && pathOf(request).startsWith('/production/purges'),
    respond: async (request) => {
      const text = await request.clone().text();
      sent.push({
        path: pathOf(request),
        body: text === '' ? null : (JSON.parse(text) as unknown),
        headers: new Headers(request.headers),
      });
      return options.create?.() ?? jsonResponse(purgeRow({ purgeId: 99 }), { status: 201 });
    },
  },
];

const renderPurge = (sent: Sent[], options: Parameters<typeof routes>[1] = {}) =>
  renderWithProviders(
    <PopIdentityProvider
      value={{
        terminalId: 10,
        processes: [{ processId: 20 }],
        equipment: null,
        workerNo: '100029',
      }}
    >
      <ProductionFlowScreen />
      <PuToastHost />
    </PopIdentityProvider>,
    { route: ROUTE, fetch: createStubFetch(routes(sent, options)) },
  );

const press = (keys: readonly PuKey[]): void => {
  const pad = screen.getByRole('group', { name: messages.popUniform.keypad.region });
  for (const key of keys) {
    const name = key === 'back' ? messages.popUniform.keypad.backspace : key;
    fireEvent.click(within(pad).getByRole('button', { name }));
  }
};

const submit = () => screen.getByRole('button', { name: t.submit });

describe('PurgeScreen — 생산 작업 퍼지 탭(2026-12-11)', () => {
  it('LOT · 사유 · 양을 채우면 열리고, 멱등키 · 사번과 함께 퍼지를 보낸다', async () => {
    const sent: Sent[] = [];
    renderPurge(sent);

    fireEvent.click(await screen.findByRole('button', { name: /RM-0001/ }));
    fireEvent.click(await screen.findByRole('button', { name: '색상 교체' }));
    expect(submit()).toBeDisabled();
    press(['1', '.', '8']);
    expect(submit()).toBeEnabled();
    fireEvent.click(submit());

    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]?.path).toBe('/production/purges');
    expect(sent[0]?.headers.get('X-Worker-No')).toBe('100029');
    expect(sent[0]?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(sent[0]?.body).toMatchObject({
      workOrderId: WORK_ORDER_ID,
      lotId: 1,
      purgeQty: 1.8,
      uomId: 7,
      reasonCode: 'COLOR_CHANGE',
    });
    expect(await screen.findByText(t.saved)).toBeInTheDocument();
  });

  it('기록은 최근 것이 위, 취소한 것은 「취소됨」, [취소]는 확인 뒤 취소를 보낸다', async () => {
    const sent: Sent[] = [];
    renderPurge(sent, {
      purges: [
        purgeRow({ purgeId: 11, occurredAt: '2026-12-11T09:05:00+07:00' }),
        purgeRow({
          purgeId: 12,
          occurredAt: '2026-12-11T10:10:00+07:00',
          cancelledAt: '2026-12-11T10:11:00+07:00',
        }),
      ],
    });

    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(within(rows[0] as HTMLElement).getByText(t.cancelled)).toBeInTheDocument();
    expect(screen.getByText(t.total('2.4', 'kg'))).toBeInTheDocument();

    fireEvent.click(within(rows[1] as HTMLElement).getByRole('button', { name: t.cancel }));
    const dialog = await screen.findByRole('dialog', { name: t.cancelTitle });
    fireEvent.click(within(dialog).getByRole('button', { name: t.cancelConfirm }));

    await waitFor(() => {
      expect(sent.map((one) => one.path)).toEqual(['/production/purges/11:cancel']);
    });
  });
});

const START = Date.parse('2026-12-31T01:00:00Z');

const hoursLater = (hours: number): void => {
  vi.setSystemTime(START + hours * 3_600_000);
};

const LOST_BROKEN_REFUSED = [
  (): never => {
    throw new TypeError('Failed to fetch');
  },
  () => jsonResponse({ message: 'x' }, { status: 503 }),
  () => jsonResponse({ message: 'x' }, { status: 400 }),
];

const written = ({ headers, body }: Sent) => ({ key: headers.get('Idempotency-Key'), body });
const occurredAtOf = ({ body }: Sent) => (body as { occurredAt: string }).occurredAt;

const expectFresh = (next: Sent, before: Sent): void => {
  expect(written(next).key).not.toBe(written(before).key);
  expect(occurredAtOf(next)).not.toBe(occurredAtOf(before));
};

describe('퍼지 등록 다시 보내기', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    hoursLater(0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const fill = async () => {
    fireEvent.click(await screen.findByRole('button', { name: /RM-0001/ }));
    fireEvent.click(await screen.findByRole('button', { name: '색상 교체' }));
    press(['2']);
  };

  const send = async (sent: Sent[], count: number) => {
    hoursLater(count);
    await waitFor(() => {
      expect(submit()).toBeEnabled();
    });
    fireEvent.click(submit());
    await waitFor(() => {
      expect(sent).toHaveLength(count);
    });
  };

  it('결과를 모르면 처음 보낸 그대로, 거절되거나 성공한 뒤에는 새 키와 새 시각으로 보낸다', async () => {
    const sent: Sent[] = [];
    const replies = [...LOST_BROKEN_REFUSED];
    renderPurge(sent, {
      create: () => replies.shift()?.() ?? jsonResponse(purgeRow(), { status: 201 }),
    });
    await fill();

    for (let count = 1; count <= 4; count += 1) await send(sent, count);
    await screen.findByText(t.saved);
    press(['2']);
    await send(sent, 5);

    const [first, second, third, afterRefusal, afterSuccess] = sent as [
      Sent,
      Sent,
      Sent,
      Sent,
      Sent,
    ];
    expect(written(second)).toEqual(written(first));
    expect(written(third)).toEqual(written(first));
    expectFresh(afterRefusal, third);
    expectFresh(afterSuccess, afterRefusal);
  });

  it('결과를 모르는 채 양을 바꾸면 새 키로 보낸다', async () => {
    const sent: Sent[] = [];
    const replies = LOST_BROKEN_REFUSED.slice(0, 1);
    renderPurge(sent, {
      create: () => replies.shift()?.() ?? jsonResponse(purgeRow(), { status: 201 }),
    });
    await fill();
    await send(sent, 1);
    press(['back', '3']);
    await send(sent, 2);

    expectFresh(sent[1]!, sent[0]!);
    expect(sent[1]?.body).toMatchObject({ purgeQty: 3 });
  });

  it('결과를 모르던 퍼지를 기록에서 취소하고 같은 퍼지를 다시 넣으면 새 키로 보낸다', async () => {
    const sent: Sent[] = [];
    const replies = LOST_BROKEN_REFUSED.slice(0, 1);
    renderPurge(sent, {
      purges: [purgeRow({ purgeQty: 2, reasonCode: 'COLOR_CHANGE' })],
      create: () => replies.shift()?.() ?? jsonResponse(purgeRow(), { status: 201 }),
    });
    await fill();
    await send(sent, 1);

    fireEvent.click(
      within(await screen.findByRole('table')).getByRole('button', { name: t.cancel }),
    );
    const dialog = await screen.findByRole('dialog', { name: t.cancelTitle });
    fireEvent.click(within(dialog).getByRole('button', { name: t.cancelConfirm }));
    await screen.findByText(t.cancelDone);
    await send(sent, 3);

    expect(sent[1]?.path).toBe('/production/purges/11:cancel');
    expect(sent[2]?.path).toBe('/production/purges');
    expectFresh(sent[2]!, sent[0]!);
  });
});
