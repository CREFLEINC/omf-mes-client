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
import { ProductionFlowScreen } from './screen';

const t = messages.productionResult.flow;
const WORK_ORDER_ID = 702;
const CARRIED_ID = 31;
const OWN_ID = 41;

const page = (items: unknown[]) =>
  jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
const get = (path: string, respond: StubRoute['respond']): StubRoute => ({
  match: (request) => request.method === 'GET' && new URL(request.url).pathname === path,
  respond,
});
const lot = (lotId: number, workOrderId: number) => ({
  lotId,
  lotNo: `LOT-SYN-${String(lotId)}`,
  itemId: 101,
  lotTypeCode: 'PRODUCTION',
  plantId: 1,
  initialQty: 672,
  uomId: 1,
  sourceTypeCode: 'WORK_ORDER',
  sourceId: workOrderId,
  statusCode: 'NORMAL',
  lifecycleStatusCode: 'ACTIVE',
  sourceWorkOrder: {
    workOrderId,
    workOrderNo: `WO-SYN-${String(workOrderId)}`,
    closed: workOrderId !== WORK_ORDER_ID,
  },
});

const FILLED_BY_PREVIOUS = { goodQty: 400, varianceQty: 272 };
const FILLED_BY_BOTH = { goodQty: 672, varianceQty: 0 };

interface Server {
  saved: { goodQty: number }[];
  issued: { targetId: number }[];
  totalQty?: number;
}

const routes = ({ saved, issued, totalQty }: Server): StubRoute[] => [
  get('/mdm/terminals/10/processes', () =>
    jsonResponse({
      items: [{ processId: 20, canInputResult: true, canPrintLabel: true, canCompleteWork: true }],
    }),
  ),
  get(`/production/work-orders/${String(WORK_ORDER_ID)}`, () =>
    jsonResponse({
      workOrderId: WORK_ORDER_ID,
      workOrderNo: 'WO-SYN-702',
      itemId: 101,
      itemCode: 'ITEM-SYN-01',
      orderQty: 2688,
      uomId: 1,
      statusCode: 'IN_PROGRESS',
      progress: { goodQty: 0, varianceQty: 2688 },
    }),
  ),
  get('/trace/lots', (request) => {
    const query = new URL(request.url).searchParams;
    if (query.get('completed') === 'true') return page([]);
    if (query.get('currentOnly') === 'true') {
      return page([
        saved.length === 0 || totalQty !== undefined
          ? lot(CARRIED_ID, 701)
          : lot(OWN_ID, WORK_ORDER_ID),
      ]);
    }
    return page([lot(OWN_ID, WORK_ORDER_ID)]);
  }),
  get(`/trace/lots/${String(CARRIED_ID)}`, () =>
    jsonResponse({
      lot: {
        ...lot(CARRIED_ID, 701),
        progress:
          saved.length === 0
            ? FILLED_BY_PREVIOUS
            : totalQty === undefined
              ? FILLED_BY_BOTH
              : { goodQty: totalQty, varianceQty: 672 - totalQty },
      },
      externalReferences: [],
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
  get('/production/production-results', () =>
    page(saved.map((body, index) => ({ ...body, productionResultId: index + 1 }))),
  ),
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
      const body = (await request.clone().json()) as Server['saved'][number];
      saved.push(body);
      return jsonResponse({ ...body, productionResultId: 1 }, { status: 201 });
    },
  },
  {
    match: (request) =>
      request.method === 'POST' && new URL(request.url).pathname === '/app/document-issues',
    respond: async (request) => {
      issued.push((await request.clone().json()) as Server['issued'][number]);
      return totalQty === undefined
        ? jsonResponse({}, { status: 500 })
        : jsonResponse(
            { items: [{ documentIssueLogId: 9, issueSeq: 1, target: { displayName: 'LOT' } }] },
            { status: 201 },
          );
    },
  },
  {
    match: (request) => new URL(request.url).pathname.endsWith(':report-print'),
    respond: () => jsonResponse({}),
  },
];

const renderScreen = (server: Server) =>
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
    </PopIdentityProvider>,
    {
      route: `/pop/production-result?workOrderId=${String(WORK_ORDER_ID)}`,
      fetch: createStubFetch(routes(server)),
    },
  );

const saveButton = async () =>
  within(
    await screen.findByRole('region', { name: messages.screenPatterns.actionBar.region }),
  ).findByRole('button', { name: t.output.saveAndIssue });

describe('앞 교대가 덜 채운 LOT을 이어 채울 때', () => {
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

  it('LOT 전체 672를 넣으면 앞 교대 400을 뺀 272만 그 LOT의 실적으로 저장한다', async () => {
    const server: Server = { saved: [], issued: [] };
    const { saved } = server;
    const user = userEvent.setup();
    renderScreen(server);

    const save = await saveButton();
    await waitFor(() => expect(save).toBeEnabled());
    expect(screen.getByLabelText(t.quantity.actual, { selector: 'input' })).toHaveValue('672');
    await user.click(save);

    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]).toMatchObject({
      workOrderId: WORK_ORDER_ID,
      goodQty: 272,
      lotAllocations: [{ lotId: CARRIED_ID, allocatedQty: 272 }],
    });
  });

  it('앞 교대 LOT을 다 채우면 다음 LOT으로 넘어가지 않고 그 LOT의 라벨을 발행한다', async () => {
    const server: Server = { saved: [], issued: [] };
    const user = userEvent.setup();
    renderScreen(server);

    const save = await saveButton();
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);

    await waitFor(() => expect(server.issued).toHaveLength(1));
    expect(JSON.stringify(server.issued[0])).toContain(String(CARRIED_ID));
    expect(JSON.stringify(server.issued[0])).not.toContain(String(OWN_ID));
  });

  it('다른 단말도 담은 LOT은 라벨과 재인쇄 라벨에 서버의 LOT 수량을 찍는다', async () => {
    const save = vi.fn().mockResolvedValue('/tmp/lot.prn');
    Object.defineProperty(window, 'pop', { configurable: true, value: { rendition: { save } } });
    const user = userEvent.setup();
    renderScreen({ saved: [], issued: [], totalQty: 650 });

    await waitFor(async () => expect(await saveButton()).toBeEnabled());
    const input = screen.getByLabelText(t.quantity.actual, { selector: 'input' });
    await user.clear(input);
    await user.type(input, '500');
    await user.click(await saveButton());
    await user.click(await screen.findByRole('button', { name: t.output.reprint }));

    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    for (const [bytes] of save.mock.calls as [Uint8Array][]) {
      expect(new TextDecoder().decode(bytes)).toContain('"650 EA"');
    }
  });

  it('앞 교대가 채운 수량보다 적게 넣으면 저장을 막는다', async () => {
    const server: Server = { saved: [], issued: [] };
    const { saved } = server;
    const user = userEvent.setup();
    renderScreen(server);

    const save = await saveButton();
    await waitFor(() => expect(save).toBeEnabled());
    const input = screen.getByLabelText(t.quantity.actual, { selector: 'input' });
    await user.clear(input);
    await user.type(input, '300');

    expect(await screen.findByText(t.carried.belowCarried('400 EA'))).toBeVisible();
    expect(save).toBeDisabled();
    expect(saved).toHaveLength(0);
  });
});
