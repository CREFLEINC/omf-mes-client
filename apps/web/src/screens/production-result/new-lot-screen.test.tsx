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
const NEXT_LOT_ID = 52;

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
  otherTerminalQty?: number;
  isLotDone?: boolean;
  lotId: number;
  fullByOtherTerminalAfterFirstLot?: boolean;
  answerAfter?: Promise<void>;
  attempts: { key: string | null; body: Record<string, unknown> }[];
}

const lotNoOf = (lotId: number): string => `LOT-SYN-${String(lotId)}`;
const LOT_NO = lotNoOf(NEW_LOT_ID);

const resultOf = (body: { workOrderId: number; goodQty: number }, lotId = NEW_LOT_ID) => ({
  productionResultId: 1,
  resultSequence: 1,
  defectQty: 0,
  defects: [],
  ...body,
  lotAllocations: [{ lotId, allocatedQty: body.goodQty }],
});

const routes = (server: Server): StubRoute[] => {
  const goodQty = () => server.results.reduce((sum, result) => sum + result.goodQty, 0);
  const lots = () =>
    server.results.length === 0
      ? []
      : [
          {
            lotId: server.lotId,
            lotNo: lotNoOf(server.lotId),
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
            ...(server.isLotDone === true ? { completedAt: '2026-12-29T13:00:00.000Z' } : {}),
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
      if (query.get('currentOnly') === 'true' && server.isLotDone === true) return page([]);
      if (query.get('currentOnly') === 'true' && server.results.length > 0) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      return page(lots());
    }),
    ...[NEW_LOT_ID, NEXT_LOT_ID].map((lotId) =>
      get(`/trace/lots/${String(lotId)}`, async () => {
        await new Promise((resolve) => setTimeout(resolve, 200));
        return jsonResponse(
          { lot: lots()[0], externalReferences: [] },
          { headers: { ETag: '"1"' } },
        );
      }),
    ),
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
        if (server.otherTerminalQty !== undefined) {
          const otherQty = server.otherTerminalQty;
          delete server.otherTerminalQty;
          server.results.push(
            resultOf({ workOrderId: WORK_ORDER_ID, goodQty: otherQty }, server.lotId),
          );
          return jsonResponse(
            {
              errors: [
                {
                  scope: 'field',
                  field: 'newLot',
                  code: 'STATE_LOCKED',
                  message: '채우던 LOT 이 있습니다',
                },
              ],
            },
            { status: 400 },
          );
        }
        if (server.isRejecting) {
          return jsonResponse(
            { errors: [{ scope: 'global', code: 'INVALID', message: '자재가 모자랍니다' }] },
            { status: 400 },
          );
        }
        const result = resultOf(body, server.lotId);
        if (body.workOrderId === WORK_ORDER_ID) server.results.push(result);
        return jsonResponse(result, { status: 201 });
      },
    },
    {
      match: (request) =>
        request.method === 'POST' && new URL(request.url).pathname === '/app/document-issues',
      respond: async (request) => {
        server.issued.push(await request.clone().json());
        return jsonResponse(
          {
            items: [
              {
                documentIssueLogId: 9,
                issueSeq: 1,
                target: { displayName: lotNoOf(server.lotId) },
              },
            ],
          },
          { status: 201 },
        );
      },
    },
    {
      match: (request) => new URL(request.url).pathname.endsWith(':report-print'),
      respond: () => jsonResponse({}),
    },
    {
      match: (request) => new URL(request.url).pathname.endsWith(':complete'),
      respond: () => {
        if (server.fullByOtherTerminalAfterFirstLot === true) {
          delete server.fullByOtherTerminalAfterFirstLot;
          server.lotId = NEXT_LOT_ID;
          server.results = [];
          server.otherTerminalQty = server.lotSize;
          return jsonResponse({ lotId: NEW_LOT_ID });
        }
        server.isLotDone = true;
        return jsonResponse({ lotId: server.lotId });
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
  lotId: NEW_LOT_ID,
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

  it('다른 단말이 먼저 만든 LOT에 자리가 있으면 입력 단계에 남아 더할 수량으로 이어 저장한다', async () => {
    const user = userEvent.setup();
    const { server } = renderScreen({ ...emptyServer(), otherTerminalQty: 100 });

    await waitFor(async () => expect(await saveButton()).toBeEnabled());
    await user.clear(goodInput());
    await user.type(goodInput(), '500');
    await user.click(await saveButton());

    expect(await screen.findByText(messages.productionResult.save.failTitle)).toBeVisible();
    expect(await screen.findByText(t.carried.refill('100 EA', '500 EA', '600 EA'))).toBeVisible();
    expect(goodInput()).toHaveValue('600');
    expect(server.attempts).toHaveLength(1);

    await waitFor(async () => expect(await saveButton()).toBeEnabled());
    await user.click(await saveButton());
    await waitFor(() => expect(server.attempts).toHaveLength(2));
    expect(server.attempts[1]?.body).toMatchObject({
      goodQty: 500,
      lotAllocations: [{ lotId: NEW_LOT_ID, allocatedQty: 500 }],
    });
    expect(server.attempts[1]?.body).not.toHaveProperty('newLot');
    expect(globalThis.localStorage.getItem(REJECTED_STORAGE_KEY)).toBe('[]');
  });

  it('다른 단말이 먼저 만든 LOT이 다 찼으면 스캔 단계에서 알리고 다음 LOT에 수량을 남긴다', async () => {
    const user = userEvent.setup();
    const { server } = renderScreen({ ...emptyServer(), otherTerminalQty: 672 });

    await waitFor(async () => expect(await saveButton()).toBeEnabled());
    await user.clear(goodInput());
    await user.type(goodInput(), '500');
    await user.click(await saveButton());

    await user.click(await screen.findByRole('button', { name: t.output.retryIssue }));
    expect(screen.getByText(messages.productionResult.save.failTitle)).toBeVisible();
    expect(
      screen.getByText(messages.productionResult.save.unsavedGood('500', 'EA'), { exact: false }),
    ).toBeVisible();
    await waitFor(() => expect(screen.getByLabelText(t.scan.label)).toBeEnabled());
    await user.type(screen.getByLabelText(t.scan.label), LOT_NO);

    await waitFor(async () => expect(await saveButton()).toBeEnabled());
    expect(goodInput()).toHaveValue('500');
    await user.click(await saveButton());
    await waitFor(() => expect(server.attempts).toHaveLength(2));
    expect(server.attempts[1]?.body).toMatchObject({ goodQty: 500, newLot: true });
  });

  it('앞 LOT 라벨을 인쇄했어도 다른 단말이 채운 다음 LOT은 라벨을 인쇄했다고 알리지 않는다', async () => {
    const user = userEvent.setup();
    const { server } = renderScreen({ ...emptyServer(), fullByOtherTerminalAfterFirstLot: true });

    await waitFor(async () => expect(await saveButton()).toBeEnabled());
    await user.click(await saveButton());
    expect(await screen.findByText(t.output.printed)).toBeVisible();
    await user.type(screen.getByLabelText(t.scan.label), LOT_NO);

    await waitFor(async () => expect(await saveButton()).toBeEnabled());
    await user.clear(goodInput());
    await user.type(goodInput(), '500');
    await user.click(await saveButton());

    expect(await screen.findByText(t.output.issueMissing)).toBeVisible();
    expect(screen.getByText(messages.productionResult.save.failTitle)).toBeVisible();
    expect(screen.queryByText(t.output.printed)).toBeNull();
    expect(screen.getByText(t.work.enteredGood('672', 'EA'))).toBeVisible();

    await user.click(screen.getByRole('button', { name: t.output.retryIssue }));
    expect(await screen.findByText(t.output.printed)).toBeVisible();
    expect(server.issued).toHaveLength(2);
    expect(server.issued[1]).toMatchObject({ targets: [{ lotId: NEXT_LOT_ID }] });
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
