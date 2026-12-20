import { messages } from '@omf-mes/i18n';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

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

const qtyUnit = () => screen.getByLabelText(new RegExp(t.qty)).nextElementSibling;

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

  it('LOT 을 고르기 전에도 단위가 모두 같으면 수량 칸 옆에 단위를 보인다', async () => {
    renderPurge([], { lots: [lot(), lot({ lotId: 2, lotNo: 'RM-0002' })] });

    await screen.findByRole('button', { name: /RM-0002/ });
    expect(qtyUnit()).toHaveTextContent('kg');
  });

  it('LOT 단위가 섞여 있으면 고른 LOT 의 단위만 보인다', async () => {
    renderPurge([], {
      lots: [lot(), lot({ lotId: 2, lotNo: 'RM-0002', uomId: 8, uomCode: 'EA' })],
    });

    const eaLot = await screen.findByRole('button', { name: /RM-0002/ });
    expect(qtyUnit()).toBeEmptyDOMElement();
    fireEvent.click(eaLot);
    expect(qtyUnit()).toHaveTextContent('EA');
  });

  it('남은 양보다 많이 치면 칸 아래 말하고 잠근다', async () => {
    renderPurge([]);

    fireEvent.click(await screen.findByRole('button', { name: /RM-0001/ }));
    fireEvent.click(await screen.findByRole('button', { name: '가동 시작' }));
    press(['2', '0']);

    expect(screen.getByText(t.over('18.4', 'kg'))).toBeInTheDocument();
    expect(submit()).toBeDisabled();
  });

  it('남은 양이 0 인 LOT 은 고를 수 없다', async () => {
    renderPurge([], { lots: [lot({ lotId: 3, lotNo: 'RM-0003', remainingQty: 0 })] });

    expect(await screen.findByRole('button', { name: /RM-0003/ })).toBeDisabled();
  });

  it('서버가 남은 양 초과(409)로 돌려보내면 지금 퍼지할 수 있는 양을 말한다', async () => {
    renderPurge([], {
      create: () =>
        jsonResponse(
          {
            errors: [{ scope: 'screen', code: 'QTY_EXCEEDED', message: '초과' }],
            meta: { availableQty: 1.2 },
          },
          { status: 409 },
        ),
    });

    fireEvent.click(await screen.findByRole('button', { name: /RM-0001/ }));
    fireEvent.click(await screen.findByRole('button', { name: '가동 시작' }));
    press(['3']);
    fireEvent.click(submit());

    expect(await screen.findByText(t.errors.exceeded('1.2 kg'))).toBeInTheDocument();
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
