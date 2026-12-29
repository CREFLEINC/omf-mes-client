import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PopIdentityProvider } from '../../patterns/pop-identity';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { STORAGE_KEY } from './outbox';
import { REJECTED_STORAGE_KEY } from './rejected-results';
import { ProductionFlowScreen } from './screen';

const t = messages.productionResult.flow;
const WORK_ORDER_ID = 702;
const NEW_LOT_ID = 51;

const page = (items: unknown[]) =>
  jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
const get = (path: string, respond: StubRoute['respond']): StubRoute => ({
  match: (request) => request.method === 'GET' && new URL(request.url).pathname === path,
  respond,
});

interface Server {
  lotSize: number;
  results: { goodQty: number }[];
  resized: unknown[];
  issued: unknown[];
  isRejecting: boolean;
  answerAfter?: Promise<void>;
  attempts: { key: string | null; body: Record<string, unknown> }[];
}

const LOT_NO = `LOT-SYN-${String(NEW_LOT_ID)}`;

const routes = (server: Server): StubRoute[] => {
  const goodQty = () => server.results.reduce((sum, result) => sum + result.goodQty, 0);
  const lots = () =>
    server.results.length === 0
      ? []
      : [
          {
            lotId: NEW_LOT_ID,
            lotNo: LOT_NO,
            itemId: 101,
            lotTypeCode: 'PRODUCTION',
            plantId: 1,
            initialQty: server.lotSize,
            uomId: 1,
            sourceTypeCode: 'WORK_ORDER',
            sourceId: WORK_ORDER_ID,
            statusCode: 'NORMAL',
            lifecycleStatusCode: 'ACTIVE',
            progress: { goodQty: goodQty(), varianceQty: server.lotSize - goodQty() },
          },
        ];

  return [
    get('/mdm/terminals/10/processes', () =>
      jsonResponse({
        items: [
          { processId: 20, canInputResult: true, canPrintLabel: true, canCompleteWork: true },
        ],
      }),
    ),
    get(`/production/work-orders/${String(WORK_ORDER_ID)}`, () =>
      jsonResponse({
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'WO-SYN-702',
        itemId: 101,
        itemCode: 'ITEM-SYN-01',
        orderQty: 2688,
        lotSize: server.lotSize,
        uomId: 1,
        statusCode: 'IN_PROGRESS',
        progress: { goodQty: goodQty(), varianceQty: 2688 - goodQty() },
      }),
    ),
    get('/trace/lots', async (request) => {
      const query = new URL(request.url).searchParams;
      if (query.get('completed') === 'true') return page([]);
      if (query.get('currentOnly') === 'true' && server.results.length > 0) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      return page(lots());
    }),
    get(`/trace/lots/${String(NEW_LOT_ID)}`, async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      return jsonResponse({ lot: lots()[0], externalReferences: [] });
    }),
    get('/production/work-sessions', () =>
      page([
        {
          workSessionId: 88,
          workOrderId: WORK_ORDER_ID,
          sessionNo: 1,
          terminalId: 10,
          startedAt: '2026-12-29T20:00:00+07:00',
          statusCode: 'RUNNING',
        },
      ]),
    ),
    get('/production/production-results', () => page(server.results)),
    get('/quality/inspection-requests', () => page([])),
    get('/app/document-issues', () => page([])),
    get('/mdm/items/101', () =>
      jsonResponse({
        item: {
          itemId: 101,
          itemCode: 'ITEM-SYN-01',
          itemName: '합성 품목',
          baseUomId: 1,
          serialControlTypeCode: 'NONE',
        },
      }),
    ),
    get('/mdm/uoms', () => page([{ uomId: 1, uomCode: 'EA', uomName: '개' }])),
    get('/app/printers', () =>
      jsonResponse({
        items: [{ printerName: 'p', displayName: 'p', status: 'READY', isDefault: true }],
      }),
    ),
    {
      match: (request) =>
        request.method === 'POST' &&
        new URL(request.url).pathname === '/production/production-results',
      respond: async (request) => {
        const body = (await request.clone().json()) as {
          workOrderId: number;
          goodQty: number;
          newLot?: boolean;
        };
        server.attempts.push({ key: request.headers.get('Idempotency-Key'), body });
        await server.answerAfter;
        if (server.isRejecting) {
          return jsonResponse(
            { errors: [{ scope: 'global', code: 'INVALID', message: '자재가 모자랍니다' }] },
            { status: 400 },
          );
        }
        const result = {
          productionResultId: 1,
          resultSequence: 1,
          defectQty: 0,
          defects: [],
          ...body,
          lotAllocations: [{ lotId: NEW_LOT_ID, allocatedQty: body.goodQty }],
        };
        if (body.workOrderId === WORK_ORDER_ID) server.results.push(result);
        return jsonResponse(result, { status: 201 });
      },
    },
    {
      match: (request) =>
        request.method === 'POST' && new URL(request.url).pathname === '/app/document-issues',
      respond: async (request) => {
        server.issued.push(await request.clone().json());
        return jsonResponse({ items: [] }, { status: 201 });
      },
    },
    {
      match: (request) => new URL(request.url).pathname.endsWith('/lots:resize'),
      respond: async (request) => {
        const body = (await request.clone().json()) as { lotSize: number };
        server.resized.push(body);
        server.lotSize = body.lotSize;
        return jsonResponse({ lotSize: body.lotSize, items: [] });
      },
    },
  ];
};

const emptyServer = (): Server => ({
  lotSize: 672,
  results: [],
  resized: [],
  issued: [],
  isRejecting: false,
  attempts: [],
});

const renderScreen = (server: Server = emptyServer()) => {
  const { unmount } = renderWithProviders(
    <PopIdentityProvider
      value={{ terminalId: 10, processes: [{ processId: 20 }], equipment: null, workerNo: '1001' }}
    >
      <ProductionFlowScreen />
    </PopIdentityProvider>,
    {
      route: `/pop/production-result?workOrderId=${String(WORK_ORDER_ID)}`,
      fetch: createStubFetch(routes(server)),
    },
  );

  return { server, unmount };
};

const saveButton = async () =>
  within(
    await screen.findByRole('region', { name: messages.screenPatterns.actionBar.region }),
  ).findByRole('button', { name: t.output.saveAndIssue });

const goodInput = () => screen.getByLabelText(t.quantity.actual, { selector: 'input' });

describe('LOT을 실적 저장 때 만드는 작업지시', () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
    globalThis.sessionStorage.clear();
    Object.defineProperty(window, 'pop', {
      configurable: true,
      value: { rendition: { save: vi.fn().mockResolvedValue('/tmp/lot.prn') } },
    });
  });
  afterEach(() => {
    Reflect.deleteProperty(window, 'pop');
    globalThis.localStorage.clear();
    globalThis.sessionStorage.clear();
  });

  it('새 LOT으로 저장하고 응답으로 받은 LOT의 라벨을 발행한다', async () => {
    const user = userEvent.setup();
    const { server } = renderScreen();

    const save = await saveButton();
    await waitFor(() => expect(save).toBeEnabled());
    expect(goodInput()).toHaveValue('672');
    await user.click(save);

    await waitFor(() => expect(server.issued).toHaveLength(1));
    expect(server.results).toHaveLength(1);
    expect(server.results[0]).toMatchObject({ goodQty: 672, newLot: true });
    expect(server.issued[0]).toMatchObject({ targets: [{ lotId: NEW_LOT_ID }] });
    expect(screen.getByText(t.work.enteredGood('672', 'EA'))).toBeVisible();
  });

  it('거절된 실적은 나갔다 와도 수량이 남고, 새 키와 처음 시각으로 다시 저장한다', async () => {
    const user = userEvent.setup();
    const { server, unmount } = renderScreen();
    server.isRejecting = true;

    await waitFor(async () => expect(await saveButton()).toBeEnabled());
    await user.clear(goodInput());
    await user.type(goodInput(), '500');
    await user.click(await saveButton());
    await screen.findByText(messages.productionResult.save.failTitle);
    unmount();
    globalThis.sessionStorage.clear();

    server.isRejecting = false;
    renderScreen(server);
    await waitFor(async () => expect(await saveButton()).toBeEnabled());
    expect(goodInput()).toHaveValue('500');
    expect(screen.queryByText(messages.productionResult.save.failTitle)).toBeNull();
    await user.click(await saveButton());

    await waitFor(() => expect(server.results).toHaveLength(1));
    const [first, second] = server.attempts;
    expect(second?.body).toMatchObject({ goodQty: 500, occurredAt: first?.body.occurredAt });
    expect(second?.key).not.toBe(first?.key);
    expect(globalThis.localStorage.getItem(REJECTED_STORAGE_KEY)).toBe('[]');
  });

  it('다른 작업지시에서 저장한 실적이 뒤늦게 등록돼도 이 화면의 입력은 그대로다', async () => {
    globalThis.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        {
          idempotencyKey: 'other-1',
          workerNo: '1001',
          body: {
            workOrderId: 999,
            goodQty: 400,
            uomId: 1,
            occurredAt: '2026-12-29T11:00:00.000Z',
            lotAllocations: [{ lotId: 9001, allocatedQty: 400 }],
          },
        },
      ]),
    );
    let answer = (): void => undefined;
    const { server } = renderScreen({
      ...emptyServer(),
      answerAfter: new Promise((resolve) => {
        answer = resolve;
      }),
    });

    await waitFor(async () => expect(await saveButton()).toBeEnabled());
    answer();
    await waitFor(() => expect(globalThis.localStorage.getItem(STORAGE_KEY)).toBe('[]'));
    await waitFor(async () => expect(await saveButton()).toBeEnabled());
    expect(goodInput()).toHaveValue('672');
    expect(server.issued).toHaveLength(0);
  });

  it('LOT 크기보다 많으면 저장을 막고, LOT 크기를 바꾸면 저장할 수 있다', async () => {
    const user = userEvent.setup();
    const { server } = renderScreen();

    const save = await saveButton();
    await waitFor(() => expect(save).toBeEnabled());
    await user.clear(goodInput());
    await user.type(goodInput(), '680');
    expect(save).toBeDisabled();

    await user.click(screen.getByRole('button', { name: t.lotResize.title }));
    const dialog = await screen.findByRole('dialog', { name: t.lotResize.title });
    await user.click(within(dialog).getByRole('button', { name: t.lotResize.submit }));

    await waitFor(() => expect(server.resized).toEqual([{ lotSize: 680 }]));
    await waitFor(() => expect(save).toBeEnabled());
    expect(goodInput()).toHaveValue('680');
    expect(server.results).toHaveLength(0);
  });
});
