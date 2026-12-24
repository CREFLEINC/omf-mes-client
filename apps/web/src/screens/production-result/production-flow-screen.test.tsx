import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PopIdentityProvider } from '../../patterns/pop-identity';
import { setPrinterTerminal, terminalPrinterKey } from '../../patterns/pop-printer-choice';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { COMPLETED_LOT_PAGE_SIZE, productionFlowKeys } from './flow-queries';
import { ProductionFlowScreen } from './screen';
import { STORAGE_KEY } from './outbox';
import { INPUT_DRAFT_STORAGE_KEY } from './input-draft';
import { rememberSentDefects, storedSentDefects } from './sent-defects';

const t = messages.productionResult;

beforeEach(() => {
  globalThis.sessionStorage.clear();
});
afterEach(() => {
  globalThis.sessionStorage.clear();
});

const LOT_ID = 90101;
const LOT_NO = 'LOT-SYN-0001';
const LOT_ETAG = '"7"';
const WORK_ORDER_ID = 701;
const WORK_SESSION_ID = 8801;
const pathOf = (request: Request): string => new URL(request.url).pathname;

type MaterialShortageRow = components['schemas']['WorkOrderResultCheckMaterialShortageItem'];
const NO_LOT_TEXT = t.flow.work.noLot;

const routes = (writes: Request[]): StubRoute[] => [
  {
    match: (request) => pathOf(request) === '/mdm/terminals/10/processes',
    respond: () =>
      jsonResponse({
        items: [
          {
            processId: 20,
            canInputResult: true,
            canPrintLabel: true,
            canCompleteWork: true,
          },
        ],
      }),
  },
  {
    match: (request) => pathOf(request) === `/production/work-orders/${String(WORK_ORDER_ID)}`,
    respond: () =>
      jsonResponse({
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'WO-SYN-001',
        productionOrderId: 1,
        productionOrderNo: 'ERP-SYN-001',
        productionPlanId: 1,
        routingOperationId: 1,
        itemId: 101,
        itemCode: 'ITEM-SYN-01',
        orderQty: 12,
        uomId: 1,
        workOrderTypeCode: 'NORMAL',
        statusCode: 'IN_PROGRESS',
        priorityNo: 1,
        progress: { goodQty: 0, varianceQty: 12 },
      }),
  },
  {
    match: (request) => pathOf(request) === '/trace/lots',
    respond: (request) => {
      const url = new URL(request.url);
      if (url.searchParams.get('completed') === 'true') {
        return jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } });
      }

      return jsonResponse({
        items: [
          {
            lotId: LOT_ID,
            lotNo: LOT_NO,
            itemId: 101,
            lotTypeCode: 'PRODUCTION',
            plantId: 1,
            initialQty: 12,
            uomId: 1,
            sourceTypeCode: 'WORK_ORDER',
            sourceId: WORK_ORDER_ID,
            statusCode: 'NORMAL',
            workOrderSequenceNo: 1,
            workOrderLotCount: 3,
            progress: { goodQty: 0, varianceQty: 12 },
          },
        ],
        page: { page: 1, size: 20, total: 1 },
      });
    },
  },
  {
    match: (request) => request.method === 'GET' && pathOf(request) === '/production/work-sessions',
    respond: () =>
      jsonResponse({
        items: [
          {
            workSessionId: WORK_SESSION_ID,
            workOrderId: WORK_ORDER_ID,
            sessionNo: 1,
            terminalId: 10,
            startedAt: '2026-09-16T09:00:00+09:00',
            statusCode: 'RUNNING',
          },
        ],
        page: { page: 1, size: 20, total: 1 },
      }),
  },
  {
    match: (request) => pathOf(request) === '/quality/inspection-requests',
    respond: () => jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } }),
  },
  {
    match: (request) => pathOf(request) === '/mdm/items/101',
    respond: () =>
      jsonResponse({
        item: {
          itemId: 101,
          itemCode: 'ITEM-SYN-01',
          itemName: '합성 품목',
          itemTypeCode: 'FINISHED',
          baseUomId: 1,
          lotControlled: true,
          serialControlTypeCode: 'NONE',
          inspectionRequired: false,
          fifoPolicyCode: 'FIFO',
          negativeStockAllowed: false,
          isActive: true,
        },
      }),
  },
  {
    match: (request) => pathOf(request) === '/mdm/uoms',
    respond: () => jsonResponse({ items: [{ uomId: 1, uomCode: 'EA', uomName: '개' }] }),
  },
  {
    match: (request) => pathOf(request) === '/app/printers',
    respond: () =>
      jsonResponse({
        items: [
          {
            printerName: 'printer-syn',
            displayName: '합성 라벨 프린터',
            status: 'READY',
            isDefault: true,
          },
        ],
      }),
  },
  {
    match: (request) => request.method === 'GET' && pathOf(request) === '/app/document-issues',
    respond: () => jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } }),
  },
  {
    match: (request) =>
      request.method === 'POST' && pathOf(request) === '/production/production-results',
    respond: (request) => {
      writes.push(request.clone());
      return jsonResponse({ productionResultId: 501 }, { status: 201 });
    },
  },
  {
    match: (request) => request.method === 'POST' && pathOf(request) === '/app/document-issues',
    respond: (request) => {
      writes.push(request.clone());
      return jsonResponse(
        {
          items: [
            {
              documentIssueLogId: 44001,
              issueSeq: 1,
              printOutcome: 'PENDING',
              target: { targetTypeCode: 'LOT', targetId: LOT_ID, displayName: LOT_NO },
            },
          ],
          issuedCount: 1,
        },
        { status: 201 },
      );
    },
  },
  {
    match: (request) => pathOf(request) === '/app/document-issues/44001/rendition',
    respond: () => new Response(new Uint8Array([1, 2, 3])),
  },
  {
    match: (request) => pathOf(request) === '/app/document-issues/44001:report-print',
    respond: (request) => {
      writes.push(request.clone());
      return new Response(null, { status: 204 });
    },
  },
  {
    match: (request) => pathOf(request) === `/trace/lots/${String(LOT_ID)}`,
    respond: () =>
      jsonResponse(
        { lot: { lotId: LOT_ID, lotNo: LOT_NO }, externalReferences: [] },
        { headers: { ETag: LOT_ETAG } },
      ),
  },
  {
    match: (request) => pathOf(request) === `/trace/lots/${String(LOT_ID)}:complete`,
    respond: (request) => {
      writes.push(request.clone());
      return jsonResponse({ lotId: LOT_ID, lotNo: LOT_NO, completedAt: new Date().toISOString() });
    },
  },
];

const renderScreen = (
  writes: Request[],
  extraRoutes: StubRoute[] = [],
  options: {
    workerNo?: string | null;
    route?: string;
    strict?: boolean;
    processes?: { processId: number }[];
    dataRouter?: boolean;
  } = {},
) => {
  const tree = (
    <PopIdentityProvider
      value={{
        terminalId: 10,
        processes: options.processes ?? [{ processId: 20 }],
        equipment: null,
        workerNo: options.workerNo === undefined ? '100029' : options.workerNo,
      }}
    >
      <ProductionFlowScreen />
    </PopIdentityProvider>
  );

  return renderWithProviders(options.strict === true ? <StrictMode>{tree}</StrictMode> : tree, {
    route:
      options.route ??
      `/pop/production-result?workOrderId=${String(WORK_ORDER_ID)}&workerNo=100029`,
    fetch: createStubFetch([...extraRoutes, ...routes(writes)]),
    dataRouter: options.dataRouter,
  });
};

const CONFIRM = new RegExp(`^(${t.flow.output.saveAndIssue}|${messages.common.confirm})$`, 'u');
const actionBarNow = (): HTMLElement =>
  screen.getByRole('region', { name: messages.screenPatterns.actionBar.region });
const actionBar = async (): Promise<HTMLElement> =>
  screen.findByRole('region', { name: messages.screenPatterns.actionBar.region });
const outputNow = (): HTMLElement => within(actionBarNow()).getByRole('button', { name: CONFIRM });
const findOutput = async (): Promise<HTMLElement> =>
  within(await actionBar()).findByRole('button', { name: CONFIRM });

describe('ProductionFlowScreen', () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
    Object.defineProperty(window, 'pop', {
      configurable: true,
      value: { rendition: { save: vi.fn().mockResolvedValue('/tmp/lot.prn') } },
    });
  });

  afterEach(() => {
    globalThis.localStorage.clear();
    Reflect.deleteProperty(window, 'pop');
  });

  it('사번이 없으면 사번 입력 창을 열고 주 동작을 잠근다', async () => {
    renderScreen([], [], {
      workerNo: null,
      route: `/pop/production-result?workOrderId=${String(WORK_ORDER_ID)}`,
    });

    expect(
      await screen.findByRole('dialog', { name: messages.popChrome.workerNoDialog.title }),
    ).toBeInTheDocument();
    expect(screen.getByText(t.flow.next.noWorker)).toBeInTheDocument();
    const bar = screen.getByRole('region', {
      name: messages.screenPatterns.actionBar.region,
      hidden: true,
    });
    expect(within(bar).getByRole('button', { name: CONFIRM, hidden: true })).toBeDisabled();
  });

  it('사번이 있으면 사번 미확인 띠를 세우지 않는다', async () => {
    renderScreen([]);

    expect(await findOutput()).toBeInTheDocument();
    expect(screen.queryByText(messages.popChrome.workerMissing)).not.toBeInTheDocument();
  });

  describe('작업 시작 전 실적', () => {
    const workOrderIn = (statusCode: string): StubRoute => ({
      match: (request) => pathOf(request) === `/production/work-orders/${String(WORK_ORDER_ID)}`,
      respond: () =>
        jsonResponse({
          workOrderId: WORK_ORDER_ID,
          workOrderNo: 'WO-SYN-001',
          productionOrderId: 1,
          productionOrderNo: 'ERP-SYN-001',
          productionPlanId: 1,
          routingOperationId: 1,
          itemId: 101,
          itemCode: 'ITEM-SYN-01',
          orderQty: 12,
          uomId: 1,
          workOrderTypeCode: 'NORMAL',
          statusCode,
          priorityNo: 1,
          progress: { goodQty: 0, varianceQty: 12 },
        }),
    });
    const openSessions = (terminalIds: number[]): StubRoute => ({
      match: (request) =>
        request.method === 'GET' && pathOf(request) === '/production/work-sessions',
      respond: () =>
        jsonResponse({
          items: terminalIds.map((terminalId, index) => ({
            workSessionId: WORK_SESSION_ID + index,
            workOrderId: WORK_ORDER_ID,
            sessionNo: index + 1,
            terminalId,
            startedAt: '2026-09-16T09:00:00+09:00',
            statusCode: 'RUNNING',
          })),
          page: { page: 1, size: 20, total: terminalIds.length },
        }),
    });

    it('시작한 적 없는 작업지시는 실적 저장을 막고 까닭을 말한다', async () => {
      const writes: Request[] = [];
      renderScreen(writes, [workOrderIn('RELEASED'), openSessions([])]);

      expect(await screen.findByText(t.flow.next.notStarted)).toBeInTheDocument();
      expect(await findOutput()).toBeDisabled();
      expect(writes.map(pathOf)).not.toContain('/production/production-results');
    });

    it('다른 단말이 시작한 작업지시는 막지 않는다', async () => {
      renderScreen([], [workOrderIn('RELEASED'), openSessions([99])]);

      const output = await findOutput();
      await waitFor(() => expect(output).toBeEnabled());
      expect(screen.queryByText(t.flow.next.notStarted)).not.toBeInTheDocument();
    });

    it('작업이 끝난 진행 중 작업지시는 막지 않는다', async () => {
      renderScreen([], [workOrderIn('IN_PROGRESS'), openSessions([])]);

      const output = await findOutput();
      await waitFor(() => expect(output).toBeEnabled());
      expect(screen.queryByText(t.flow.next.notStarted)).not.toBeInTheDocument();
    });
  });

  it('실적을 한 번 저장한 뒤 발행·인쇄까지 이어지고 스캔 칸이 열린다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);
    await user.click(output);

    await waitFor(() => {
      expect(
        writes.some((request) => pathOf(request) === '/app/document-issues/44001:report-print'),
      ).toBe(true);
    });

    const appliedPaths = writes.map(pathOf);
    expect(appliedPaths.filter((path) => path === '/production/production-results')).toHaveLength(
      1,
    );
    expect(appliedPaths.indexOf('/production/production-results')).toBeLessThan(
      appliedPaths.indexOf('/app/document-issues'),
    );
    expect(appliedPaths.indexOf('/app/document-issues')).toBeLessThan(
      appliedPaths.indexOf('/app/document-issues/44001:report-print'),
    );

    await waitFor(() => {
      expect(screen.getByLabelText(t.flow.scan.label)).toBeEnabled();
    });
  });

  it('① 실적 입력에 양품 칸과 불량 구획이 함께 있고, 빈 불량 줄 없이 [확인]으로 바로 저장한다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes);

    const steps = await screen.findByRole('list', { name: t.flow.work.stepsLabel });
    expect(
      within(steps)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      expect.stringContaining(t.flow.work.steps.input),
      expect.stringContaining(t.flow.work.steps.scan),
    ]);
    expect(within(steps).queryAllByRole('button')).toHaveLength(0);
    expect(within(actionBarNow()).queryByRole('button', { name: t.flow.work.toGood })).toBeNull();
    expect(screen.getByLabelText(t.flow.quantity.actual, { selector: 'input' })).toHaveValue('12');
    const defects = screen.getByRole('region', { name: t.flow.defects.title });
    expect(within(defects).queryAllByRole('listitem')).toHaveLength(0);
    expect(writes).toHaveLength(0);

    const output = outputNow();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    await waitFor(() => expect(screen.getByLabelText(t.flow.scan.label)).toBeEnabled());
    const saved = writes.filter((write) => pathOf(write) === '/production/production-results');
    expect(saved).toHaveLength(1);
    expect(await saved[0]?.clone().json()).toEqual(
      expect.objectContaining({ goodQty: 12, workSessionId: WORK_SESSION_ID }),
    );
    expect(
      within(screen.getByRole('list', { name: t.flow.work.stepsLabel }))
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([`✓${t.flow.work.steps.input}`]);
  });

  it('② 에서 [이전]으로 ① 을 보기만 하고 [확인]으로 돌아오며 다시 저장하지 않는다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);
    await waitFor(() => expect(screen.getByLabelText(t.flow.scan.label)).toBeEnabled());
    const writesBefore = writes.map(pathOf);

    await user.click(within(actionBarNow()).getByRole('button', { name: t.flow.work.toGood }));
    expect(screen.queryByLabelText(t.flow.scan.label)).not.toBeInTheDocument();
    const good = screen.getByLabelText(t.flow.quantity.actual, { selector: 'input' });
    expect(good).toHaveValue('12');
    expect(good).toBeDisabled();
    const defects = screen.getByRole('region', { name: t.flow.defects.title });
    expect(within(defects).getByText(t.flow.defects.emptyRows)).toBeInTheDocument();
    expect(within(defects).queryByRole('button')).toBeNull();
    expect(within(actionBarNow()).queryByRole('button', { name: t.flow.work.toGood })).toBeNull();

    await user.click(outputNow());
    await waitFor(() => expect(screen.getByLabelText(t.flow.scan.label)).toBeEnabled());
    expect(writes.map(pathOf)).toEqual(writesBefore);
  });

  it('다른 LOT 라벨을 스캔하면 방금 출력한 LOT 번호로 안내하고 마감하지 않는다', async () => {
    Object.defineProperty(window, 'pop', {
      configurable: true,
      value: { rendition: { save: vi.fn().mockResolvedValue('/tmp/lot.prn') } },
    });
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);
    const scan = await screen.findByLabelText(t.flow.scan.label);
    await waitFor(() => expect(scan).toBeEnabled());

    await user.type(scan, 'LOT-OTHER-9');
    expect(await screen.findByText(t.flow.scan.mismatch(LOT_NO))).toBeInTheDocument();
    expect(writes.some((write) => pathOf(write).endsWith(':complete'))).toBe(false);
  });

  it('스캔 대기 중에는 같은 라벨을 재출력하고, 입력한 실적을 왼쪽에 보인다', async () => {
    const save = vi.fn().mockResolvedValue('/tmp/lot.prn');
    Object.defineProperty(window, 'pop', { configurable: true, value: { rendition: { save } } });
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes);

    expect(screen.queryByText(t.flow.work.enteredResult)).not.toBeInTheDocument();
    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);
    await waitFor(() => expect(screen.getByLabelText(t.flow.scan.label)).toBeEnabled());

    expect(screen.queryByRole('button', { name: t.flow.output.issue })).not.toBeInTheDocument();
    expect(screen.getByText(t.flow.work.enteredResult)).toBeInTheDocument();
    expect(screen.getByText(t.flow.work.enteredGood('12', 'EA'))).toBeInTheDocument();
    expect(save).toHaveBeenCalledTimes(1);
    const writesBefore = writes.length;

    expect(screen.getByRole('button', { name: t.flow.output.reprint })).not.toHaveClass('primary');
    await user.click(screen.getByRole('button', { name: t.flow.output.reprint }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByLabelText(t.flow.scan.label)).toBeEnabled());

    expect(writes).toHaveLength(writesBefore);
    expect(screen.queryByText(t.flow.output.reportFailed)).not.toBeInTheDocument();
    expect(screen.getByText(t.flow.output.printed)).toBeInTheDocument();
  });

  it('스캔 대기 중 수량을 정정하면 왼쪽 「입력한 실적」과 기억한 불량을 정정본으로 바꾼다', async () => {
    const save = vi.fn().mockResolvedValue('/tmp/lot.prn');
    Object.defineProperty(window, 'pop', { configurable: true, value: { rendition: { save } } });
    const writes: Request[] = [];
    const user = userEvent.setup();
    const row = {
      productionResultId: 5003,
      productionResultNo: 'PR-SYN-5003',
      workOrderId: WORK_ORDER_ID,
      resultSequence: 1,
      goodQty: 12,
      defectQty: 0,
      holdQty: 0,
      scrapQty: 0,
      reworkQty: 0,
      uomId: 1,
      resultSourceCode: 'MANUAL',
      occurredAt: '2026-12-03T08:00:00+07:00',
      workerId: 1,
      statusCode: 'RECORDED',
      defects: [],
      lotAllocations: [{ lotId: LOT_ID, lotNo: LOT_NO, allocatedQty: 12 }],
    };
    renderScreen(writes, [
      {
        match: (request) =>
          request.method === 'GET' && pathOf(request) === '/production/production-results',
        respond: () => jsonResponse({ items: [row], page: { page: 1, size: 200, total: 1 } }),
      },
      {
        match: (request) =>
          pathOf(request) === '/mdm/code-values' &&
          new URL(request.url).searchParams.get('codeGroupCode') ===
            'PRODUCTION_RESULT_CORRECT_REASON',
        respond: () =>
          jsonResponse({
            items: [
              { code: 'ACTUAL_QTY_DIFF', codeName: '실수량 차이', displayOrder: 1, isActive: true },
            ],
            page: { page: 1, size: 100, total: 1 },
          }),
      },
      {
        match: (request) => pathOf(request) === '/quality/defect-codes',
        respond: () => jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } }),
      },
      {
        match: (request) => request.method === 'POST' && pathOf(request).endsWith(':correct'),
        respond: (request) => {
          writes.push(request.clone());
          return jsonResponse(
            {
              ...row,
              productionResultId: 5004,
              resultSequence: 2,
              correctsProductionResultId: 5003,
              goodQty: 10,
              defectQty: 2,
              lotAllocations: [{ lotId: LOT_ID, lotNo: LOT_NO, allocatedQty: 10 }],
            },
            { status: 201 },
          );
        },
      },
      {
        match: (request) =>
          request.method === 'GET' &&
          pathOf(request) === `/trace/lots/${String(LOT_ID)}` &&
          writes.some((write) => pathOf(write).endsWith(':correct')),
        respond: () =>
          jsonResponse(
            {
              lot: {
                lotId: LOT_ID,
                lotNo: LOT_NO,
                itemId: 101,
                lotTypeCode: 'PRODUCTION',
                uomId: 1,
                progress: { goodQty: 15, varianceQty: -3 },
              },
              externalIdentifiers: [],
              holds: [],
            },
            { headers: { ETag: LOT_ETAG } },
          ),
      },
    ]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);
    await waitFor(() => expect(screen.getByLabelText(t.flow.scan.label)).toBeEnabled());
    expect(screen.getByText(t.flow.work.enteredGood('12', 'EA'))).toBeInTheDocument();

    const c = t.flow.correction;
    await user.click(within(actionBarNow()).getByRole('button', { name: c.button }));
    const pick = await screen.findByRole('dialog', { name: c.title('WO-SYN-001') });
    await user.click(await within(pick).findByRole('radio', { name: c.pick(1) }));
    await user.click(within(pick).getByRole('button', { name: c.next }));
    const edit = await screen.findByRole('dialog', { name: c.title('WO-SYN-001') });
    await user.click(
      within(edit).getByRole('button', { name: messages.popUniform.keypad.clearAll }),
    );
    await user.click(within(edit).getByRole('button', { name: '1' }));
    await user.click(within(edit).getByRole('button', { name: '0' }));
    await user.click(
      await within(edit).findByRole('combobox', { name: new RegExp(c.fields.reason) }),
    );
    await user.click(await screen.findByRole('option', { name: '실수량 차이' }));
    await user.click(within(edit).getByRole('button', { name: c.submit }));
    const done = await screen.findByRole('dialog', { name: c.title('WO-SYN-001') });
    await within(done).findByText(c.done);
    await user.click(within(done).getByRole('button', { name: c.close }));

    expect(
      await screen.findByText(
        `${t.flow.work.enteredGood('15', 'EA')} · ${t.flow.work.enteredDefect('2', 'EA')}`,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(`${t.flow.work.untypedDefect} 2 EA`)).toBeInTheDocument();
  });

  it('실적을 취소해 작업지시 누계가 0 이 되어도 「취소했습니다」 창을 닫지 않는다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    const row = {
      productionResultId: 5003,
      productionResultNo: 'PR-SYN-5003',
      workOrderId: WORK_ORDER_ID,
      resultSequence: 1,
      goodQty: 12,
      defectQty: 0,
      holdQty: 0,
      scrapQty: 0,
      reworkQty: 0,
      uomId: 1,
      resultSourceCode: 'MANUAL',
      occurredAt: '2026-12-03T08:00:00+07:00',
      workerId: 1,
      statusCode: 'RECORDED',
      defects: [],
      lotAllocations: [{ lotId: LOT_ID, lotNo: LOT_NO, allocatedQty: 12 }],
    };
    const cancelRow = {
      ...row,
      productionResultId: 5004,
      resultSequence: 2,
      correctsProductionResultId: 5003,
      cancelled: true,
      goodQty: 0,
      lotAllocations: [{ lotId: LOT_ID, lotNo: LOT_NO, allocatedQty: 0 }],
    };
    const isCancelled = () => writes.some((write) => pathOf(write).endsWith(':cancel'));
    renderScreen(writes, [
      {
        match: (request) => pathOf(request) === `/production/work-orders/${String(WORK_ORDER_ID)}`,
        respond: () =>
          jsonResponse({
            workOrderId: WORK_ORDER_ID,
            workOrderNo: 'WO-SYN-001',
            productionOrderId: 1,
            productionOrderNo: 'ERP-SYN-001',
            productionPlanId: 1,
            routingOperationId: 1,
            itemId: 101,
            itemCode: 'ITEM-SYN-01',
            orderQty: 12,
            uomId: 1,
            workOrderTypeCode: 'NORMAL',
            statusCode: 'IN_PROGRESS',
            priorityNo: 1,
            progress: isCancelled()
              ? { goodQty: 0, varianceQty: 12 }
              : { goodQty: 12, varianceQty: 0 },
          }),
      },
      {
        match: (request) =>
          request.method === 'GET' && pathOf(request) === '/production/production-results',
        respond: () => {
          const items = isCancelled() ? [cancelRow] : [row];
          return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
        },
      },
      {
        match: (request) =>
          pathOf(request) === '/mdm/code-values' &&
          new URL(request.url).searchParams.get('codeGroupCode') ===
            'PRODUCTION_RESULT_CORRECT_REASON',
        respond: () =>
          jsonResponse({
            items: [
              { code: 'DUPLICATE_ENTRY', codeName: '중복 입력', displayOrder: 1, isActive: true },
            ],
            page: { page: 1, size: 100, total: 1 },
          }),
      },
      {
        match: (request) => request.method === 'POST' && pathOf(request).endsWith(':cancel'),
        respond: (request) => {
          writes.push(request.clone());
          return jsonResponse(
            { ...cancelRow, workOrderProgress: { goodQty: 0, varianceQty: 12 } },
            { status: 201 },
          );
        },
      },
    ]);

    const c = t.flow.correction;
    const open = await within(await actionBar()).findByRole('button', { name: c.button });
    await waitFor(() => expect(open).toBeEnabled());
    await user.click(open);
    const pick = await screen.findByRole('dialog', { name: c.title('WO-SYN-001') });
    await user.click(await within(pick).findByRole('radio', { name: c.pick(1) }));
    await user.click(within(pick).getByRole('button', { name: c.cancelResult.button }));
    const cancel = await screen.findByRole('dialog', { name: c.title('WO-SYN-001') });
    await user.click(
      await within(cancel).findByRole('combobox', { name: new RegExp(c.cancelResult.reason) }),
    );
    await user.click(await screen.findByRole('option', { name: '중복 입력' }));
    await user.click(within(cancel).getByRole('button', { name: c.cancelResult.submit }));

    expect(await screen.findByText(c.cancelResult.done)).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(screen.getByText(c.cancelResult.done)).toBeInTheDocument();
  });

  it('정정 뒤 LOT 누계를 다시 읽지 못하면 옛 누계를 남기지 않고 실패와 다시 시도를 보인다', async () => {
    const save = vi.fn().mockResolvedValue('/tmp/lot.prn');
    Object.defineProperty(window, 'pop', { configurable: true, value: { rendition: { save } } });
    const writes: Request[] = [];
    const user = userEvent.setup();
    const row = {
      productionResultId: 5003,
      productionResultNo: 'PR-SYN-5003',
      workOrderId: WORK_ORDER_ID,
      resultSequence: 1,
      goodQty: 12,
      defectQty: 0,
      holdQty: 0,
      scrapQty: 0,
      reworkQty: 0,
      uomId: 1,
      resultSourceCode: 'MANUAL',
      occurredAt: '2026-12-03T08:00:00+07:00',
      workerId: 1,
      statusCode: 'RECORDED',
      defects: [],
      lotAllocations: [{ lotId: LOT_ID, lotNo: LOT_NO, allocatedQty: 12 }],
    };
    renderScreen(writes, [
      {
        match: (request) =>
          request.method === 'GET' && pathOf(request) === '/production/production-results',
        respond: () => jsonResponse({ items: [row], page: { page: 1, size: 200, total: 1 } }),
      },
      {
        match: (request) =>
          pathOf(request) === '/mdm/code-values' &&
          new URL(request.url).searchParams.get('codeGroupCode') ===
            'PRODUCTION_RESULT_CORRECT_REASON',
        respond: () =>
          jsonResponse({
            items: [
              { code: 'ACTUAL_QTY_DIFF', codeName: '실수량 차이', displayOrder: 1, isActive: true },
            ],
            page: { page: 1, size: 100, total: 1 },
          }),
      },
      {
        match: (request) => pathOf(request) === '/quality/defect-codes',
        respond: () => jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } }),
      },
      {
        match: (request) => request.method === 'POST' && pathOf(request).endsWith(':correct'),
        respond: (request) => {
          writes.push(request.clone());
          return jsonResponse(
            {
              ...row,
              productionResultId: 5004,
              resultSequence: 2,
              correctsProductionResultId: 5003,
              goodQty: 10,
              defectQty: 2,
              lotAllocations: [{ lotId: LOT_ID, lotNo: LOT_NO, allocatedQty: 10 }],
            },
            { status: 201 },
          );
        },
      },
      {
        match: (request) =>
          request.method === 'GET' &&
          pathOf(request) === `/trace/lots/${String(LOT_ID)}` &&
          writes.some((write) => pathOf(write).endsWith(':correct')),
        respond: () => jsonResponse({ message: 'failure' }, { status: 500 }),
      },
    ]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);
    await waitFor(() => expect(screen.getByLabelText(t.flow.scan.label)).toBeEnabled());
    expect(screen.getByText(t.flow.work.enteredGood('12', 'EA'))).toBeInTheDocument();

    const c = t.flow.correction;
    await user.click(within(actionBarNow()).getByRole('button', { name: c.button }));
    const pick = await screen.findByRole('dialog', { name: c.title('WO-SYN-001') });
    await user.click(await within(pick).findByRole('radio', { name: c.pick(1) }));
    await user.click(within(pick).getByRole('button', { name: c.next }));
    const edit = await screen.findByRole('dialog', { name: c.title('WO-SYN-001') });
    await user.click(
      within(edit).getByRole('button', { name: messages.popUniform.keypad.clearAll }),
    );
    await user.click(within(edit).getByRole('button', { name: '1' }));
    await user.click(within(edit).getByRole('button', { name: '0' }));
    await user.click(
      await within(edit).findByRole('combobox', { name: new RegExp(c.fields.reason) }),
    );
    await user.click(await screen.findByRole('option', { name: '실수량 차이' }));
    await user.click(within(edit).getByRole('button', { name: c.submit }));
    const done = await screen.findByRole('dialog', { name: c.title('WO-SYN-001') });
    await within(done).findByText(c.done);
    await user.click(within(done).getByRole('button', { name: c.close }));

    expect(await screen.findByText(t.flow.work.correctionRereadFailed)).toBeInTheDocument();
    expect(screen.queryByText(t.flow.work.enteredGood('15', 'EA'), { exact: false })).toBeNull();
  });

  it('재출력이 실패해도 이미 나온 라벨로 스캔해 LOT 을 마감할 수 있다', async () => {
    const save = vi
      .fn()
      .mockResolvedValueOnce('/tmp/lot.prn')
      .mockRejectedValueOnce(new Error('프린터 없음'));
    Object.defineProperty(window, 'pop', { configurable: true, value: { rendition: { save } } });
    const writes: Request[] = [];
    let attempts = 0;
    const completeRoute: StubRoute = {
      match: (request) => pathOf(request) === `/trace/lots/${String(LOT_ID)}:complete`,
      respond: () => {
        attempts += 1;

        return jsonResponse({
          lotId: LOT_ID,
          lotNo: LOT_NO,
          completedAt: new Date().toISOString(),
        });
      },
    };
    const user = userEvent.setup();
    renderScreen(writes, [completeRoute]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);
    const scan = await screen.findByLabelText(t.flow.scan.label);
    await waitFor(() => expect(scan).toBeEnabled());

    await user.click(screen.getByRole('button', { name: t.flow.output.reprint }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(t.flow.output.printFailed)).toBeVisible();

    await waitFor(() => expect(screen.getByLabelText(t.flow.scan.label)).toBeEnabled());
    await user.type(screen.getByLabelText(t.flow.scan.label), LOT_NO);
    await waitFor(() => expect(attempts).toBe(1));
  });

  it('스캔으로 마감한 LOT 은 「마감 완료」로 강조하고, 다른 버튼을 누르면 강조를 거둔다', async () => {
    let isCompleted = false;
    const completeRoute: StubRoute = {
      match: (request) => pathOf(request) === `/trace/lots/${String(LOT_ID)}:complete`,
      respond: () => {
        isCompleted = true;

        return jsonResponse({
          lotId: LOT_ID,
          lotNo: LOT_NO,
          completedAt: '2026-11-16T05:29:13.000Z',
        });
      },
    };
    const completedRoute: StubRoute = {
      match: (request) =>
        pathOf(request) === '/trace/lots' &&
        new URL(request.url).searchParams.get('completed') === 'true',
      respond: (request) => {
        expect(new URL(request.url).searchParams.get('size')).toBe(String(COMPLETED_LOT_PAGE_SIZE));

        return jsonResponse({
          items: isCompleted
            ? [
                {
                  lotId: LOT_ID,
                  lotNo: LOT_NO,
                  itemId: 101,
                  lotTypeCode: 'PRODUCTION',
                  plantId: 1,
                  initialQty: 12,
                  uomId: 1,
                  sourceTypeCode: 'WORK_ORDER',
                  sourceId: WORK_ORDER_ID,
                  statusCode: 'NORMAL',
                  completedAt: '2026-11-16T05:29:13.000Z',
                },
              ]
            : [],
          page: { page: 1, size: COMPLETED_LOT_PAGE_SIZE, total: isCompleted ? 1 : 0 },
        });
      },
    };
    const allLotsRoute: StubRoute = {
      match: (request) =>
        pathOf(request) === '/trace/lots' &&
        new URL(request.url).searchParams.get('size') === '200',
      respond: () =>
        jsonResponse({
          items: [
            {
              lotId: LOT_ID,
              lotNo: LOT_NO,
              itemId: 101,
              lotTypeCode: 'PRODUCTION',
              plantId: 1,
              initialQty: 12,
              uomId: 1,
              sourceTypeCode: 'WORK_ORDER',
              sourceId: WORK_ORDER_ID,
              statusCode: 'NORMAL',
              lifecycleStatusCode: 'ACTIVE',
              completedAt: isCompleted ? '2026-11-16T05:29:13.000Z' : null,
            },
          ],
          page: { page: 1, size: 200, total: 1 },
        }),
    };
    const user = userEvent.setup();
    renderScreen([], [completeRoute, completedRoute, allLotsRoute]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);
    const scan = await screen.findByLabelText(t.flow.scan.label);
    await waitFor(() => expect(scan).toBeEnabled());
    await user.type(scan, LOT_NO);

    const rounds = screen.getByRole('region', { name: t.flow.rounds.title });
    expect(await within(rounds).findByText(t.flow.currentLot.justCompleted)).toBeInTheDocument();

    fireEvent.pointerDown(screen.getAllByRole('button')[0]!);
    expect(screen.queryByText(t.flow.currentLot.justCompleted)).not.toBeInTheDocument();
  });

  it('⛔ 대기 실적이 적용되면 계획 수량이 아니라 올라간 실적 수량을 라벨에 적는다', async () => {
    const writes: Request[] = [];
    globalThis.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        {
          idempotencyKey: 'queued-result-key',
          workerNo: '100029',
          body: {
            workOrderId: WORK_ORDER_ID,
            goodQty: 7,
            uomId: 1,
            occurredAt: '2026-09-16T09:00:00+09:00',
            lotAllocations: [{ lotId: LOT_ID, allocatedQty: 7 }],
          },
        },
      ]),
    );
    const save = vi.fn().mockResolvedValue('/tmp/lot.prn');
    Object.defineProperty(window, 'pop', {
      configurable: true,
      value: { rendition: { save } },
    });
    renderScreen(writes);

    await waitFor(() => {
      expect(save).toHaveBeenCalledTimes(1);
    });

    const [bytes] = save.mock.calls[0] as [Uint8Array];
    const command = new TextDecoder().decode(bytes);

    expect(command).toContain('"7 EA"');
    expect(command).not.toContain('"12 EA"');
  });

  it('⛔ 발행하면 서버 그림을 받지 않고 화면이 짠 TSPL 을 그대로 셸에 넘긴다', async () => {
    const writes: Request[] = [];
    const renditionCalls: string[] = [];
    const renditionSpy: StubRoute = {
      match: (request) => pathOf(request).endsWith('/rendition'),
      respond: (request) => {
        renditionCalls.push(pathOf(request));

        return jsonResponse({ errors: [{ message: '부르면 안 되는 경로' }] }, { status: 500 });
      },
    };
    const save = vi.fn().mockResolvedValue('/tmp/lot.prn');
    Object.defineProperty(window, 'pop', {
      configurable: true,
      value: { rendition: { save } },
    });
    const user = userEvent.setup();
    renderScreen(writes, [renditionSpy]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    await waitFor(() => {
      expect(save).toHaveBeenCalledTimes(1);
    });
    expect(renditionCalls).toEqual([]);

    const [bytes, , , format] = save.mock.calls[0] as [Uint8Array, string, string, string];
    const command = new TextDecoder().decode(bytes);

    expect(format).toBe('tspl');
    expect(command.startsWith('SIZE 50 mm,30 mm')).toBe(true);
    expect(command).toContain(`,M2,"${LOT_NO}"`);
    expect(command).toContain(`"${LOT_NO}"\r\n`);
  });

  it('US1-5·Q5 현재 LOT 이 반제품이면 라벨 첫 줄이 WIP LOT OP{공정 순번} 이다', async () => {
    const writes: Request[] = [];
    const wipLot: StubRoute = {
      match: (request) =>
        pathOf(request) === '/trace/lots' &&
        new URL(request.url).searchParams.get('completed') !== 'true',
      respond: () =>
        jsonResponse({
          items: [
            {
              lotId: LOT_ID,
              lotNo: LOT_NO,
              itemId: 101,
              lotTypeCode: 'WIP',
              plantId: 1,
              initialQty: 12,
              uomId: 1,
              sourceTypeCode: 'WORK_ORDER',
              sourceId: WORK_ORDER_ID,
              statusCode: 'NORMAL',
              producedOperation: {
                workOrderId: WORK_ORDER_ID,
                operationSeq: 10,
                processCode: 'P10',
                processName: '가공',
              },
              wipProducedQty: 0,
              wipRemainingQty: 0,
            },
          ],
          page: { page: 1, size: 20, total: 1 },
        }),
    };
    const save = vi.fn().mockResolvedValue('/tmp/lot.prn');
    Object.defineProperty(window, 'pop', {
      configurable: true,
      value: { rendition: { save } },
    });
    const user = userEvent.setup();
    renderScreen(writes, [wipLot]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    await waitFor(() => {
      expect(save).toHaveBeenCalledTimes(1);
    });
    const [bytes] = save.mock.calls[0] as [Uint8Array];
    const command = new TextDecoder().decode(bytes);

    expect(command).toContain('"WIP LOT OP10"');
    expect(command).not.toContain('"PRODUCTION LOT"');
  });

  it('인쇄에 실패하면 다시 눌러도 같은 실패 사유를 같은 멱등 키로 다시 보고한다', async () => {
    const writes: Request[] = [];
    const save = vi.fn().mockRejectedValue(new Error('프린터 없음'));
    Object.defineProperty(window, 'pop', {
      configurable: true,
      value: { rendition: { save } },
    });
    const user = userEvent.setup();
    renderScreen(writes);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    const retryPrint = await screen.findByRole('button', { name: t.flow.output.retryPrint });
    expect(screen.getByText(t.flow.output.printFailed)).toBeVisible();
    expect(save).toHaveBeenCalledTimes(1);

    await user.click(retryPrint);

    await waitFor(() => {
      const reports = writes.filter(
        (request) => pathOf(request) === '/app/document-issues/44001:report-print',
      );
      expect(reports).toHaveLength(2);
    });
    expect(save).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText(t.flow.scan.label)).toBeDisabled();

    const reports = writes.filter(
      (request) => pathOf(request) === '/app/document-issues/44001:report-print',
    );
    expect(reports[0]?.headers.get('Idempotency-Key')).toBe(
      reports[1]?.headers.get('Idempotency-Key'),
    );
  });

  it('상세가 늦게 닿아도 이미 적용된 양품 누계가 초기수량에 덮이지 않는다', async () => {
    const writes: Request[] = [];
    let releaseDetail = (): void => {};
    const detailArrived = new Promise<void>((resolve) => {
      releaseDetail = (): void => {
        resolve();
      };
    });
    const slowDetail: StubRoute = {
      match: (request) => pathOf(request) === `/trace/lots/${String(LOT_ID)}`,
      respond: async () => {
        await detailArrived;

        return jsonResponse(
          {
            lot: { lotId: LOT_ID, lotNo: LOT_NO, progress: { goodQty: 8, varianceQty: -4 } },
            externalReferences: [],
          },
          { headers: { ETag: LOT_ETAG } },
        );
      },
    };
    renderScreen(writes, [slowDetail]);

    await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' });
    releaseDetail();

    await waitFor(() => {
      expect(
        screen.queryByLabelText(t.flow.quantity.actual, { selector: 'input' }),
      ).not.toBeInTheDocument();
    });
  });

  it('다시 연 화면에도 이 단말에서 라벨과 함께 보낸 불량을 「입력한 실적」에 보인다', async () => {
    const writes: Request[] = [];
    const appliedLot: StubRoute = {
      match: (request) => pathOf(request) === '/trace/lots',
      respond: (request) => {
        const url = new URL(request.url);
        if (url.searchParams.get('completed') === 'true') {
          return jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } });
        }

        return jsonResponse({
          items: [
            {
              lotId: LOT_ID,
              lotNo: LOT_NO,
              itemId: 101,
              lotTypeCode: 'PRODUCTION',
              plantId: 1,
              initialQty: 12,
              uomId: 1,
              sourceTypeCode: 'WORK_ORDER',
              sourceId: WORK_ORDER_ID,
              statusCode: 'NORMAL',
            },
          ],
          page: { page: 1, size: 20, total: 1 },
        });
      },
    };
    const appliedLotDetail: StubRoute = {
      match: (request) => pathOf(request) === `/trace/lots/${String(LOT_ID)}`,
      respond: () =>
        jsonResponse(
          {
            lot: { lotId: LOT_ID, lotNo: LOT_NO, progress: { goodQty: 8, varianceQty: -4 } },
            externalReferences: [],
          },
          { headers: { ETag: LOT_ETAG } },
        ),
    };
    rememberSentDefects(LOT_ID, [{ label: '외관 › 찍힘', qty: '2' }]);
    renderScreen(writes, [appliedLot, appliedLotDetail]);

    expect(
      await screen.findByText(t.flow.work.enteredGood('8', 'EA'), { exact: false }),
    ).toBeInTheDocument();
    expect(screen.getByText('외관 › 찍힘 2 EA')).toBeInTheDocument();
    expect(
      screen.getByText(t.flow.work.enteredDefect('2', 'EA'), { exact: false }),
    ).toBeInTheDocument();
  });

  it('서버 적용 실적으로 재진입하면 수량을 잠그고 생산 실적 없이 라벨 단계만 재개한다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    const appliedLot: StubRoute = {
      match: (request) => pathOf(request) === '/trace/lots',
      respond: (request) => {
        const url = new URL(request.url);
        if (url.searchParams.get('completed') === 'true') {
          return jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } });
        }

        return jsonResponse({
          items: [
            {
              lotId: LOT_ID,
              lotNo: LOT_NO,
              itemId: 101,
              lotTypeCode: 'PRODUCTION',
              plantId: 1,
              initialQty: 12,
              uomId: 1,
              sourceTypeCode: 'WORK_ORDER',
              sourceId: WORK_ORDER_ID,
              statusCode: 'NORMAL',
            },
          ],
          page: { page: 1, size: 20, total: 1 },
        });
      },
    };
    const appliedLotDetail: StubRoute = {
      match: (request) => pathOf(request) === `/trace/lots/${String(LOT_ID)}`,
      respond: () =>
        jsonResponse(
          {
            lot: { lotId: LOT_ID, lotNo: LOT_NO, progress: { goodQty: 8, varianceQty: -4 } },
            externalReferences: [],
          },
          { headers: { ETag: LOT_ETAG } },
        ),
    };
    renderScreen(writes, [appliedLot, appliedLotDetail]);

    expect(await screen.findByText(t.flow.work.enteredGood('8', 'EA'))).toBeInTheDocument();
    expect(
      screen.queryByLabelText(t.flow.quantity.actual, { selector: 'input' }),
    ).not.toBeInTheDocument();

    const retryIssue = await screen.findByRole('button', { name: t.flow.output.retryIssue });
    await user.click(retryIssue);
    await waitFor(() =>
      expect(writes.filter((request) => pathOf(request) === '/app/document-issues')).toHaveLength(
        1,
      ),
    );
    expect(writes.some((request) => pathOf(request) === '/production/production-results')).toBe(
      false,
    );
  });

  it('구 라벨 이력만 있고 서버 적용 실적이 없으면 스캔과 LOT 마감을 차단한다', async () => {
    const writes: Request[] = [];
    const legacyIssue: StubRoute = {
      match: (request) => request.method === 'GET' && pathOf(request) === '/app/document-issues',
      respond: () =>
        jsonResponse({
          items: [
            {
              documentIssueLogId: 44001,
              documentTypeCode: 'PRODUCTION_LOT_LABEL',
              target: { targetTypeCode: 'LOT', targetId: LOT_ID, displayName: LOT_NO },
              lotId: LOT_ID,
              lotNo: LOT_NO,
              issueSeq: 1,
              issuedBy: 1001,
              issuedByName: '합성 작업자',
              issuedAt: '2026-09-08T09:00:00+09:00',
              printOutcome: 'SUCCEEDED',
            },
          ],
          page: { page: 1, size: 100, total: 1 },
        }),
    };
    const user = userEvent.setup();
    renderScreen(writes, [legacyIssue]);

    expect(await screen.findByText(t.flow.output.legacyMismatch)).toBeVisible();
    expect(screen.getByRole('button', { name: t.flow.output.issue })).toBeDisabled();
    expect(screen.queryByText(/관리자에게 알려 주세요/u)).not.toBeInTheDocument();
    const scan = screen.getByLabelText(t.flow.scan.label);
    expect(scan).toBeDisabled();
    await user.type(scan, LOT_NO);

    expect(writes.some((request) => pathOf(request) === '/production/production-results')).toBe(
      false,
    );
    expect(writes.some((request) => pathOf(request).endsWith(':complete'))).toBe(false);
  });

  describe('실적을 취소해 양품이 0 인 LOT', () => {
    const issuedLabel = {
      documentIssueLogId: 44001,
      documentTypeCode: 'PRODUCTION_LOT_LABEL',
      target: { targetTypeCode: 'LOT', targetId: LOT_ID, displayName: LOT_NO },
      lotId: LOT_ID,
      lotNo: LOT_NO,
      issueSeq: 1,
      issuedBy: 1001,
      issuedByName: '합성 작업자',
      issuedAt: '2026-09-08T09:00:00+09:00',
      printOutcome: 'SUCCEEDED',
    };
    const savedRow = {
      productionResultId: 5003,
      productionResultNo: 'PR-SYN-5003',
      workOrderId: WORK_ORDER_ID,
      resultSequence: 1,
      goodQty: 12,
      defectQty: 0,
      holdQty: 0,
      scrapQty: 0,
      reworkQty: 0,
      uomId: 1,
      resultSourceCode: 'MANUAL',
      occurredAt: '2026-12-03T08:00:00+07:00',
      workerId: 1,
      statusCode: 'RECORDED',
      defects: [],
      lotAllocations: [{ lotId: LOT_ID, lotNo: LOT_NO, allocatedQty: 12 }],
    };
    const cancelRow = {
      ...savedRow,
      productionResultId: 5004,
      resultSequence: 2,
      correctsProductionResultId: 5003,
      cancelled: true,
      goodQty: 0,
      lotAllocations: [{ lotId: LOT_ID, lotNo: LOT_NO, allocatedQty: 0 }],
    };
    const issueWrites = (writes: Request[]): Request[] =>
      writes.filter(
        (request) => request.method === 'POST' && pathOf(request) === '/app/document-issues',
      );

    it('라벨 이력이 있어도 막지 않고 실적을 다시 받아 재발행 사유로 라벨을 새로 발행한다', async () => {
      const writes: Request[] = [];
      const user = userEvent.setup();
      renderScreen(writes, [
        {
          match: (request) =>
            request.method === 'GET' && pathOf(request) === '/app/document-issues',
          respond: () =>
            jsonResponse({ items: [issuedLabel], page: { page: 1, size: 100, total: 1 } }),
        },
        {
          match: (request) =>
            request.method === 'GET' && pathOf(request) === '/production/production-results',
          respond: () =>
            jsonResponse({ items: [cancelRow], page: { page: 1, size: 200, total: 1 } }),
        },
      ]);

      const output = await findOutput();
      await waitFor(() => expect(output).toBeEnabled());
      expect(screen.queryByText(t.flow.output.legacyMismatch)).not.toBeInTheDocument();
      await user.click(output);

      await waitFor(() => expect(issueWrites(writes)).toHaveLength(1));
      const [issue] = issueWrites(writes);
      expect(await issue?.json()).toMatchObject({
        documentTypeCode: 'PRODUCTION_LOT_LABEL',
        reissueReasonCode: 'RESULT_CORRECTION',
      });
      await waitFor(() => expect(screen.getByLabelText(t.flow.scan.label)).toBeEnabled());
    });

    it('실적이 하나도 없는 LOT 의 라벨 이력은 그대로 막는다', async () => {
      const writes: Request[] = [];
      renderScreen(writes, [
        {
          match: (request) =>
            request.method === 'GET' && pathOf(request) === '/app/document-issues',
          respond: () =>
            jsonResponse({ items: [issuedLabel], page: { page: 1, size: 100, total: 1 } }),
        },
        {
          match: (request) =>
            request.method === 'GET' && pathOf(request) === '/production/production-results',
          respond: () => jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } }),
        },
      ]);

      expect(await screen.findByText(t.flow.output.legacyMismatch)).toBeVisible();
      expect(screen.getByRole('button', { name: t.flow.output.issue })).toBeDisabled();
    });

    it('스캔 단계에서 실적을 취소하면 실적 입력으로 돌아가 다시 저장할 수 있다', async () => {
      const writes: Request[] = [];
      const user = userEvent.setup();
      const isSaved = (): boolean =>
        writes.some(
          (write) => write.method === 'POST' && pathOf(write) === '/production/production-results',
        );
      const isCancelled = (): boolean => writes.some((write) => pathOf(write).endsWith(':cancel'));
      renderScreen(writes, [
        {
          match: (request) =>
            request.method === 'GET' && pathOf(request) === '/app/document-issues',
          respond: () => {
            const items = issueWrites(writes).length > 0 ? [issuedLabel] : [];
            return jsonResponse({ items, page: { page: 1, size: 100, total: items.length } });
          },
        },
        {
          match: (request) =>
            request.method === 'GET' && pathOf(request) === '/production/production-results',
          respond: () => {
            const items = isCancelled() ? [cancelRow] : isSaved() ? [savedRow] : [];
            return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
          },
        },
        {
          match: (request) =>
            request.method === 'GET' && pathOf(request) === `/trace/lots/${String(LOT_ID)}`,
          respond: () =>
            jsonResponse(
              {
                lot: {
                  lotId: LOT_ID,
                  lotNo: LOT_NO,
                  ...(isSaved() ? { progress: { goodQty: isCancelled() ? 0 : 12 } } : {}),
                },
                externalReferences: [],
              },
              { headers: { ETag: LOT_ETAG } },
            ),
        },
        {
          match: (request) =>
            pathOf(request) === '/mdm/code-values' &&
            new URL(request.url).searchParams.get('codeGroupCode') ===
              'PRODUCTION_RESULT_CORRECT_REASON',
          respond: () =>
            jsonResponse({
              items: [
                { code: 'DUPLICATE_ENTRY', codeName: '중복 입력', displayOrder: 1, isActive: true },
              ],
              page: { page: 1, size: 100, total: 1 },
            }),
        },
        {
          match: (request) => request.method === 'POST' && pathOf(request).endsWith(':cancel'),
          respond: (request) => {
            writes.push(request.clone());
            return jsonResponse(cancelRow, { status: 201 });
          },
        },
      ]);

      const output = await findOutput();
      await waitFor(() => expect(output).toBeEnabled());
      await user.click(output);
      await waitFor(() => expect(screen.getByLabelText(t.flow.scan.label)).toBeEnabled());

      const c = t.flow.correction;
      await user.click(within(actionBarNow()).getByRole('button', { name: c.button }));
      const pick = await screen.findByRole('dialog', { name: c.title('WO-SYN-001') });
      await user.click(await within(pick).findByRole('radio', { name: c.pick(1) }));
      await user.click(within(pick).getByRole('button', { name: c.cancelResult.button }));
      const cancel = await screen.findByRole('dialog', { name: c.title('WO-SYN-001') });
      await user.click(
        await within(cancel).findByRole('combobox', { name: new RegExp(c.cancelResult.reason) }),
      );
      await user.click(await screen.findByRole('option', { name: '중복 입력' }));
      await user.click(within(cancel).getByRole('button', { name: c.cancelResult.submit }));
      const done = await screen.findByRole('dialog', { name: c.title('WO-SYN-001') });
      await within(done).findByText(c.cancelResult.done);
      await user.click(within(done).getByRole('button', { name: c.close }));

      const again = await findOutput();
      await waitFor(() => expect(again).toBeEnabled());
      expect(screen.queryByText(t.flow.output.legacyMismatch)).not.toBeInTheDocument();
      await user.click(again);

      await waitFor(() => expect(issueWrites(writes)).toHaveLength(2));
      expect(await issueWrites(writes)[1]?.json()).toMatchObject({
        reissueReasonCode: 'RESULT_CORRECTION',
      });
    });
  });

  it('구 라벨 이력과 대기 실적이 함께 있으면 서버 적용 뒤 기존 이력만 재인쇄한다', async () => {
    const writes: Request[] = [];
    globalThis.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        {
          idempotencyKey: 'legacy-result-key',
          workerNo: '100029',
          body: {
            workOrderId: WORK_ORDER_ID,
            goodQty: 12,
            uomId: 1,
            occurredAt: '2026-09-08T09:00:00+09:00',
            lotAllocations: [{ lotId: LOT_ID, allocatedQty: 12 }],
          },
        },
      ]),
    );
    const legacyIssue: StubRoute = {
      match: (request) => request.method === 'GET' && pathOf(request) === '/app/document-issues',
      respond: () =>
        jsonResponse({
          items: [
            {
              documentIssueLogId: 44001,
              documentTypeCode: 'PRODUCTION_LOT_LABEL',
              target: { targetTypeCode: 'LOT', targetId: LOT_ID, displayName: LOT_NO },
              lotId: LOT_ID,
              lotNo: LOT_NO,
              issueSeq: 1,
              issuedBy: 1001,
              issuedByName: '합성 작업자',
              issuedAt: '2026-09-08T09:00:00+09:00',
              printOutcome: 'SUCCEEDED',
            },
          ],
          page: { page: 1, size: 100, total: 1 },
        }),
    };
    renderScreen(writes, [legacyIssue]);

    await waitFor(() => {
      expect(
        writes.filter((request) => pathOf(request) === '/app/document-issues/44001:report-print'),
      ).toHaveLength(1);
    });
    await waitFor(() => {
      expect(screen.getByLabelText(t.flow.scan.label)).toBeEnabled();
    });
    expect(
      writes.filter((request) => pathOf(request) === '/production/production-results'),
    ).toHaveLength(1);
    expect(
      writes.filter(
        (request) => request.method === 'POST' && pathOf(request) === '/app/document-issues',
      ),
    ).toHaveLength(0);
  });

  it('다른 라벨을 스캔하면 안내를 남기고 칸을 비워, 이어서 맞는 라벨을 스캔하면 마감한다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes);
    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);
    const scan = await screen.findByLabelText(t.flow.scan.label);
    await waitFor(() => expect(scan).toBeEnabled());

    await user.type(scan, 'LOT-OTHER-9{Enter}');
    expect(scan).toHaveValue('');
    expect(screen.getByText(t.flow.scan.mismatch(LOT_NO))).toBeInTheDocument();

    await user.type(scan, `${LOT_NO}{Enter}`);
    await waitFor(() =>
      expect(writes.filter((write) => pathOf(write).endsWith(':complete'))).toHaveLength(1),
    );
  });

  describe('라벨까지 출력한 LOT 을 다시 열 때', () => {
    const printedIssue: StubRoute = {
      match: (request) => request.method === 'GET' && pathOf(request) === '/app/document-issues',
      respond: () =>
        jsonResponse({
          items: [
            {
              documentIssueLogId: 44001,
              documentTypeCode: 'PRODUCTION_LOT_LABEL',
              target: { targetTypeCode: 'LOT', targetId: LOT_ID, displayName: LOT_NO },
              lotId: LOT_ID,
              lotNo: LOT_NO,
              issueSeq: 1,
              issuedBy: 1001,
              issuedByName: '합성 작업자',
              issuedAt: '2026-09-08T09:00:00+09:00',
              printOutcome: 'SUCCEEDED',
            },
          ],
          page: { page: 1, size: 100, total: 1 },
        }),
    };
    const appliedDetail = (): Response =>
      jsonResponse(
        {
          lot: { lotId: LOT_ID, lotNo: LOT_NO, progress: { goodQty: 12, varianceQty: 0 } },
          externalReferences: [],
        },
        { headers: { ETag: LOT_ETAG } },
      );
    const isDetail = (request: Request): boolean =>
      pathOf(request) === `/trace/lots/${String(LOT_ID)}`;

    it('발행 이력이 LOT 상세보다 먼저 닿아도 스캔으로 마감한다', async () => {
      const writes: Request[] = [];
      let releaseDetail = (): void => {};
      const detailArrived = new Promise<void>((resolve) => {
        releaseDetail = resolve;
      });
      const user = userEvent.setup();
      renderScreen(writes, [
        printedIssue,
        {
          match: isDetail,
          respond: async () => {
            await detailArrived;
            return appliedDetail();
          },
        },
      ]);

      expect(await screen.findByLabelText(t.flow.scan.label)).toBeDisabled();
      expect(screen.queryByText(t.flow.output.legacyMismatch)).not.toBeInTheDocument();
      releaseDetail();

      const scan = screen.getByLabelText(t.flow.scan.label);
      await waitFor(() => expect(scan).toBeEnabled());
      await user.type(scan, LOT_NO);
      await waitFor(() =>
        expect(writes.filter((write) => pathOf(write).endsWith(':complete'))).toHaveLength(1),
      );
    });

    it('LOT 상세를 받지 못하면 실패와 다시 시도를 보이고, 다시 받으면 스캔이 열린다', async () => {
      let isBroken = true;
      const user = userEvent.setup();
      renderScreen(
        [],
        [
          printedIssue,
          {
            match: isDetail,
            respond: () => (isBroken ? jsonResponse({}, { status: 500 }) : appliedDetail()),
          },
        ],
      );

      expect(await screen.findByText(t.flow.currentLot.loadFailed)).toBeVisible();
      isBroken = false;
      await user.click(screen.getByRole('button', { name: t.flow.retry }));
      await waitFor(() => expect(screen.getByLabelText(t.flow.scan.label)).toBeEnabled());
    });
  });

  it('인쇄가 끝나면 스캔이 열리고 라벨을 읽는 즉시 LOT 마감이 나간다', async () => {
    const writes: Request[] = [];
    let attempts = 0;
    const completeRoute: StubRoute = {
      match: (request) => pathOf(request) === `/trace/lots/${String(LOT_ID)}:complete`,
      respond: (request) => {
        writes.push(request.clone());
        attempts += 1;

        return jsonResponse({
          lotId: LOT_ID,
          lotNo: LOT_NO,
          completedAt: new Date().toISOString(),
        });
      },
    };
    const user = userEvent.setup();
    renderScreen(writes, [completeRoute]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    const scan = await screen.findByLabelText(t.flow.scan.label);
    await waitFor(() => expect(scan).toBeEnabled());
    await user.type(scan, LOT_NO);

    await waitFor(() => {
      expect(attempts).toBe(1);
    });
    const complete = writes.find((request) => pathOf(request).endsWith(':complete'));
    expect(complete?.headers.get('If-Match')).not.toBeNull();
  });

  it('LOT별 현황은 No. 와 LOT 마다 기준 · 양품 · 불량 · 상태 · 입력 일시, 합계를 보인다', async () => {
    const lotOf = (lotId: number, extra: Record<string, unknown>) => ({
      lotId,
      lotNo: `LOT-R-${String(lotId)}`,
      itemId: 101,
      lotTypeCode: 'PRODUCTION',
      plantId: 1,
      initialQty: 12,
      uomId: 1,
      sourceTypeCode: 'WORK_ORDER',
      sourceId: WORK_ORDER_ID,
      statusCode: 'NORMAL',
      completedAt: null,
      ...extra,
    });
    const resultOf = (id: number, lotId: number | null, good: number, defect: number) => ({
      productionResultId: id,
      productionResultNo: `R-${String(id)}`,
      workOrderId: WORK_ORDER_ID,
      resultSequence: id,
      goodQty: good,
      defectQty: defect,
      holdQty: 0,
      scrapQty: 0,
      reworkQty: 0,
      uomId: 1,
      resultSourceCode: 'MANUAL',
      occurredAt: '2026-12-09T08:00:00+07:00',
      workerId: 1,
      statusCode: 'CONFIRMED',
      lotAllocations: lotId === null ? [] : [{ lotId, lotNo: 'x', allocatedQty: good }],
      defects:
        defect === 0
          ? []
          : [
              {
                defectRecordId: id,
                defectCodeId: 11,
                defectCode: 'A01',
                defectName: '긁힘',
                qty: defect,
              },
            ],
    });
    renderScreen(
      [],
      [
        {
          match: (request) =>
            pathOf(request) === '/trace/lots' &&
            new URL(request.url).searchParams.get('size') === '200',
          respond: () =>
            jsonResponse({
              items: [
                lotOf(LOT_ID + 1, { lifecycleStatusCode: 'WAITING' }),
                lotOf(LOT_ID, { lifecycleStatusCode: 'ACTIVE' }),
                lotOf(LOT_ID - 1, {
                  lifecycleStatusCode: 'ACTIVE',
                  completedAt: '2026-12-09T07:00:00+07:00',
                }),
              ],
              page: { page: 1, size: 200, total: 3 },
            }),
        },
        {
          match: (request) =>
            request.method === 'GET' && pathOf(request) === '/production/production-results',
          respond: () =>
            jsonResponse({
              items: [resultOf(1, LOT_ID - 1, 12, 2), resultOf(2, null, 0, 3)],
              page: { page: 1, size: 200, total: 2 },
            }),
        },
      ],
    );

    const rounds = await screen.findByRole('region', { name: t.flow.rounds.title });
    expect(await within(rounds).findByText(t.flow.rounds.progress(1, 3))).toBeInTheDocument();
    const rows = () =>
      within(within(rounds).getAllByRole('table')[0] as HTMLElement)
        .getAllByRole('row')
        .slice(1, 4)
        .map((row) =>
          within(row)
            .getAllByRole('cell')
            .map((cell) => cell.textContent),
        );
    await waitFor(() =>
      expect(rows()).toEqual([
        ['1', '12', '12', '2', t.flow.rounds.states.done, '26.12.09 08:00'],
        ['2', '12', '0', '0', t.flow.rounds.states.current, '-'],
        ['3', '12', '-', '-', t.flow.rounds.states.waiting, '-'],
      ]),
    );
    expect(within(rounds).getAllByRole('row')[2]).toHaveAttribute('aria-current', 'step');
    expect(
      within(rounds).getByRole('rowheader', { name: t.flow.rounds.unassigned }).closest('tr'),
    ).toHaveTextContent('3');
    expect(
      within(rounds).getByRole('rowheader', { name: t.flow.rounds.total }).closest('tr'),
    ).toHaveTextContent(/36\s*12\s*5/u);
  });

  it('인식표 부족분 1001장은 1000장과 1장 발번으로 나눠 연속 처리한다', async () => {
    const writes: Request[] = [];
    const createdSerials: Array<{
      serialNumberId: number;
      serialNo: string;
      itemId: number;
      lotId: number;
      statusCode: string;
    }> = [];
    const extraRoutes: StubRoute[] = [
      {
        match: (request) => pathOf(request) === '/trace/lots',
        respond: (request) => {
          const url = new URL(request.url);
          if (url.searchParams.get('completed') === 'true') {
            return jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } });
          }

          return jsonResponse({
            items: [
              {
                lotId: LOT_ID,
                lotNo: LOT_NO,
                itemId: 101,
                lotTypeCode: 'PRODUCTION',
                plantId: 1,
                initialQty: 1001,
                uomId: 1,
                sourceTypeCode: 'WORK_ORDER',
                sourceId: WORK_ORDER_ID,
                statusCode: 'NORMAL',
                workOrderSequenceNo: 1,
                workOrderLotCount: 1,
                progress: { goodQty: 0, varianceQty: -1001 },
              },
            ],
            page: { page: 1, size: 20, total: 1 },
          });
        },
      },
      {
        match: (request) => pathOf(request) === '/mdm/items/101',
        respond: () =>
          jsonResponse({
            item: {
              itemId: 101,
              itemCode: 'ITEM-SYN-01',
              itemName: '합성 품목',
              itemTypeCode: 'FINISHED',
              baseUomId: 1,
              lotControlled: true,
              serialControlTypeCode: 'EACH',
              inspectionRequired: false,
              fifoPolicyCode: 'FIFO',
              negativeStockAllowed: false,
              isActive: true,
            },
          }),
      },
      {
        match: (request) => request.method === 'GET' && pathOf(request) === '/trace/serial-numbers',
        respond: (request) => {
          const page = Number(new URL(request.url).searchParams.get('page'));
          const start = (page - 1) * 1000;

          return jsonResponse({
            items: createdSerials.slice(start, start + 1000),
            page: { page, size: 1000, total: createdSerials.length },
          });
        },
      },
      {
        match: (request) =>
          request.method === 'POST' && pathOf(request) === '/trace/serial-numbers',
        respond: (request) => {
          writes.push(request.clone());
          const quantity = createdSerials.length === 0 ? 1000 : 1;
          const firstId = createdSerials.length + 1;
          const items = Array.from({ length: quantity }, (_, index) => ({
            serialNumberId: firstId + index,
            serialNo: `SN-${String(firstId + index)}`,
            itemId: 101,
            lotId: LOT_ID,
            statusCode: 'ACTIVE',
          }));
          createdSerials.push(...items);

          return jsonResponse({ items, issuedCount: quantity }, { status: 201 });
        },
      },
      {
        match: (request) => pathOf(request) === '/app/document-issues/summary',
        respond: (request) => {
          const ids = (new URL(request.url).searchParams.get('targetIds') ?? '')
            .split(',')
            .filter(Boolean)
            .map(Number);
          return jsonResponse({
            items: ids.map((targetId) => ({
              targetTypeCode: 'SERIAL_NUMBER',
              targetId,
              issueCount: 1,
              lastPrintOutcome: 'SUCCEEDED',
            })),
          });
        },
      },
    ];
    renderScreen(writes, extraRoutes);

    expect(await screen.findByText(t.flow.tag.title)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: t.flow.tag.issueMissing(1001) }),
    ).not.toBeInTheDocument();
    expect(writes.some((request) => pathOf(request) === '/trace/serial-numbers')).toBe(false);
  });

  it('개체만 생성된 중간 상태는 인식표 발행 기록만 복구하고 개체를 다시 만들지 않는다', async () => {
    const writes: Request[] = [];
    let summaryReads = 0;
    const serials = [
      { serialNumberId: 31, serialNo: 'SN-31', itemId: 101, lotId: LOT_ID, statusCode: 'ACTIVE' },
      { serialNumberId: 32, serialNo: 'SN-32', itemId: 101, lotId: LOT_ID, statusCode: 'ACTIVE' },
    ];
    const extraRoutes: StubRoute[] = [
      {
        match: (request) => pathOf(request) === '/mdm/items/101',
        respond: () =>
          jsonResponse({
            item: {
              itemId: 101,
              itemCode: 'ITEM-SYN-01',
              itemName: '합성 품목',
              itemTypeCode: 'FINISHED',
              baseUomId: 1,
              lotControlled: true,
              serialControlTypeCode: 'EACH',
              inspectionRequired: false,
              fifoPolicyCode: 'FIFO',
              negativeStockAllowed: false,
              isActive: true,
            },
          }),
      },
      {
        match: (request) => request.method === 'GET' && pathOf(request) === '/trace/serial-numbers',
        respond: () => jsonResponse({ items: serials, page: { page: 1, size: 1000, total: 2 } }),
      },
      {
        match: (request) => pathOf(request) === '/app/printers',
        respond: (request) => {
          const documentType = new URL(request.url).searchParams.get('documentTypeCode');
          return jsonResponse({
            items: [
              {
                printerName: documentType === 'IDENTIFICATION_TAG' ? 'tag-printer' : 'lot-printer',
                displayName: '합성 프린터',
                status: 'READY',
                isDefault: true,
              },
            ],
          });
        },
      },
      {
        match: (request) => pathOf(request) === '/app/document-issues/summary',
        respond: () => {
          summaryReads += 1;
          return jsonResponse({
            items: [
              {
                targetTypeCode: 'SERIAL_NUMBER',
                targetId: 31,
                issueCount: 1,
                lastPrintOutcome: 'FAILED',
              },
              {
                targetTypeCode: 'SERIAL_NUMBER',
                targetId: 32,
                issueCount: 0,
                lastPrintOutcome: null,
              },
            ],
          });
        },
      },
    ];
    renderScreen(writes, extraRoutes);

    expect(await screen.findByText(t.flow.tag.printIncomplete(1))).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.flow.tag.reissue })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: t.flow.tag.restoreDocuments(1) }),
    ).not.toBeInTheDocument();
    expect(writes.some((request) => pathOf(request) === '/app/document-issues')).toBe(false);
    expect(writes.some((request) => pathOf(request) === '/trace/serial-numbers')).toBe(false);
  });
});

describe('ProductionFlowScreen — 잔여수량 초과', () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
    Object.defineProperty(window, 'pop', {
      configurable: true,
      value: { rendition: { save: vi.fn().mockResolvedValue('/tmp/lot.prn') } },
    });
  });

  afterEach(() => {
    globalThis.localStorage.clear();
    Reflect.deleteProperty(window, 'pop');
  });

  const workOrderWith = (progress: Record<string, number> | undefined): StubRoute => ({
    match: (request) => pathOf(request) === `/production/work-orders/${String(WORK_ORDER_ID)}`,
    respond: () =>
      jsonResponse({
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'WO-SYN-001',
        productionOrderId: 1,
        productionOrderNo: 'ERP-SYN-001',
        productionPlanId: 1,
        routingOperationId: 1,
        itemId: 101,
        itemCode: 'ITEM-SYN-01',
        orderQty: 12,
        uomId: 1,
        workOrderTypeCode: 'NORMAL',
        statusCode: 'IN_PROGRESS',
        priorityNo: 1,
        ...(progress === undefined ? {} : { progress }),
      }),
  });

  const savedCount = (writes: Request[]): number =>
    writes.filter((request) => pathOf(request) === '/production/production-results').length;

  it('지시 수량만큼 저장한 뒤에는 초과가 아니라 「계획 수량 달성」을 말한다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    const progressAfterSave: StubRoute = {
      ...workOrderWith(undefined),
      respond: () => {
        const saved = savedCount(writes) > 0;
        return jsonResponse({
          workOrderId: WORK_ORDER_ID,
          workOrderNo: 'WO-SYN-001',
          productionPlanId: 1,
          routingOperationId: 1,
          itemId: 101,
          itemCode: 'ITEM-SYN-01',
          orderQty: 12,
          uomId: 1,
          workOrderTypeCode: 'NORMAL',
          statusCode: 'IN_PROGRESS',
          priorityNo: 1,
          progress: saved
            ? { goodQty: 12, varianceQty: 0, achievementRate: 1, completionJudgmentCode: 'NORMAL' }
            : { goodQty: 0, varianceQty: 12, achievementRate: 0, completionJudgmentCode: 'UNDER' },
        });
      },
    };
    renderScreen(writes, [progressAfterSave]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    expect(screen.queryByText(t.overrun.achieved)).toBeNull();
    await user.click(output);

    expect(await screen.findByText(t.overrun.achieved)).toBeInTheDocument();
    expect(screen.queryByText(t.overrun.noticeNoRemaining)).toBeNull();
  });

  it('실적 응답에 실린 작업지시 진척으로 다시 읽기를 기다리지 않고 달성을 말한다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    const underWorkOrder = {
      workOrderId: WORK_ORDER_ID,
      workOrderNo: 'WO-SYN-001',
      productionPlanId: 1,
      routingOperationId: 1,
      itemId: 101,
      itemCode: 'ITEM-SYN-01',
      orderQty: 12,
      uomId: 1,
      workOrderTypeCode: 'NORMAL',
      statusCode: 'IN_PROGRESS',
      priorityNo: 1,
      progress: {
        goodQty: 0,
        varianceQty: 12,
        achievementRate: 0,
        completionJudgmentCode: 'UNDER',
      },
    };
    const slowAfterSave: StubRoute = {
      ...workOrderWith(undefined),
      respond: () =>
        savedCount(writes) > 0
          ? new Promise<Response>(() => undefined)
          : jsonResponse(underWorkOrder),
    };
    const saveWithProgress: StubRoute = {
      match: (request) =>
        request.method === 'POST' && pathOf(request) === '/production/production-results',
      respond: (request) => {
        writes.push(request.clone());

        return jsonResponse(
          {
            productionResultId: 501,
            workOrderId: WORK_ORDER_ID,
            workOrderProgress: {
              goodQty: 12,
              varianceQty: 0,
              achievementRate: 1,
              completionJudgmentCode: 'NORMAL',
            },
          },
          { status: 201 },
        );
      },
    };
    renderScreen(writes, [slowAfterSave, saveWithProgress]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    expect(screen.queryByText(t.overrun.achieved)).toBeNull();
    await user.click(output);

    expect(await screen.findByText(t.overrun.achieved)).toBeInTheDocument();
    expect(savedCount(writes)).toBe(1);
  });

  it('계획을 달성하고 LOT이 남으면 마감이 주 동작이고, 잠긴 라벨 출력의 사유를 「남은 일」이 말한다', async () => {
    const achieved: StubRoute = {
      match: (request) => pathOf(request) === `/production/work-orders/${String(WORK_ORDER_ID)}`,
      respond: () =>
        jsonResponse({
          workOrderId: WORK_ORDER_ID,
          workOrderNo: 'WO-SYN-001',
          productionPlanId: 1,
          routingOperationId: 1,
          itemId: 101,
          itemCode: 'ITEM-SYN-01',
          orderQty: 12,
          uomId: 1,
          workOrderTypeCode: 'NORMAL',
          statusCode: 'IN_PROGRESS',
          priorityNo: 1,
          progress: {
            goodQty: 12,
            varianceQty: 0,
            achievementRate: 1,
            completionJudgmentCode: 'NORMAL',
          },
        }),
    };
    const noPrinters: StubRoute = {
      match: (request) => pathOf(request) === '/app/printers',
      respond: () => jsonResponse({ items: [] }),
    };
    const canClose: StubRoute = {
      match: (request) => pathOf(request) === '/mdm/terminals/10/processes',
      respond: () =>
        jsonResponse({
          items: [
            {
              processId: 20,
              canInputResult: true,
              canPrintLabel: true,
              canCompleteWork: true,
              canCloseWorkOrder: true,
            },
          ],
        }),
    };
    renderScreen([], [achieved, noPrinters, canClose]);

    const close = await screen.findByRole('button', { name: t.flow.woClose.button });
    await waitFor(() => expect(close).toBeEnabled());
    expect(await screen.findByText(t.flow.work.planReached)).toBeInTheDocument();
    const output = await findOutput();
    expect(output).toBeDisabled();
    expect(screen.getAllByTitle(t.flow.work.printerNone)).toHaveLength(1);
    expect(screen.queryByText(t.flow.work.printerNone)).not.toBeInTheDocument();
    expect(output).not.toHaveAccessibleDescription();
  });

  it('LOT 라벨 프린터가 없으면 실적 [확인]이 잠기고 남은 일이 프린터 연결을 말한다', async () => {
    renderScreen(
      [],
      [
        {
          match: (request) => pathOf(request) === '/app/printers',
          respond: () => jsonResponse({ items: [] }),
        },
      ],
    );

    const output = await findOutput();
    await waitFor(() => expect(output).toHaveAccessibleDescription(t.flow.next.printer));
    expect(output).toBeDisabled();
  });

  it('저장 뒤 판정이 초과면 「초과 달성 n」 칩으로 말하고 초과 안내는 내지 않는다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    const progressAfterSave: StubRoute = {
      ...workOrderWith(undefined),
      respond: () =>
        jsonResponse({
          workOrderId: WORK_ORDER_ID,
          workOrderNo: 'WO-SYN-001',
          productionPlanId: 1,
          routingOperationId: 1,
          itemId: 101,
          itemCode: 'ITEM-SYN-01',
          orderQty: 10,
          uomId: 1,
          workOrderTypeCode: 'NORMAL',
          statusCode: 'IN_PROGRESS',
          priorityNo: 1,
          progress:
            savedCount(writes) > 0
              ? {
                  goodQty: 12,
                  varianceQty: -2,
                  achievementRate: 1.2,
                  completionJudgmentCode: 'OVER',
                }
              : {
                  goodQty: 0,
                  varianceQty: 10,
                  achievementRate: 0,
                  completionJudgmentCode: 'UNDER',
                },
        }),
    };
    renderScreen(writes, [progressAfterSave]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    expect(await screen.findByText(t.overrun.achievedOver('2 EA'))).toBeInTheDocument();
    expect(screen.queryByText(t.overrun.noticeNoRemaining)).toBeNull();
    expect(screen.queryByText(/초과 생산도 등록할 수 있습니다/u)).toBeNull();
  });

  it('잔여를 넘으면 수량 칸 아래에서 말하고, 저장은 그대로 나간다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [workOrderWith({ goodQty: 10, varianceQty: 2 })]);

    expect(await screen.findByText(t.overrun.notice('10 EA', '2 EA'))).toBeInTheDocument();

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    await waitFor(() => {
      expect(screen.getByLabelText(t.flow.scan.label)).toBeEnabled();
    });

    expect(savedCount(writes)).toBe(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  const resultCheck = (
    seen: URL[],
    body: {
      orderQty: number;
      goodQty: number;
      projectedGoodQty: number;
      overQty: number;
      wipReconcile?: {
        wipInputQty: number;
        producedQty: number;
        projectedProducedQty: number;
        shortageQty: number;
      } | null;
      materialShortage?: { items: MaterialShortageRow[] } | null;
    },
  ): StubRoute => ({
    match: (request) =>
      pathOf(request) === `/production/work-orders/${String(WORK_ORDER_ID)}/result-check`,
    respond: (request) => {
      seen.push(new URL(request.url));
      return jsonResponse({
        wipReconcile: null,
        ...body,
        completionJudgmentCode: body.overQty > 0 ? 'OVER' : 'NORMAL',
      });
    },
  });

  it('저장 전 확인이 지시 수량 초과를 알리면 묻고, [취소]면 저장하지 않고 [저장]이면 저장한다', async () => {
    const writes: Request[] = [];
    const seen: URL[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [
      resultCheck(seen, { orderQty: 12, goodQty: 10, projectedGoodQty: 22, overQty: 10 }),
    ]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    const ask = await screen.findByRole('dialog', { name: t.flow.overCheck.title });
    expect(ask).toHaveTextContent(t.flow.overCheck.lead('12 EA', '22 EA', '10 EA'));
    expect(seen[0]?.searchParams.get('goodQty')).toBe('12');
    expect(seen[0]?.searchParams.has('productionResultId')).toBe(false);
    // 실적 저장 확인은 작업 시작용 판정(purpose=START)을 쓰지 않는다 — 반제품도 투입량까지만 등록(#2693).
    expect(seen[0]?.searchParams.has('purpose')).toBe(false);

    await user.click(within(ask).getByRole('button', { name: t.flow.overCheck.cancel }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.flow.overCheck.title })).toBeNull();
    });
    expect(savedCount(writes)).toBe(0);

    await user.click(outputNow());
    const again = await screen.findByRole('dialog', { name: t.flow.overCheck.title });
    await user.click(within(again).getByRole('button', { name: t.flow.overCheck.save }));

    await waitFor(() => expect(savedCount(writes)).toBe(1));
  });

  it('반제품이 모자라면 막는 창만 띄우고 저장하지 않으며, [확인] 뒤에도 입력은 남는다', async () => {
    const writes: Request[] = [];
    const seen: URL[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [
      resultCheck(seen, {
        orderQty: 12,
        goodQty: 0,
        projectedGoodQty: 12,
        overQty: 0,
        wipReconcile: { wipInputQty: 5, producedQty: 0, projectedProducedQty: 12, shortageQty: 7 },
      }),
    ]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    const notice = await screen.findByRole('dialog', { name: t.flow.wipShortageCheck.title });
    expect(notice).toHaveTextContent(t.flow.wipShortageCheck.lead('5 EA', '12 EA', '7 EA'));
    expect(seen[0]?.searchParams.has('defectQty')).toBe(false);
    expect(within(notice).getAllByRole('button')).toHaveLength(1);

    await user.click(within(notice).getByRole('button', { name: t.flow.wipShortageCheck.ok }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.flow.wipShortageCheck.title })).toBeNull();
    });
    expect(savedCount(writes)).toBe(0);
    expect(outputNow()).toBeEnabled();
  });

  it('반제품 부족과 지시 초과가 함께면 막는 창만 띄운다', async () => {
    const writes: Request[] = [];
    const seen: URL[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [
      resultCheck(seen, {
        orderQty: 12,
        goodQty: 10,
        projectedGoodQty: 22,
        overQty: 10,
        wipReconcile: {
          wipInputQty: 15,
          producedQty: 10,
          projectedProducedQty: 22,
          shortageQty: 7,
        },
      }),
    ]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    expect(
      await screen.findByRole('dialog', { name: t.flow.wipShortageCheck.title }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: t.flow.overCheck.title })).toBeNull();
    expect(savedCount(writes)).toBe(0);
  });

  const SCREW: MaterialShortageRow = {
    itemId: 901,
    itemCode: 'SCR-01',
    itemName: '나사',
    uomId: 1,
    uomCode: 'EA',
    requiredQty: 48,
    heldQty: 40,
    shortageQty: 8,
  };
  const canInputRoute: StubRoute = {
    match: (request) => pathOf(request) === '/mdm/terminals/10/processes',
    respond: () =>
      jsonResponse({
        items: [
          {
            processId: 20,
            canInputResult: true,
            canPrintLabel: true,
            canCompleteWork: true,
            canInputMaterial: true,
          },
        ],
      }),
  };
  const noOver = { orderQty: 12, goodQty: 0, projectedGoodQty: 12, overQty: 0 };

  it('자재가 모자라면 자재 부족 창에 품목마다 필요 · 보유 · 부족을 보이고 저장하지 않는다', async () => {
    const writes: Request[] = [];
    const seen: URL[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [resultCheck(seen, { ...noOver, materialShortage: { items: [SCREW] } })]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    const notice = await screen.findByRole('dialog', { name: t.flow.materialShortageCheck.title });
    expect(notice).toHaveTextContent(t.flow.materialShortageCheck.lead);
    const row = within(notice).getByRole('row', { name: /SCR-01/u });
    expect(row).toHaveTextContent('나사');
    expect(row).toHaveTextContent('48 EA');
    expect(row).toHaveTextContent('40 EA');
    expect(row).toHaveTextContent('8 EA');
    expect(
      within(notice).queryByRole('button', { name: t.flow.materialShortageCheck.goInput }),
    ).toBeNull();

    await user.click(within(notice).getByRole('button', { name: t.flow.materialShortageCheck.ok }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.flow.materialShortageCheck.title })).toBeNull();
    });
    expect(savedCount(writes)).toBe(0);
    expect(outputNow()).toBeEnabled();
  });

  it('자재 투입을 하는 단말이면 [투입 스캔하러 가기]로 자재 투입 화면에 간다', async () => {
    const writes: Request[] = [];
    const seen: URL[] = [];
    const user = userEvent.setup();
    const { router } = renderScreen(
      writes,
      [canInputRoute, resultCheck(seen, { ...noOver, materialShortage: { items: [SCREW] } })],
      { dataRouter: true },
    );

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    const notice = await screen.findByRole('dialog', { name: t.flow.materialShortageCheck.title });
    await user.click(
      await within(notice).findByRole('button', { name: t.flow.materialShortageCheck.goInput }),
    );

    await waitFor(() => expect(router?.state.location.pathname).toBe('/pop/material-input'));
    expect(savedCount(writes)).toBe(0);
  });

  it('반제품과 자재가 함께 모자라면 반제품 창을 먼저 띄운다', async () => {
    const writes: Request[] = [];
    const seen: URL[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [
      resultCheck(seen, {
        ...noOver,
        wipReconcile: { wipInputQty: 5, producedQty: 0, projectedProducedQty: 12, shortageQty: 7 },
        materialShortage: { items: [SCREW] },
      }),
    ]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    expect(
      await screen.findByRole('dialog', { name: t.flow.wipShortageCheck.title }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: t.flow.materialShortageCheck.title })).toBeNull();
    expect(savedCount(writes)).toBe(0);
  });

  it('자재 부족이 빈 목록이면 지금처럼 저장한다', async () => {
    const writes: Request[] = [];
    const seen: URL[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [resultCheck(seen, { ...noOver, materialShortage: { items: [] } })]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    await waitFor(() => expect(savedCount(writes)).toBe(1));
    expect(screen.queryByRole('dialog', { name: t.flow.materialShortageCheck.title })).toBeNull();
  });

  it('반제품 셈이 모자라지 않으면 지금처럼 저장한다', async () => {
    const writes: Request[] = [];
    const seen: URL[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [
      resultCheck(seen, {
        orderQty: 12,
        goodQty: 0,
        projectedGoodQty: 12,
        overQty: 0,
        wipReconcile: { wipInputQty: 12, producedQty: 0, projectedProducedQty: 12, shortageQty: 0 },
      }),
    ]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    await waitFor(() => expect(savedCount(writes)).toBe(1));
    expect(screen.queryByRole('dialog', { name: t.flow.wipShortageCheck.title })).toBeNull();
  });

  it('저장 전 확인이 초과 0 이면 묻지 않고 저장한다', async () => {
    const writes: Request[] = [];
    const seen: URL[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [
      resultCheck(seen, { orderQty: 12, goodQty: 0, projectedGoodQty: 12, overQty: 0 }),
    ]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    await waitFor(() => expect(savedCount(writes)).toBe(1));
    expect(seen).toHaveLength(1);
    expect(screen.queryByRole('dialog', { name: t.flow.overCheck.title })).toBeNull();
  });

  it('저장 전 확인이 실패하면 묻지 않고 저장한다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [
      {
        match: (request) =>
          pathOf(request) === `/production/work-orders/${String(WORK_ORDER_ID)}/result-check`,
        respond: () => Promise.reject(new TypeError('Failed to fetch')),
      },
    ]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    await waitFor(() => expect(savedCount(writes)).toBe(1));
    expect(screen.queryByRole('dialog', { name: t.flow.overCheck.title })).toBeNull();
  });

  it('잔여와 같은 수량에는 아무 말도 하지 않는다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [workOrderWith({ goodQty: 0, varianceQty: 12 })]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());

    expect(screen.queryByText(/초과 달성/u)).not.toBeInTheDocument();

    await user.click(output);
    await waitFor(() => expect(savedCount(writes)).toBe(1));
  });

  it('잔여가 이미 0 아래면 0 으로 세우고, 뺄셈을 보이지 않는다', async () => {
    const writes: Request[] = [];
    renderScreen(writes, [workOrderWith({ goodQty: 16, varianceQty: -4 })]);

    const go = await within(await actionBar()).findByRole('button', { name: CONFIRM });
    await waitFor(() => expect(go).toBeEnabled());

    const progress = await screen.findByRole('progressbar', {
      name: t.flow.work.workOrderProgress,
    });
    expect(progress).toHaveAttribute('aria-valuenow', '12');
    expect(screen.getByText('16 EA')).toBeInTheDocument();
    expect(await screen.findByText(t.overrun.noticeNoRemaining)).toBeInTheDocument();
    expect(screen.queryByText(/-4/u)).not.toBeInTheDocument();
  });

  it('잔여를 받지 못하면 경고하지 않고, 잔량과 W/O 실적 줄을 두지 않는다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [workOrderWith(undefined)]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    expect(screen.queryByText(/잔량 /u)).not.toBeInTheDocument();
    expect(screen.queryByText(t.flow.work.workOrderProgress)).not.toBeInTheDocument();
    expect(screen.queryByText(/초과 달성/u)).not.toBeInTheDocument();

    await user.click(output);
    await waitFor(() => expect(savedCount(writes)).toBe(1));
  });

  it('작업지시 없이 들어오면 하단 바가 작업 지시 목록에서 고르라고 말한다', async () => {
    renderScreen([], [], { route: '/pop/production-result' });

    expect(await screen.findByText(t.flow.next.noWorkOrder)).toBeInTheDocument();
    expect(outputNow()).toBeDisabled();
  });

  it('작업지시를 받고 들어오면 그 안내를 세우지 않는다', async () => {
    renderScreen([]);

    expect(await findOutput()).toBeInTheDocument();

    expect(screen.queryByText(t.flow.next.noWorkOrder)).not.toBeInTheDocument();
  });
});

describe('ProductionFlowScreen · 작업 세션 자동 종료', () => {
  const END_PATH = `/production/work-sessions/${String(WORK_SESSION_ID)}:end`;

  beforeEach(() => {
    globalThis.localStorage.clear();
    Object.defineProperty(window, 'pop', {
      configurable: true,
      value: { rendition: { save: vi.fn().mockResolvedValue('/tmp/lot.prn') } },
    });
  });

  afterEach(() => {
    globalThis.localStorage.clear();
    Reflect.deleteProperty(window, 'pop');
  });

  const lotsDrainedAfterComplete = (state: { completed: boolean }): StubRoute => ({
    match: (request) => pathOf(request) === '/trace/lots',
    respond: (request) => {
      const url = new URL(request.url);
      if (url.searchParams.get('completed') === 'true') {
        return jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } });
      }
      if (state.completed) {
        return jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } });
      }

      return jsonResponse({
        items: [
          {
            lotId: LOT_ID,
            lotNo: LOT_NO,
            itemId: 101,
            lotTypeCode: 'PRODUCTION',
            plantId: 1,
            initialQty: 12,
            uomId: 1,
            sourceTypeCode: 'WORK_ORDER',
            sourceId: WORK_ORDER_ID,
            statusCode: 'NORMAL',
            workOrderSequenceNo: 1,
            workOrderLotCount: 1,
            progress: { goodQty: 0, varianceQty: 12 },
          },
        ],
        page: { page: 1, size: 20, total: 1 },
      });
    },
  });

  const completeDrains = (state: { completed: boolean }, writes: Request[]): StubRoute => ({
    match: (request) => pathOf(request) === `/trace/lots/${String(LOT_ID)}:complete`,
    respond: (request) => {
      writes.push(request.clone());
      state.completed = true;

      return jsonResponse({
        lotId: LOT_ID,
        lotNo: LOT_NO,
        completedAt: '2026-09-16T10:00:00+09:00',
      });
    },
  });

  const completeCurrentLot = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    const scan = await screen.findByLabelText(t.flow.scan.label);
    await waitFor(() => expect(scan).toBeEnabled());
    await user.type(scan, LOT_NO);
  };

  it('마지막 LOT 을 마감하면 세션 종료가 나간다 — 본문은 끝 시각 하나다', async () => {
    const writes: Request[] = [];
    const state = { completed: false };
    const endRoute: StubRoute = {
      match: (request) => request.method === 'POST' && pathOf(request) === END_PATH,
      respond: (request) => {
        writes.push(request.clone());
        return jsonResponse({
          workSessionId: WORK_SESSION_ID,
          workOrderId: WORK_ORDER_ID,
          sessionNo: 1,
          terminalId: 10,
          startedAt: '2026-09-16T09:00:00+09:00',
          endedAt: '2026-09-16T10:00:00+09:00',
          statusCode: 'ENDED',
        });
      },
    };
    const user = userEvent.setup();
    renderScreen(writes, [
      endRoute,
      completeDrains(state, writes),
      lotsDrainedAfterComplete(state),
    ]);

    await completeCurrentLot(user);

    const end = await waitFor(() => {
      const found = writes.find((request) => pathOf(request) === END_PATH);
      expect(found).toBeDefined();
      return found as Request;
    });

    expect(end.headers.get('X-Worker-No')).toBe('100029');
    expect(end.headers.get('Idempotency-Key')).not.toBeNull();

    const body = (await end.json()) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(['endedAt']);

    expect(screen.queryByRole('button', { name: t.flow.session.retry })).not.toBeInTheDocument();
  });

  it('생산할 LOT 이 남아 있으면 세션을 닫지 않는다', async () => {
    const writes: Request[] = [];
    const state = { completed: false };
    const user = userEvent.setup();
    renderScreen(writes, [
      completeDrains({ completed: false }, writes),
      lotsDrainedAfterComplete(state),
    ]);

    await completeCurrentLot(user);

    await waitFor(() => {
      expect(writes.some((request) => pathOf(request).endsWith(':complete'))).toBe(true);
    });
    expect(writes.some((request) => pathOf(request) === END_PATH)).toBe(false);
  });

  it('세션을 못 찾아 못 닫았으면 재시도 단추가 뜬다', async () => {
    const writes: Request[] = [];
    const state = { completed: false };
    const otherTerminalSession: StubRoute = {
      match: (request) =>
        request.method === 'GET' && pathOf(request) === '/production/work-sessions',
      respond: () =>
        jsonResponse({
          items: [
            {
              workSessionId: WORK_SESSION_ID,
              workOrderId: WORK_ORDER_ID,
              sessionNo: 1,
              terminalId: 99,
              startedAt: '2026-09-16T09:00:00+09:00',
              statusCode: 'STOPPED',
            },
          ],
          page: { page: 1, size: 20, total: 1 },
        }),
    };
    const user = userEvent.setup();
    renderScreen(writes, [
      otherTerminalSession,
      completeDrains(state, writes),
      lotsDrainedAfterComplete(state),
    ]);

    await completeCurrentLot(user);

    expect(await screen.findByText(t.flow.session.failed)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: t.flow.session.retry })).toBeInTheDocument();
    expect(writes.some((request) => pathOf(request).endsWith(':end'))).toBe(false);
  });

  it('다른 단말이 연 진행 중 세션도 마지막 LOT 마감 뒤 닫는다 (#381)', async () => {
    const writes: Request[] = [];
    const state = { completed: false };
    const startTerminalSession: StubRoute = {
      match: (request) =>
        request.method === 'GET' && pathOf(request) === '/production/work-sessions',
      respond: () =>
        jsonResponse({
          items: [
            {
              workSessionId: WORK_SESSION_ID,
              workOrderId: WORK_ORDER_ID,
              sessionNo: 1,
              terminalId: 99,
              startedAt: '2026-09-16T09:00:00+09:00',
              statusCode: 'RUNNING',
            },
          ],
          page: { page: 1, size: 20, total: 1 },
        }),
    };
    const endRoute: StubRoute = {
      match: (request) => request.method === 'POST' && pathOf(request) === END_PATH,
      respond: (request) => {
        writes.push(request.clone());
        return jsonResponse({
          workSessionId: WORK_SESSION_ID,
          workOrderId: WORK_ORDER_ID,
          sessionNo: 1,
          terminalId: 99,
          startedAt: '2026-09-16T09:00:00+09:00',
          endedAt: '2026-09-16T10:00:00+09:00',
          statusCode: 'ENDED',
        });
      },
    };
    const user = userEvent.setup();
    renderScreen(writes, [
      startTerminalSession,
      endRoute,
      completeDrains(state, writes),
      lotsDrainedAfterComplete(state),
    ]);

    await completeCurrentLot(user);

    await waitFor(() => {
      expect(writes.some((request) => pathOf(request) === END_PATH)).toBe(true);
    });
    expect(screen.queryByText(t.flow.session.failed)).not.toBeInTheDocument();
  });

  it('LOT 을 마감하면 단말에 기억해 둔 불량 줄을 지운다', async () => {
    const writes: Request[] = [];
    const state = { completed: false };
    rememberSentDefects(LOT_ID, [{ label: '외관 › 찍힘', qty: '2' }]);
    const user = userEvent.setup();
    renderScreen(writes, [completeDrains(state, writes), lotsDrainedAfterComplete(state)]);

    await completeCurrentLot(user);

    await waitFor(() => expect(storedSentDefects(LOT_ID)).toBeNull());
  });

  it('열린 세션이 아예 없으면 마지막 LOT 을 마감해도 「못 닫았다」를 내지 않는다', async () => {
    const writes: Request[] = [];
    const state = { completed: false };
    const noSession: StubRoute = {
      match: (request) =>
        request.method === 'GET' && pathOf(request) === '/production/work-sessions',
      respond: () => jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } }),
    };
    const user = userEvent.setup();
    renderScreen(writes, [
      noSession,
      completeDrains(state, writes),
      lotsDrainedAfterComplete(state),
    ]);

    await completeCurrentLot(user);

    await screen.findByText(t.flow.work.finishedNoLot, { exact: false });
    expect(screen.queryByText(t.flow.session.failed)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.flow.session.retry })).not.toBeInTheDocument();
    expect(writes.some((request) => pathOf(request).endsWith(':end'))).toBe(false);
  });

  it('작업 완료 권한이 없으면 마감도 세션 종료도 일어나지 않는다', async () => {
    const writes: Request[] = [];
    const deniedGate: StubRoute = {
      match: (request) => pathOf(request) === '/mdm/terminals/10/processes',
      respond: () =>
        jsonResponse({
          items: [
            { processId: 20, canInputResult: true, canPrintLabel: true, canCompleteWork: false },
          ],
        }),
    };
    const state = { completed: false };
    const user = userEvent.setup();
    renderScreen(writes, [
      deniedGate,
      completeDrains(state, writes),
      lotsDrainedAfterComplete(state),
    ]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    const scan = await screen.findByLabelText(t.flow.scan.label);
    await waitFor(() => expect(scan).toBeDisabled());
    expect(writes.some((request) => pathOf(request) === END_PATH)).toBe(false);
  });

  it('종료가 실패하면 다시 시도를 내고 같은 멱등 키로 다시 보낸다', async () => {
    const writes: Request[] = [];
    const state = { completed: false };
    let attempts = 0;
    const endRoute: StubRoute = {
      match: (request) => request.method === 'POST' && pathOf(request) === END_PATH,
      respond: (request) => {
        writes.push(request.clone());
        attempts += 1;
        if (attempts === 1) return jsonResponse({ message: '일시 장애' }, { status: 500 });

        return jsonResponse({
          workSessionId: WORK_SESSION_ID,
          workOrderId: WORK_ORDER_ID,
          sessionNo: 1,
          terminalId: 10,
          startedAt: '2026-09-16T09:00:00+09:00',
          endedAt: '2026-09-16T10:00:00+09:00',
          statusCode: 'ENDED',
        });
      },
    };
    const user = userEvent.setup();
    renderScreen(writes, [
      endRoute,
      completeDrains(state, writes),
      lotsDrainedAfterComplete(state),
    ]);

    await completeCurrentLot(user);

    const retry = await screen.findByRole('button', { name: t.flow.session.retry });
    await user.click(retry);

    await waitFor(() => {
      expect(attempts).toBe(2);
    });

    const ends = writes.filter((request) => pathOf(request) === END_PATH);
    expect(ends).toHaveLength(2);
    expect(ends[0]?.headers.get('Idempotency-Key')).toBe(ends[1]?.headers.get('Idempotency-Key'));

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: t.flow.session.retry })).not.toBeInTheDocument();
    });
  });

  it('이미 종료된 세션이면 실패가 아니라 「이미 종료」로 말한다', async () => {
    const writes: Request[] = [];
    const state = { completed: false };
    const endRoute: StubRoute = {
      match: (request) => request.method === 'POST' && pathOf(request) === END_PATH,
      respond: (request) => {
        writes.push(request.clone());
        return jsonResponse(
          { errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '이미 종료된 세션' }] },
          { status: 400 },
        );
      },
    };
    const user = userEvent.setup();
    renderScreen(writes, [
      endRoute,
      completeDrains(state, writes),
      lotsDrainedAfterComplete(state),
    ]);

    await completeCurrentLot(user);

    await waitFor(() => {
      expect(writes.some((request) => pathOf(request) === END_PATH)).toBe(true);
    });
    expect(screen.queryByRole('button', { name: t.flow.session.retry })).not.toBeInTheDocument();
  });
});

describe('ProductionFlowScreen · 자동 종료는 한 번만 나간다', () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
    Object.defineProperty(window, 'pop', {
      configurable: true,
      value: { rendition: { save: vi.fn().mockResolvedValue('/tmp/lot.prn') } },
    });
  });

  afterEach(() => {
    globalThis.localStorage.clear();
    Reflect.deleteProperty(window, 'pop');
  });

  it('StrictMode 이중 실행에도 세션 종료는 한 번만 나간다', async () => {
    const writes: Request[] = [];
    const state = { completed: false };
    const END_PATH = `/production/work-sessions/${String(WORK_SESSION_ID)}:end`;
    let ends = 0;

    const lotsRoute: StubRoute = {
      match: (request) => pathOf(request) === '/trace/lots',
      respond: (request) => {
        const url = new URL(request.url);
        if (url.searchParams.get('completed') === 'true') {
          return jsonResponse({ items: [], page: { page: 1, size: 100, total: 0 } });
        }
        if (state.completed) {
          return jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } });
        }

        return jsonResponse({
          items: [
            {
              lotId: LOT_ID,
              lotNo: LOT_NO,
              itemId: 101,
              lotTypeCode: 'PRODUCTION',
              plantId: 1,
              initialQty: 12,
              uomId: 1,
              sourceTypeCode: 'WORK_ORDER',
              sourceId: WORK_ORDER_ID,
              statusCode: 'NORMAL',
              workOrderSequenceNo: 1,
              workOrderLotCount: 1,
              progress: { goodQty: 0, varianceQty: 12 },
            },
          ],
          page: { page: 1, size: 20, total: 1 },
        });
      },
    };
    const completeRoute: StubRoute = {
      match: (request) => pathOf(request) === `/trace/lots/${String(LOT_ID)}:complete`,
      respond: (request) => {
        writes.push(request.clone());
        state.completed = true;

        return jsonResponse({
          lotId: LOT_ID,
          lotNo: LOT_NO,
          completedAt: '2026-09-16T10:00:00+09:00',
        });
      },
    };
    const endRoute: StubRoute = {
      match: (request) => request.method === 'POST' && pathOf(request) === END_PATH,
      respond: (request) => {
        writes.push(request.clone());
        ends += 1;

        return jsonResponse({
          workSessionId: WORK_SESSION_ID,
          workOrderId: WORK_ORDER_ID,
          sessionNo: 1,
          terminalId: 10,
          startedAt: '2026-09-16T09:00:00+09:00',
          endedAt: '2026-09-16T10:00:00+09:00',
          statusCode: 'ENDED',
        });
      },
    };

    const user = userEvent.setup();
    renderScreen(writes, [endRoute, completeRoute, lotsRoute], { strict: true });

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    const scan = await screen.findByLabelText(t.flow.scan.label);
    await waitFor(() => expect(scan).toBeEnabled());
    await user.type(scan, LOT_NO);

    await waitFor(() => {
      expect(ends).toBe(1);
    });
  });

  it('생산할 LOT 이 없으면 수량 칸과 숫자판을 두지 않고 수량 오류를 말하지 않는다', async () => {
    const writes: Request[] = [];
    const emptyLots: StubRoute = {
      match: (request) => pathOf(request) === '/trace/lots',
      respond: () => jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } }),
    };

    renderScreen(writes, [emptyLots]);

    await screen.findByText(NO_LOT_TEXT);

    expect(
      screen.queryByLabelText(t.flow.quantity.actual, { selector: 'input' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(t.flow.quantity.invalid)).not.toBeInTheDocument();
    expect(screen.getByText(t.flow.work.noLot)).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: t.flow.work.steps.input }),
    ).not.toBeInTheDocument();
    const defects = screen.getByRole('region', { name: t.flow.defects.title });
    expect(within(defects).queryAllByRole('listitem')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: t.flow.output.issue })).not.toBeInTheDocument();
  });

  it('LOT 이 처음부터 없는 작업지시를 열기만 하면 세션을 닫지 않는다', async () => {
    const writes: Request[] = [];
    const END_PATH = `/production/work-sessions/${String(WORK_SESSION_ID)}:end`;
    const emptyLots: StubRoute = {
      match: (request) => pathOf(request) === '/trace/lots',
      respond: () => jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } }),
    };

    renderScreen(writes, [emptyLots]);

    expect(await screen.findByText(NO_LOT_TEXT)).toBeInTheDocument();
    expect(writes.some((request) => pathOf(request) === END_PATH)).toBe(false);
  });
});

describe('ProductionFlowScreen — 프린터 선택', () => {
  const LOT_PRINTER_KEY = 'omf-mes.production-result.lot-printer';
  const picker = messages.popChrome.printerPicker;
  const installShell = (selectable: boolean) => {
    const save = vi.fn(async (..._args: unknown[]) => '/tmp/lot.prn');
    Object.defineProperty(window, 'pop', {
      configurable: true,
      value: {
        rendition: { save },
        printers: {
          list: async () => ({
            printers: [
              { name: 'printer-syn', displayName: '합성 라벨 프린터' },
              { name: 'printer-syn-2', displayName: '합성 라벨 프린터 2' },
            ],
            target: 'printer-syn',
          }),
          capabilities: async () => (selectable ? { raw: true, selectable } : { raw: true }),
        },
      },
    });
    return save;
  };
  const issueOnce = async (user: ReturnType<typeof userEvent.setup>) => {
    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);
  };

  beforeEach(() => {
    globalThis.localStorage.clear();
  });

  afterEach(() => {
    globalThis.localStorage.clear();
    Reflect.deleteProperty(window, 'pop');
  });

  it('머리줄 칩에서 고른 프린터로 발행·인쇄하고 단말에 기억한다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    const save = installShell(true);
    renderScreen(writes);

    const header = screen.getAllByRole('banner')[0] as HTMLElement;
    await user.click(
      await within(header).findByRole('button', {
        name: `${messages.popMaterialLotLabel.printer.choose}: 합성 라벨 프린터`,
      }),
    );
    const dialog = await screen.findByRole('dialog', { name: picker.title });
    expect(within(dialog).queryByText(/나갑니다/u)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('option', { name: /합성 라벨 프린터 2/u }));
    await user.click(within(dialog).getByRole('button', { name: picker.select }));
    expect(globalThis.localStorage.getItem(LOT_PRINTER_KEY)).toBe('printer-syn-2');

    await issueOnce(user);

    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls.at(-1)?.[4]).toBe('printer-syn-2');
    const issue = writes.find(
      (request) => request.method === 'POST' && pathOf(request) === '/app/document-issues',
    );
    expect(await issue?.clone().json()).toMatchObject({ printerName: 'printer-syn-2' });
  });

  it('⛔ 고른 프린터를 받지 못하는 셸에는 이름을 싣지 않고, 기억한 프린터도 쓰지 않는다', async () => {
    globalThis.localStorage.setItem(LOT_PRINTER_KEY, 'printer-syn-2');
    const writes: Request[] = [];
    const user = userEvent.setup();
    const save = installShell(false);
    renderScreen(writes);

    const header = screen.getAllByRole('banner')[0] as HTMLElement;
    expect(
      await within(header).findByRole('button', {
        name: `${messages.popMaterialLotLabel.printer.choose}: 합성 라벨 프린터`,
      }),
    ).toBeInTheDocument();
    await issueOnce(user);

    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls.at(-1)).toHaveLength(4);
  });

  describe('이 단말이 고른 프린터', () => {
    beforeEach(() => {
      setPrinterTerminal('T-SYN');
    });

    afterEach(() => {
      setPrinterTerminal(null);
    });

    const issuedPrinterName = async (writes: Request[]) => {
      await waitFor(() =>
        expect(
          writes.some(
            (request) => request.method === 'POST' && pathOf(request) === '/app/document-issues',
          ),
        ).toBe(true),
      );
      const issue = writes.find(
        (request) => request.method === 'POST' && pathOf(request) === '/app/document-issues',
      );
      return ((await issue?.clone().json()) as { printerName?: string }).printerName;
    };

    it('기억한 프린터가 목록에 있으면 그것으로 발행한다', async () => {
      globalThis.localStorage.setItem(terminalPrinterKey('T-SYN'), 'printer-syn-2');
      const writes: Request[] = [];
      const user = userEvent.setup();
      installShell(false);
      renderScreen(writes);

      const header = screen.getAllByRole('banner')[0] as HTMLElement;
      expect(
        await within(header).findByRole('button', {
          name: `${messages.popMaterialLotLabel.printer.choose}: 합성 라벨 프린터 2`,
        }),
      ).toBeInTheDocument();
      await issueOnce(user);

      expect(await issuedPrinterName(writes)).toBe('printer-syn-2');
    });

    it('기억한 프린터가 목록에 없으면 기본 프린터로 발행한다', async () => {
      globalThis.localStorage.setItem(terminalPrinterKey('T-SYN'), 'printer-gone');
      const writes: Request[] = [];
      const user = userEvent.setup();
      installShell(false);
      renderScreen(writes);

      await issueOnce(user);

      expect(await issuedPrinterName(writes)).toBe('printer-syn');
    });
  });
});

describe('ProductionFlowScreen — PQC 를 띄우지 않는다', () => {
  it('PQC 의뢰가 있어도 나누지 않고, PQC 의뢰를 조회하지도 않는다', async () => {
    const asked: string[] = [];
    renderScreen(
      [],
      [
        {
          match: (request) => {
            if (pathOf(request).startsWith('/quality/inspection-requests')) {
              asked.push(pathOf(request));
            }
            return pathOf(request) === '/quality/inspection-requests';
          },
          respond: () =>
            jsonResponse({
              items: [
                {
                  inspectionRequestId: 7001,
                  inspectionRequestNo: 'IR-PQC-7001',
                  inspectionTypeCode: 'PQC',
                  workOrderId: WORK_ORDER_ID,
                  statusCode: 'REQUESTED',
                },
              ],
              page: { page: 1, size: 20, total: 1 },
            }),
        },
      ],
    );

    expect(
      await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('PQC')).not.toBeInTheDocument();
    expect(screen.queryByText(/PQC 제품 검사/u)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^검사/u })).not.toBeInTheDocument();
    expect(asked).toEqual([]);
  });
});

describe('ProductionFlowScreen 불량', () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
    Object.defineProperty(window, 'pop', {
      configurable: true,
      value: { rendition: { save: vi.fn().mockResolvedValue('/tmp/lot.prn') } },
    });
  });

  afterEach(() => {
    globalThis.localStorage.clear();
    Reflect.deleteProperty(window, 'pop');
  });

  const defectRoutes: StubRoute[] = [
    {
      match: (request) => pathOf(request) === `/production/work-orders/${String(WORK_ORDER_ID)}`,
      respond: () =>
        jsonResponse({
          workOrderId: WORK_ORDER_ID,
          workOrderNo: 'WO-SYN-001',
          productionPlanId: 1,
          routingOperationId: 1,
          itemId: 101,
          itemCode: 'ITEM-SYN-01',
          orderQty: 12,
          uomId: 1,
          workOrderTypeCode: 'NORMAL',
          statusCode: 'IN_PROGRESS',
          priorityNo: 1,
          processId: 20,
          progress: { goodQty: 0, varianceQty: 12 },
        }),
    },
    {
      match: (request) =>
        pathOf(request) === '/quality/defect-codes' &&
        new URL(request.url).searchParams.get('processId') === '20',
      respond: () =>
        jsonResponse({
          items: [
            { defectCodeId: 1, defectCode: 'A', defectName: '외관', isActive: true },
            {
              defectCodeId: 11,
              defectCode: 'A01',
              defectName: '긁힘',
              parentDefectCodeId: 1,
              isActive: true,
            },
            {
              defectCodeId: 12,
              defectCode: 'A02',
              defectName: '찍힘',
              parentDefectCodeId: 1,
              isActive: true,
            },
            ...['변형', '이물', '미성형', '버', '흑점', '기포'].map((defectName, index) => ({
              defectCodeId: 13 + index,
              defectCode: `A${String(3 + index).padStart(2, '0')}`,
              defectName,
              parentDefectCodeId: 1,
              isActive: true,
            })),
          ],
          page: { page: 1, size: 200, total: 9 },
        }),
    },
  ];

  const defectName = (minor: string) => `외관 › ${minor}`;
  const defectRow = (minor: string) =>
    within(defectSection()).getByRole('listitem', { name: defectName(minor) });
  const defectQty = (minor: string) =>
    within(defectRow(minor)).getByLabelText(`${defectName(minor)} ${t.flow.defects.qty}`);
  const addDefectType = async (user: ReturnType<typeof userEvent.setup>, minor: string) => {
    await user.click(within(defectSection()).getByRole('combobox', { name: t.flow.defects.type }));
    const dialog = await screen.findByRole('dialog', {
      name: messages.popChrome.selectDialog.title(t.flow.defects.type),
    });
    await user.click(within(dialog).getByRole('option', { name: defectName(minor) }));
  };
  const openDefectStep = async () => {
    await within(await screen.findByRole('region', { name: t.flow.defects.title })).findAllByRole(
      'listitem',
    );
  };
  const defectSection = () => screen.getByRole('region', { name: t.flow.defects.title });
  const savedBody = async (writes: Request[]) => {
    const request = writes.find((write) => pathOf(write) === '/production/production-results');
    return (await request?.clone().json()) as Record<string, unknown>;
  };

  it('양품과 함께 유형별 불량을 한 번에 저장한다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, defectRoutes);
    await openDefectStep();

    expect(within(defectSection()).getAllByRole('listitem')).toHaveLength(6);
    expect(defectRow('긁힘')).toHaveTextContent('긁힘');
    expect(defectRow('긁힘')).not.toHaveTextContent('외관');
    await user.click(defectRow('긁힘'));
    await user.click(screen.getByRole('button', { name: '3' }));
    expect(defectQty('긁힘')).toHaveValue('3');
    expect(within(defectSection()).getByText('3 EA')).toBeInTheDocument();

    const output = outputNow();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    await waitFor(() =>
      expect(writes.some((write) => pathOf(write) === '/production/production-results')).toBe(true),
    );
    const body = await savedBody(writes);
    expect(body).toEqual(
      expect.objectContaining({
        goodQty: 12,
        lotAllocations: [{ lotId: LOT_ID, allocatedQty: 12 }],
        defects: [{ defectCodeId: 11, qty: 3 }],
        workSessionId: WORK_SESSION_ID,
      }),
    );
    expect(body).not.toHaveProperty('defectQty');
  });

  it('공정에 연결된 상세 유형이 없으면 전체 유형을 펼치고 안내한다(12-09)', async () => {
    const writes: Request[] = [];
    renderScreen(writes, [
      {
        match: (request) =>
          pathOf(request) === '/quality/defect-codes' &&
          new URL(request.url).searchParams.get('processId') === '20',
        respond: () => jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } }),
      },
      {
        match: (request) =>
          pathOf(request) === '/quality/defect-codes' &&
          !new URL(request.url).searchParams.has('processId'),
        respond: () =>
          jsonResponse({
            items: [
              { defectCodeId: 1, defectCode: 'A', defectName: '외관', isActive: true },
              {
                defectCodeId: 11,
                defectCode: 'A01',
                defectName: '긁힘',
                parentDefectCodeId: 1,
                isActive: true,
              },
            ],
            page: { page: 1, size: 200, total: 2 },
          }),
      },
      ...defectRoutes,
    ]);
    await openDefectStep();

    expect(await within(defectSection()).findByText(t.flow.defects.unlinked)).toBeInTheDocument();
    expect(defectRow('긁힘')).toBeInTheDocument();
  });

  it('양품 0 이면 라벨 없이 불량만 저장하고 줄을 비운다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, defectRoutes);
    const good = await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' });
    await waitFor(() => expect(good).toBeEnabled());
    await user.clear(good);
    await user.type(good, '0');
    await user.type(defectQty('찍힘'), '2');

    expect(screen.queryByRole('button', { name: t.flow.output.issue })).not.toBeInTheDocument();
    const saveOnly = outputNow();
    expect(
      within(defectSection()).queryByRole('button', { name: t.flow.defects.saveOnly }),
    ).toBeNull();
    await waitFor(() => expect(saveOnly).toBeEnabled());
    await user.click(saveOnly);
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: t.flow.defects.confirmSave,
      }),
    );

    expect(await screen.findByText(t.flow.defects.saved)).toBeInTheDocument();
    const body = await savedBody(writes);
    expect(body).toEqual(
      expect.objectContaining({ goodQty: 0, defects: [{ defectCodeId: 12, qty: 2 }] }),
    );
    expect(body).not.toHaveProperty('lotAllocations');
    expect(writes.some((write) => pathOf(write) === '/app/document-issues')).toBe(false);
    expect(defectQty('찍힘')).toHaveValue('');
  });

  const savedResults = (writes: Request[]): number =>
    writes.filter((request) => pathOf(request) === '/production/production-results').length;

  const defectOnlyCheck = (
    seen: URL[],
    wipReconcile: {
      wipInputQty: number;
      producedQty: number;
      projectedProducedQty: number;
      shortageQty: number;
    } | null,
  ): StubRoute => ({
    match: (request) =>
      pathOf(request) === `/production/work-orders/${String(WORK_ORDER_ID)}/result-check`,
    respond: (request) => {
      seen.push(new URL(request.url));
      return jsonResponse({
        orderQty: 12,
        goodQty: 0,
        projectedGoodQty: 0,
        overQty: 0,
        completionJudgmentCode: 'UNDER',
        wipReconcile,
      });
    },
  });

  const saveDefectsOnly = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
    const good = await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' });
    await waitFor(() => expect(good).toBeEnabled());
    await user.clear(good);
    await user.type(good, '0');
    await user.type(defectQty('찍힘'), '2');
    const saveOnly = outputNow();
    await waitFor(() => expect(saveOnly).toBeEnabled());
    await user.click(saveOnly);
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: t.flow.defects.confirmSave,
      }),
    );
  };

  it('불량만 저장도 반제품이 모자라면 막는 창을 띄우고 불량 줄을 남긴다', async () => {
    const writes: Request[] = [];
    const seen: URL[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [
      defectOnlyCheck(seen, {
        wipInputQty: 10,
        producedQty: 10,
        projectedProducedQty: 12,
        shortageQty: 2,
      }),
      ...defectRoutes,
    ]);
    await saveDefectsOnly(user);

    const notice = await screen.findByRole('dialog', { name: t.flow.wipShortageCheck.title });
    expect(notice).toHaveTextContent(t.flow.wipShortageCheck.lead('10 EA', '12 EA', '2 EA'));
    expect(seen[0]?.searchParams.get('goodQty')).toBe('0');
    expect(seen[0]?.searchParams.get('defectQty')).toBe('2');
    expect(seen[0]?.searchParams.has('purpose')).toBe(false);

    await user.click(within(notice).getByRole('button', { name: t.flow.wipShortageCheck.ok }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.flow.wipShortageCheck.title })).toBeNull();
    });
    expect(savedResults(writes)).toBe(0);
    expect(defectQty('찍힘')).toHaveValue('2');
  });

  it('불량만 저장은 반제품 셈이 null 이면 지금처럼 저장한다', async () => {
    const writes: Request[] = [];
    const seen: URL[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [defectOnlyCheck(seen, null), ...defectRoutes]);
    await saveDefectsOnly(user);

    expect(await screen.findByText(t.flow.defects.saved)).toBeInTheDocument();
    expect(seen).toHaveLength(1);
    expect(savedResults(writes)).toBe(1);
  });

  it('다른 화면에 다녀와도 보내지 않은 양품 · 불량 수량이 남는다', async () => {
    const user = userEvent.setup();
    const first = renderScreen([], defectRoutes);
    const good = await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' });
    await waitFor(() => expect(good).toBeEnabled());
    await user.clear(good);
    await user.type(good, '7');
    await user.type(defectQty('찍힘'), '2');
    first.unmount();

    renderScreen([], defectRoutes);
    await openDefectStep();
    await waitFor(() =>
      expect(screen.getByLabelText(t.flow.quantity.actual, { selector: 'input' })).toHaveValue('7'),
    );
    expect(defectQty('찍힘')).toHaveValue('2');
  });

  it('다른 작업자로 들어오면 앞사람이 치던 값을 되살리지 않는다', async () => {
    const user = userEvent.setup();
    const first = renderScreen([], defectRoutes);
    const good = await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' });
    await waitFor(() => expect(good).toBeEnabled());
    await user.clear(good);
    await user.type(good, '7');
    first.unmount();

    renderScreen([], defectRoutes, { workerNo: '100030' });
    await openDefectStep();
    await waitFor(() =>
      expect(screen.getByLabelText(t.flow.quantity.actual, { selector: 'input' })).toHaveValue(
        '12',
      ),
    );
  });

  it('보낸 입력은 다녀와도 다시 서지 않는다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    const first = renderScreen(writes, defectRoutes);
    const good = await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' });
    await waitFor(() => expect(good).toBeEnabled());
    await user.clear(good);
    await user.type(good, '0');
    await user.type(defectQty('찍힘'), '2');
    await user.click(outputNow());
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: t.flow.defects.confirmSave,
      }),
    );
    expect(await screen.findByText(t.flow.defects.saved)).toBeInTheDocument();
    first.unmount();

    expect(globalThis.sessionStorage.getItem(INPUT_DRAFT_STORAGE_KEY) ?? '').not.toContain('"2"');
    renderScreen(writes, defectRoutes);
    await openDefectStep();
    expect(defectQty('찍힘')).toHaveValue('');
  });

  it('불량만 등록은 확인 창에서 [등록]을 눌러야 저장한다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, defectRoutes);
    const good = await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' });
    await waitFor(() => expect(good).toBeEnabled());
    await user.clear(good);
    await user.type(good, '0');
    await user.type(defectQty('찍힘'), '2');

    const saveOnly = outputNow();
    await waitFor(() => expect(saveOnly).toBeEnabled());
    await user.click(saveOnly);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(t.flow.defects.confirmLead)).toBeInTheDocument();
    expect(within(dialog).getByText('2 EA')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: t.flow.defects.cancel }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writes.some((write) => pathOf(write) === '/production/production-results')).toBe(false);
    expect(defectQty('찍힘')).toHaveValue('2');
  });

  it('[불량 추가]는 화면에 없는 유형만 고르게 하고, 더한 줄은 뒤에 붙어 키패드가 받는다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, defectRoutes);
    await openDefectStep();
    await waitFor(() => expect(within(defectSection()).getAllByRole('listitem')).toHaveLength(6));

    await user.click(within(defectSection()).getByRole('combobox', { name: t.flow.defects.type }));
    const dialog = await screen.findByRole('dialog', {
      name: messages.popChrome.selectDialog.title(t.flow.defects.type),
    });
    expect(
      within(dialog)
        .getAllByRole('option')
        .map((option) => option.getAttribute('aria-label')),
    ).toEqual([defectName('흑점'), defectName('기포')]);
    await user.click(within(dialog).getByRole('option', { name: defectName('흑점') }));

    const rows = within(defectSection()).getAllByRole('listitem');
    expect(rows).toHaveLength(7);
    expect(rows[6]).toHaveAccessibleName(defectName('흑점'));
    await user.click(screen.getByRole('button', { name: '4' }));
    expect(defectQty('흑점')).toHaveValue('4');
    expect(
      within(defectRow('흑점')).getByRole('button', {
        name: t.flow.defects.remove(defectName('흑점')),
      }),
    ).toBeInTheDocument();
    expect(within(defectRow('긁힘')).queryByRole('button')).toBeNull();
  });

  it('작업 지시량을 달성했고 LOT 이 없으면 두 안내를 한 줄로 말한다', async () => {
    const emptyLots: StubRoute = {
      match: (request) => pathOf(request) === '/trace/lots',
      respond: () => jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } }),
    };
    const achieved: StubRoute = {
      match: (request) => pathOf(request) === `/production/work-orders/${String(WORK_ORDER_ID)}`,
      respond: () =>
        jsonResponse({
          workOrderId: WORK_ORDER_ID,
          workOrderNo: 'WO-SYN-001',
          productionPlanId: 1,
          routingOperationId: 1,
          itemId: 101,
          itemCode: 'ITEM-SYN-01',
          orderQty: 12,
          uomId: 1,
          workOrderTypeCode: 'NORMAL',
          statusCode: 'IN_PROGRESS',
          priorityNo: 1,
          progress: {
            goodQty: 12,
            varianceQty: 0,
            achievementRate: 1,
            completionJudgmentCode: 'NORMAL',
          },
        }),
    };
    renderScreen([], [emptyLots, achieved]);

    expect(await screen.findByText(t.flow.work.planReachedNoLot)).toBeInTheDocument();
    expect(screen.queryByText(t.flow.work.noLot)).not.toBeInTheDocument();
    expect(screen.queryByText(t.flow.work.planReached)).not.toBeInTheDocument();
  });

  it('마감된 LOT 이 있고 남은 LOT 이 없으면 불량 칸을 접고 [불량 등록]으로 연다', async () => {
    const user = userEvent.setup();
    const lotsByState: StubRoute = {
      match: (request) => pathOf(request) === '/trace/lots',
      respond: (request) =>
        new URL(request.url).searchParams.get('completed') === 'true'
          ? jsonResponse({
              items: [
                {
                  lotId: 9001,
                  lotNo: 'LOT-DONE-01',
                  itemId: 101,
                  lotTypeCode: 'PRODUCTION',
                  plantId: 1,
                  initialQty: 12,
                  uomId: 1,
                  sourceTypeCode: 'WORK_ORDER',
                  sourceId: WORK_ORDER_ID,
                  statusCode: 'COMPLETED',
                  workOrderSequenceNo: 1,
                  workOrderLotCount: 1,
                },
              ],
              page: { page: 1, size: 20, total: 1 },
            })
          : jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } }),
    };
    renderScreen([], [lotsByState, ...defectRoutes]);

    expect(
      await within(actionBarNow()).findByRole('button', { name: t.flow.woClose.button }),
    ).toBeInTheDocument();
    const open = await screen.findByRole('button', { name: t.flow.defects.saveOnly });
    expect(screen.getByText(t.flow.work.finishedNoLot)).toBeInTheDocument();
    expect(screen.queryByText(t.flow.work.noLot)).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: t.flow.defects.title })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: t.flow.work.steps.defect }),
    ).not.toBeInTheDocument();

    await user.click(open);

    const defects = await screen.findByRole('region', { name: t.flow.defects.title });
    expect(await within(defects).findAllByRole('listitem')).toHaveLength(6);
    await waitFor(() =>
      expect(
        screen.getByRole('region', { name: t.flow.defects.padTitle('긁힘') }),
      ).toBeInTheDocument(),
    );
    expect(
      within(actionBarNow()).getByRole('button', { name: t.flow.woClose.button }),
    ).toBeInTheDocument();
  });

  it('생산할 LOT이 없어도 불량만 저장할 수 있다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    const emptyLots: StubRoute = {
      match: (request) => pathOf(request) === '/trace/lots',
      respond: () => jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } }),
    };
    renderScreen(writes, [emptyLots, ...defectRoutes]);
    await screen.findByText(NO_LOT_TEXT);

    expect(
      screen.queryByLabelText(t.flow.quantity.actual, { selector: 'input' }),
    ).not.toBeInTheDocument();
    await user.click(defectRow('찍힘'));
    await user.click(screen.getByRole('button', { name: '2' }));

    const saveOnly = screen.getByRole('button', { name: t.flow.defects.saveOnly });
    await waitFor(() => expect(saveOnly).toBeEnabled());
    await user.click(saveOnly);
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: t.flow.defects.confirmSave,
      }),
    );

    expect(await screen.findByText(t.flow.defects.saved)).toBeInTheDocument();
    const body = await savedBody(writes);
    expect(body).toEqual(
      expect.objectContaining({ goodQty: 0, defects: [{ defectCodeId: 12, qty: 2 }] }),
    );
    expect(body).not.toHaveProperty('lotAllocations');
  });

  it('연결이 끊겨도 불량만 저장은 큐에 넣는 즉시 끝나고 다음 입력을 받는다', async () => {
    vi.spyOn(globalThis.navigator, 'onLine', 'get').mockReturnValue(false);
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, defectRoutes);
    const good = await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' });
    await waitFor(() => expect(good).toBeEnabled());

    await user.clear(good);
    await user.type(good, '0');
    await user.type(defectQty('긁힘'), '2');
    await user.click(outputNow());
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: t.flow.defects.confirmSave,
      }),
    );

    expect(await screen.findByText(t.flow.defects.queued)).toBeInTheDocument();
    expect(defectQty('긁힘')).toHaveValue('');
    expect(writes.some((write) => pathOf(write) === '/production/production-results')).toBe(false);
    expect(
      within(defectSection()).getByRole('combobox', { name: t.flow.defects.type }),
    ).toBeEnabled();
    expect(JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY) ?? '[]')).toHaveLength(1);
    vi.restoreAllMocks();
  });

  it('저장 전 확인을 기다리는 동안 불량 칸도 잠근다 — 확인한 수량과 저장할 수량이 갈리지 않는다(#2681)', async () => {
    const user = userEvent.setup();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const pendingCheck: StubRoute = {
      match: (request) =>
        pathOf(request) === `/production/work-orders/${String(WORK_ORDER_ID)}/result-check`,
      respond: async () => {
        await gate;
        return jsonResponse({
          orderQty: 12,
          goodQty: 0,
          projectedGoodQty: 12,
          overQty: 0,
          completionJudgmentCode: 'NORMAL',
          wipReconcile: null,
          materialShortage: null,
        });
      },
    };
    renderScreen([], [pendingCheck, ...defectRoutes]);
    await openDefectStep();

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    const section = screen.getByRole('region', { name: t.flow.defects.title, hidden: true });
    await waitFor(() => {
      expect(
        within(section).getByRole('combobox', { name: t.flow.defects.type, hidden: true }),
      ).toBeDisabled();
    });
    expect(
      within(section).getByLabelText(`${defectName('긁힘')} ${t.flow.defects.qty}`),
    ).toBeDisabled();
    release();
  });

  it('키패드는 고른 칸에 치고, 그 칸을 이름으로 말한다. 미리 채운 양품은 첫 키로 바뀐다', async () => {
    const user = userEvent.setup();
    renderScreen([], defectRoutes);
    const good = await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' });
    await waitFor(() => expect(good).toBeEnabled());

    await user.click(defectRow('긁힘'));
    const expectPadFor = (name: string) =>
      expect(screen.getByRole('region', { name })).toContainElement(
        screen.getByRole('group', { name: messages.popUniform.keypad.region }),
      );
    expectPadFor(t.flow.defects.padTitle('긁힘'));
    await user.click(screen.getByRole('button', { name: '5' }));
    expect(defectQty('긁힘')).toHaveValue('5');

    await user.click(good);
    expectPadFor(t.flow.quantity.actual);
    expect(screen.getByRole('button', { name: '.' })).toBeDisabled();
    expect(good).toHaveValue('12');
    await user.click(screen.getByRole('button', { name: '1' }));
    expect(good).toHaveValue('1');
    await user.click(screen.getByRole('button', { name: '2' }));
    await user.click(screen.getByRole('button', { name: '1' }));
    expect(good).toHaveValue('121');
    expect(defectQty('긁힘')).toHaveValue('5');

    await user.click(defectQty('긁힘'));
    expectPadFor(t.flow.defects.padTitle('긁힘'));
    await user.click(screen.getByRole('button', { name: '3' }));
    expect(defectQty('긁힘')).toHaveValue('53');
    expect(good).toHaveValue('121');
  });

  it('키보드 숫자는 칸을 누르지 않아도 고른 칸에 들어가고, 미리 채운 양품은 첫 숫자로 바뀐다', async () => {
    const user = userEvent.setup();
    renderScreen([], defectRoutes);
    const good = await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' });
    await waitFor(() => expect(good).toBeEnabled());
    expect(good).toHaveValue('12');

    await user.keyboard('34');
    expect(good).toHaveValue('34');

    await user.click(defectRow('긁힘'));
    await user.click(screen.getByRole('button', { name: '5' }));
    await user.keyboard('6');
    expect(defectQty('긁힘')).toHaveValue('56');
    expect(good).toHaveValue('34');
  });

  it('빈 불량 줄은 저장을 막지 않고, 0 같은 잘못된 수량만 빨간 테두리로 잠근다', async () => {
    const user = userEvent.setup();
    renderScreen([], defectRoutes);
    await openDefectStep();
    await waitFor(() => expect(within(defectSection()).getAllByRole('listitem')).toHaveLength(6));
    await waitFor(() => expect(outputNow()).toBeEnabled());
    expect(defectQty('긁힘')).not.toHaveAttribute('aria-invalid');

    await user.click(defectRow('긁힘'));
    await user.click(screen.getByRole('button', { name: '0' }));
    expect(defectQty('긁힘')).toHaveAttribute('aria-invalid', 'true');
    expect(outputNow()).toBeDisabled();

    await user.click(screen.getByRole('button', { name: '2' }));
    expect(defectQty('긁힘')).not.toHaveAttribute('aria-invalid');
    await waitFor(() => expect(outputNow()).toBeEnabled());
  });

  it('앞서 쌓인 다른 저장이 적용돼도 지금 치는 불량 줄은 남는다', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    globalThis.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        {
          idempotencyKey: 'earlier-defect-only',
          workerNo: '100029',
          body: {
            workOrderId: WORK_ORDER_ID,
            goodQty: 0,
            uomId: 1,
            occurredAt: '2026-10-21T09:00:00+09:00',
            resultSourceCode: 'MANUAL',
            defects: [{ defectCodeId: 12, qty: 1 }],
          },
        },
      ]),
    );
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [
      {
        match: (request) =>
          request.method === 'POST' && pathOf(request) === '/production/production-results',
        respond: async (request) => {
          await gate;
          writes.push(request.clone());
          return jsonResponse({ productionResultId: 777 }, { status: 201 });
        },
      },
      ...defectRoutes,
    ]);
    await openDefectStep();

    await user.type(defectQty('긁힘'), '4');
    release();

    await waitFor(() =>
      expect(writes.some((write) => pathOf(write) === '/production/production-results')).toBe(true),
    );
    expect(defectQty('긁힘')).toHaveValue('4');
  });

  it('단말 권한으로 서버가 실적을 거부하면(401) 서버 문구를 그대로 보인다', async () => {
    const user = userEvent.setup();
    renderScreen(
      [],
      [
        {
          match: (request) =>
            request.method === 'POST' && pathOf(request) === '/production/production-results',
          respond: () =>
            jsonResponse(
              {
                errors: [
                  {
                    scope: 'screen',
                    code: 'PERMISSION_DENIED',
                    message:
                      '이 단말에는 이 W/O 공정의 실적 입력 권한이 없습니다. 관리웹 시스템 관리 › 단말기-공정 매핑에서 해당 공정의 「실적 입력」을 켜세요.',
                  },
                ],
              },
              { status: 401 },
            ),
        },
        ...defectRoutes,
      ],
    );
    const good = await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' });
    await waitFor(() => expect(good).toBeEnabled());
    await user.clear(good);
    await user.type(good, '0');
    await user.type(defectQty('긁힘'), '2');
    await user.click(outputNow());
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: t.flow.defects.confirmSave,
      }),
    );

    expect(await screen.findByText(t.save.failTitle)).toBeInTheDocument();
    expect(
      screen.getByText(
        '이 단말에는 이 W/O 공정의 실적 입력 권한이 없습니다. 관리웹 시스템 관리 › 단말기-공정 매핑에서 해당 공정의 「실적 입력」을 켜세요.',
      ),
    ).toBeInTheDocument();
  });

  it('라벨 출력 저장이 거부되면 단말에 기억한 불량 줄도 지운다', async () => {
    const user = userEvent.setup();
    renderScreen(
      [],
      [
        {
          match: (request) =>
            request.method === 'POST' && pathOf(request) === '/production/production-results',
          respond: () =>
            jsonResponse(
              { errors: [{ scope: 'screen', code: 'PERMISSION_DENIED', message: '거부' }] },
              { status: 401 },
            ),
        },
        ...defectRoutes,
      ],
    );
    await openDefectStep();
    await user.type(defectQty('긁힘'), '2');
    const output = outputNow();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    expect(await screen.findByText(t.save.failTitle)).toBeInTheDocument();
    await waitFor(() => expect(storedSentDefects(LOT_ID)).toBeNull());
  });

  it('불량만 저장이 서버에서 거부되면 「기록했습니다」를 지우고 거부 띠만 남긴다', async () => {
    const user = userEvent.setup();
    renderScreen(
      [],
      [
        {
          match: (request) =>
            request.method === 'POST' && pathOf(request) === '/production/production-results',
          respond: () =>
            jsonResponse(
              {
                errors: [
                  {
                    scope: 'field',
                    field: 'defects[0].defectCodeId',
                    code: 'INVALID',
                    message: '합성 거부',
                  },
                ],
              },
              { status: 400 },
            ),
        },
        ...defectRoutes,
      ],
    );
    const good = await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' });
    await waitFor(() => expect(good).toBeEnabled());
    await user.clear(good);
    await user.type(good, '0');
    await user.type(defectQty('긁힘'), '2');
    await user.click(outputNow());
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: t.flow.defects.confirmSave,
      }),
    );

    expect(await screen.findByText(t.save.failTitle)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(t.flow.defects.saved)).toBeNull());
  });

  const sessionWithResources: StubRoute = {
    match: (request) => request.method === 'GET' && pathOf(request) === '/production/work-sessions',
    respond: () =>
      jsonResponse({
        items: [
          {
            workSessionId: WORK_SESSION_ID,
            workOrderId: WORK_ORDER_ID,
            sessionNo: 1,
            terminalId: 10,
            equipmentId: 3301,
            moldId: 4401,
            startedAt: '2026-09-16T09:00:00+09:00',
            statusCode: 'RUNNING',
          },
        ],
        page: { page: 1, size: 20, total: 1 },
      }),
  };
  const enterDefectOnly = async (user: ReturnType<typeof userEvent.setup>) => {
    const good = await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' });
    await waitFor(() => expect(good).toBeEnabled());
    await user.clear(good);
    await user.type(good, '0');
    await user.type(defectQty('긁힘'), '2');
  };

  it('양품 0 안내는 불량 줄을 넣으면 거두고, 불량만 [확인]하면 확인 창을 거친다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, defectRoutes);
    const good = await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' });
    await waitFor(() => expect(good).toBeEnabled());
    await user.clear(good);
    await user.type(good, '0');
    expect(screen.getByText(t.flow.quantity.invalid)).toBeInTheDocument();

    await user.type(defectQty('긁힘'), '2');
    expect(screen.queryByText(t.flow.quantity.invalid)).not.toBeInTheDocument();

    await user.click(outputNow());
    const dialog = await screen.findByRole('dialog');
    expect(writes.some((write) => pathOf(write) === '/production/production-results')).toBe(false);

    await user.click(within(dialog).getAllByRole('button').at(-1) as HTMLElement);
    expect(await screen.findByText(t.flow.defects.saved)).toBeInTheDocument();
    expect(screen.queryByText(t.flow.quantity.invalid)).not.toBeInTheDocument();
  });

  it('불량만 저장도 열린 세션과 그 세션의 설비·금형을 싣는다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [sessionWithResources, ...defectRoutes]);

    await enterDefectOnly(user);
    const saveOnly = outputNow();
    await waitFor(() => expect(saveOnly).toBeEnabled());
    await user.click(saveOnly);
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: t.flow.defects.confirmSave,
      }),
    );

    await waitFor(() =>
      expect(writes.some((write) => pathOf(write) === '/production/production-results')).toBe(true),
    );
    expect(await savedBody(writes)).toEqual(
      expect.objectContaining({ workSessionId: WORK_SESSION_ID, equipmentId: 3301, moldId: 4401 }),
    );
  });

  it('공정이 여럿인 단말도 W/O 공정으로 판정해 불량 저장을 연다', async () => {
    const user = userEvent.setup();
    renderScreen([], defectRoutes, { processes: [{ processId: 20 }, { processId: 21 }] });

    await enterDefectOnly(user);

    await waitFor(() => expect(outputNow()).toBeEnabled());
  });

  it('불량 저장이 꺼지면 까닭을 그 단추에 잇는다', async () => {
    const user = userEvent.setup();
    renderScreen(
      [],
      [
        {
          match: (request) => pathOf(request) === '/mdm/terminals/10/processes',
          respond: () =>
            jsonResponse({
              items: [{ processId: 20, canInputResult: false, canPrintLabel: true }],
            }),
        },
        ...defectRoutes,
      ],
    );

    const good = await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' });
    await user.clear(good);
    await user.type(good, '0');
    const confirm = outputNow();
    expect(confirm).toBeDisabled();
    await waitFor(() => expect(confirm).toHaveAccessibleDescription(t.gate.denied));
  });
});

describe('ProductionFlowScreen 미달 LOT 마감', () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
    Object.defineProperty(window, 'pop', {
      configurable: true,
      value: { rendition: { save: vi.fn().mockResolvedValue('/tmp/lot.prn') } },
    });
  });

  afterEach(() => {
    globalThis.localStorage.clear();
    Reflect.deleteProperty(window, 'pop');
  });

  type LotState = {
    completionJudgmentCode: 'UNDER' | 'NORMAL';
    goodQty?: number;
    completedAt?: string;
  };
  const lotDetailJudged = (
    state: LotState['completionJudgmentCode'] | (() => LotState),
  ): StubRoute => ({
    match: (request) => pathOf(request) === `/trace/lots/${String(LOT_ID)}`,
    respond: () => {
      const now: LotState =
        typeof state === 'function' ? state() : { completionJudgmentCode: state };
      return jsonResponse(
        {
          lot: {
            lotId: LOT_ID,
            lotNo: LOT_NO,
            initialQty: 12,
            progress: {
              goodQty: now.goodQty ?? 0,
              varianceQty: -12,
              completionJudgmentCode: now.completionJudgmentCode,
            },
            ...(now.completedAt === undefined ? {} : { completedAt: now.completedAt }),
          },
          externalReferences: [],
        },
        { headers: { ETag: LOT_ETAG } },
      );
    },
  });
  const rejection = (field: string, code: string, message: string) =>
    jsonResponse({ errors: [{ scope: 'field', field, code, message }] }, { status: 400 });
  const reasonCodes: StubRoute = {
    match: (request) =>
      pathOf(request) === '/mdm/code-values' &&
      new URL(request.url).searchParams.get('codeGroupCode') ===
        'WORK_ORDER_COMPLETION_VARIANCE_REASON',
    respond: () =>
      jsonResponse({
        items: [
          {
            codeValueId: 2,
            code: 'MATERIAL_SHORT',
            codeName: '자재 부족',
            displayOrder: 2,
            isActive: true,
          },
          {
            codeValueId: 1,
            code: 'EQUIPMENT_DOWN',
            codeName: '설비 고장',
            displayOrder: 1,
            isActive: true,
          },
          { codeValueId: 3, code: 'OLD', codeName: '쓰지 않음', displayOrder: 3, isActive: false },
        ],
        page: { page: 1, size: 100, total: 3 },
      }),
  };
  const completeRoute = (writes: Request[], respond?: () => Response): StubRoute => ({
    match: (request) => pathOf(request) === `/trace/lots/${String(LOT_ID)}:complete`,
    respond: (request) => {
      writes.push(request.clone());
      return (
        respond?.() ??
        jsonResponse({ lotId: LOT_ID, lotNo: LOT_NO, completedAt: new Date().toISOString() })
      );
    },
  });
  const reachScan = async (user: ReturnType<typeof userEvent.setup>) => {
    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);
    const scan = await screen.findByLabelText(t.flow.scan.label);
    await waitFor(() => expect(scan).toBeEnabled());
    return scan;
  };
  const completeBodies = async (writes: Request[]) =>
    Promise.all(
      writes
        .filter((write) => pathOf(write).endsWith(':complete'))
        .map(async (write) => (await write.clone().json()) as Record<string, unknown>),
    );

  it('미달 LOT 은 스캔하면 사유를 먼저 고르고, 고른 사유로 마감한다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [lotDetailJudged('UNDER'), reasonCodes, completeRoute(writes)]);

    await user.type(await reachScan(user), LOT_NO);

    const dialog = await screen.findByRole('dialog', { name: t.flow.underReason.title });
    expect(
      within(dialog)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['설비 고장', '자재 부족', t.flow.underReason.cancel]);
    expect(await completeBodies(writes)).toHaveLength(0);

    await user.click(within(dialog).getByRole('button', { name: '자재 부족' }));

    await waitFor(async () =>
      expect(await completeBodies(writes)).toEqual([
        expect.objectContaining({ completionVarianceReasonCode: 'MATERIAL_SHORT' }),
      ]),
    );
  });

  it('스캐너가 붙이는 Enter 로 사유 창이 닫히지 않는다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [lotDetailJudged('UNDER'), reasonCodes, completeRoute(writes)]);

    await user.type(await reachScan(user), `${LOT_NO}{Enter}`);

    const dialog = await screen.findByRole('dialog', { name: t.flow.underReason.title });
    expect(dialog).toBeVisible();
    expect(
      within(dialog).getByRole('button', { name: t.flow.underReason.cancel }),
    ).not.toHaveFocus();
    expect(await completeBodies(writes)).toHaveLength(0);
  });

  it('마감하면 결과를 한 줄로 알리고 마감한 LOT 의 양품 수량 칸을 다시 열지 않는다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [lotDetailJudged('NORMAL'), completeRoute(writes)]);

    await user.type(await reachScan(user), LOT_NO);
    await waitFor(async () => expect(await completeBodies(writes)).toHaveLength(1));

    expect(await screen.findByText(t.flow.scan.completed)).toBeInTheDocument();
    expect(
      screen.queryByLabelText(t.flow.quantity.actual, { selector: 'input' }),
    ).not.toBeInTheDocument();
  });

  it('정상 LOT 은 사유 없이 바로 마감한다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [lotDetailJudged('NORMAL'), reasonCodes, completeRoute(writes)]);

    await user.type(await reachScan(user), LOT_NO);

    await waitFor(async () => expect(await completeBodies(writes)).toHaveLength(1));
    expect((await completeBodies(writes))[0]).not.toHaveProperty('completionVarianceReasonCode');
    expect(screen.queryByRole('dialog', { name: t.flow.underReason.title })).toBeNull();
  });

  it('사유 창을 취소하면 마감하지 않고 스캔을 기다린다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [lotDetailJudged('UNDER'), reasonCodes, completeRoute(writes)]);

    const scan = await reachScan(user);
    await user.type(scan, LOT_NO);
    const dialog = await screen.findByRole('dialog', { name: t.flow.underReason.title });
    await user.click(within(dialog).getByRole('button', { name: t.flow.underReason.cancel }));

    expect(await completeBodies(writes)).toHaveLength(0);
    expect(scan).toBeEnabled();
    expect(scan).toHaveValue('');
  });

  it('사유 때문에 거부되면 사유 창에 서버 문구를 보이고 다시 고르게 한다', async () => {
    const writes: Request[] = [];
    let attempts = 0;
    const user = userEvent.setup();
    renderScreen(writes, [
      lotDetailJudged('UNDER'),
      reasonCodes,
      completeRoute(writes, () => {
        attempts += 1;
        return attempts === 1
          ? jsonResponse(
              {
                errors: [
                  {
                    scope: 'field',
                    field: 'completionVarianceReasonCode',
                    code: 'INVALID',
                    message: '합성 사유 거부',
                  },
                ],
              },
              { status: 400 },
            )
          : jsonResponse({ lotId: LOT_ID, lotNo: LOT_NO, completedAt: new Date().toISOString() });
      }),
    ]);

    await user.type(await reachScan(user), LOT_NO);
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '자재 부족' }),
    );

    const dialog = await screen.findByRole('dialog', { name: t.flow.underReason.title });
    expect(await within(dialog).findByText('합성 사유 거부')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '설비 고장' }));

    await waitFor(() => expect(attempts).toBe(2));
  });

  it('낡은 미달 판정으로 사유를 실어 거부되면 다시 읽고, 미달이 아니면 사유 없이 다시 마감한다', async () => {
    const writes: Request[] = [];
    let reads = 0;
    let attempts = 0;
    const user = userEvent.setup();
    renderScreen(writes, [
      lotDetailJudged(() => {
        reads += 1;
        return { completionJudgmentCode: attempts === 0 ? 'UNDER' : 'NORMAL' };
      }),
      reasonCodes,
      completeRoute(writes, () => {
        attempts += 1;
        return attempts === 1
          ? rejection(
              'completionVarianceReasonCode',
              'INVALID',
              '정상·초과 완료에는 사유를 담지 않습니다.',
            )
          : jsonResponse({ lotId: LOT_ID, lotNo: LOT_NO, completedAt: new Date().toISOString() });
      }),
    ]);

    await user.type(await reachScan(user), LOT_NO);
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '자재 부족' }),
    );

    await waitFor(() => expect(attempts).toBe(2));
    const bodies = await completeBodies(writes);
    expect(bodies[0]).toEqual(
      expect.objectContaining({ completionVarianceReasonCode: 'MATERIAL_SHORT' }),
    );
    expect(bodies[1]).not.toHaveProperty('completionVarianceReasonCode');
    expect(reads).toBeGreaterThan(1);
    expect(screen.queryByRole('dialog', { name: t.flow.underReason.title })).toBeNull();
  });

  it('사유가 빠졌다고 거부되면 사유 창을 연다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [
      lotDetailJudged('NORMAL'),
      reasonCodes,
      completeRoute(writes, () =>
        rejection(
          'completionVarianceReasonCode',
          'REQUIRED',
          '계획 수량에 미달한 완료는 사유가 필요합니다.',
        ),
      ),
    ]);

    await user.type(await reachScan(user), LOT_NO);

    const dialog = await screen.findByRole('dialog', { name: t.flow.underReason.title });
    expect(
      within(dialog).getByText('계획 수량에 미달한 완료는 사유가 필요합니다.'),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(t.flow.underReason.lotQty)).toBeInTheDocument();
    expect(within(dialog).getByText('12 EA')).toBeInTheDocument();
    expect(within(dialog).getByText(t.flow.underReason.actualQty)).toBeInTheDocument();
    expect(within(dialog).getByText('0 EA')).toBeInTheDocument();
  });

  it('실적이 배분되지 않은 LOT 의 거부는 화면 문구로 다음 할 일을 말하고 스캔 칸을 잠그지 않는다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [
      lotDetailJudged('NORMAL'),
      completeRoute(writes, () =>
        rejection('lotId', 'STATE_LOCKED', '실적이 배분되지 않은 LOT 은 완료할 수 없습니다.'),
      ),
    ]);

    const scan = await reachScan(user);
    await user.type(scan, LOT_NO);

    expect(await screen.findByText(t.flow.scan.noAllocation)).toBeInTheDocument();
    expect(screen.queryByText(t.flow.scan.failed)).toBeNull();
    await waitFor(() => expect(scan).toBeEnabled());
  });

  it('이미 마감된 LOT 이면 그 사실을 말한다', async () => {
    const writes: Request[] = [];
    let attempts = 0;
    const user = userEvent.setup();
    renderScreen(writes, [
      lotDetailJudged(() => ({
        completionJudgmentCode: 'NORMAL',
        ...(attempts > 0 ? { completedAt: '2026-10-22T09:00:00+09:00' } : {}),
      })),
      completeRoute(writes, () => {
        attempts += 1;
        return rejection('lotId', 'STATE_LOCKED', '이미 완료된 LOT 입니다.');
      }),
    ]);

    await user.type(await reachScan(user), LOT_NO);

    expect(await screen.findByText(t.flow.scan.alreadyCompleted)).toBeInTheDocument();
  });

  it('미달인데 W/O 가 마감돼 거부되면 그 사실과 할 일을 말한다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [
      lotDetailJudged(() => ({
        completionJudgmentCode: 'UNDER',
        goodQty: writes.some((write) => pathOf(write) === '/production/production-results') ? 7 : 0,
      })),
      reasonCodes,
      completeRoute(writes, () =>
        rejection('lotId', 'STATE_LOCKED', '마감된 MES W/O 의 LOT 은 미달로 완료할 수 없습니다.'),
      ),
    ]);

    await user.type(await reachScan(user), LOT_NO);
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: '자재 부족' }),
    );

    expect(await screen.findByText(t.flow.scan.workOrderClosed)).toBeInTheDocument();
    expect(screen.queryByText(/마감 해제/)).toBeNull();
  });

  it('거부 뒤 LOT 을 다시 읽지 못하면 단정하지 않고 서버 문구를 보인다', async () => {
    const writes: Request[] = [];
    let attempts = 0;
    const user = userEvent.setup();
    renderScreen(writes, [
      {
        match: (request) => pathOf(request) === `/trace/lots/${String(LOT_ID)}`,
        respond: () =>
          attempts > 0
            ? jsonResponse({ message: '합성 실패' }, { status: 500 })
            : jsonResponse(
                {
                  lot: {
                    lotId: LOT_ID,
                    lotNo: LOT_NO,
                    initialQty: 12,
                    progress: { goodQty: 0, varianceQty: -12, completionJudgmentCode: 'NORMAL' },
                  },
                  externalReferences: [],
                },
                { headers: { ETag: LOT_ETAG } },
              ),
      },
      completeRoute(writes, () => {
        attempts += 1;
        return rejection('lotId', 'STATE_LOCKED', '합성 — 서버가 낸 거부 문구');
      }),
    ]);

    await user.type(await reachScan(user), LOT_NO);

    expect(await screen.findByText('합성 — 서버가 낸 거부 문구')).toBeInTheDocument();
    expect(screen.queryByText(t.flow.scan.noAllocation)).toBeNull();
  });

  it('알 수 없는 거부는 서버 문구를 그대로 말한다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [
      lotDetailJudged('NORMAL'),
      completeRoute(writes, () =>
        rejection('occurredAt', 'INVALID', '합성 — 시각 형식이 아닙니다.'),
      ),
    ]);

    const scan = await reachScan(user);
    await user.type(scan, LOT_NO);

    expect(await screen.findByText('합성 — 시각 형식이 아닙니다.')).toBeInTheDocument();
    await waitFor(() => expect(scan).toBeEnabled());
  });
});

describe('ProductionFlowScreen 현재 LOT', () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
    Object.defineProperty(window, 'pop', {
      configurable: true,
      value: { rendition: { save: vi.fn().mockResolvedValue('/tmp/lot.prn') } },
    });
  });

  afterEach(() => {
    globalThis.localStorage.clear();
    Reflect.deleteProperty(window, 'pop');
  });

  const NEXT_LOT_ID = LOT_ID + 1;
  const NEXT_LOT_NO = 'LOT-SYN-0002';
  const lotRow = (lotId: number, lotNo: string) => ({
    lotId,
    lotNo,
    itemId: 101,
    lotTypeCode: 'PRODUCTION',
    plantId: 1,
    initialQty: 12,
    uomId: 1,
    sourceTypeCode: 'WORK_ORDER',
    sourceId: WORK_ORDER_ID,
    statusCode: 'NORMAL',
  });

  it('첫 LOT 을 마감하면 서버가 고른 다음 회차 LOT 으로 넘어간다', async () => {
    const writes: Request[] = [];
    let completed = false;
    const currentOnly: string[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [
      {
        match: (request) =>
          pathOf(request) === '/trace/lots' &&
          new URL(request.url).searchParams.get('completed') !== 'true' &&
          new URL(request.url).searchParams.get('size') !== '200',
        respond: (request) => {
          currentOnly.push(new URL(request.url).searchParams.get('currentOnly') ?? '');
          const lot = completed ? lotRow(NEXT_LOT_ID, NEXT_LOT_NO) : lotRow(LOT_ID, LOT_NO);
          return jsonResponse({ items: [lot], page: { page: 1, size: 1, total: 1 } });
        },
      },
      {
        match: (request) => pathOf(request) === `/trace/lots/${String(NEXT_LOT_ID)}`,
        respond: () =>
          jsonResponse(
            { lot: { lotId: NEXT_LOT_ID, lotNo: NEXT_LOT_NO }, externalReferences: [] },
            { headers: { ETag: LOT_ETAG } },
          ),
      },
      {
        match: (request) => pathOf(request) === `/trace/lots/${String(LOT_ID)}:complete`,
        respond: (request) => {
          writes.push(request.clone());
          completed = true;
          return jsonResponse({
            lotId: LOT_ID,
            lotNo: LOT_NO,
            completedAt: new Date().toISOString(),
          });
        },
      },
    ]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);
    const scan = await screen.findByLabelText(t.flow.scan.label);
    await waitFor(() => expect(scan).toBeEnabled());
    await user.type(scan, LOT_NO);

    expect(
      await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(NO_LOT_TEXT)).toBeNull();
    expect(currentOnly.every((value) => value === 'true')).toBe(true);
  });

  describe('작업지시 마감 방어', () => {
    const ORDER_QTY = 24;
    const resultRow = (goodQty: number) => ({
      productionResultId: 5101,
      productionResultNo: 'PR-SYN-5101',
      workOrderId: WORK_ORDER_ID,
      resultSequence: 1,
      goodQty,
      defectQty: 0,
      holdQty: 0,
      scrapQty: 0,
      reworkQty: 0,
      uomId: 1,
      resultSourceCode: 'MANUAL',
      occurredAt: '2026-12-08T06:19:54+00:00',
      workerId: 1,
      statusCode: 'RECORDED',
      defects: [],
      lotAllocations: [{ lotId: LOT_ID, lotNo: LOT_NO, allocatedQty: goodQty }],
    });

    const staleProgressRoutes = (writes: Request[], state: { completed: boolean }) => {
      const workOrderReads: number[] = [];
      const saved = () =>
        writes.some(
          (request) =>
            request.method === 'POST' && pathOf(request) === '/production/production-results',
        );
      const routesOf: StubRoute[] = [
        {
          match: (request) => pathOf(request) === '/mdm/terminals/10/processes',
          respond: () =>
            jsonResponse({
              items: [
                {
                  processId: 20,
                  canInputResult: true,
                  canPrintLabel: true,
                  canCompleteWork: true,
                  canCloseWorkOrder: true,
                },
              ],
            }),
        },
        {
          match: (request) =>
            pathOf(request) === `/production/work-orders/${String(WORK_ORDER_ID)}`,
          respond: () => {
            workOrderReads.push(Date.now());
            return jsonResponse({
              workOrderId: WORK_ORDER_ID,
              workOrderNo: 'WO-SYN-001',
              productionPlanId: 1,
              routingOperationId: 1,
              itemId: 101,
              itemCode: 'ITEM-SYN-01',
              orderQty: ORDER_QTY,
              uomId: 1,
              workOrderTypeCode: 'NORMAL',
              statusCode: 'IN_PROGRESS',
              priorityNo: 1,
              progress: {
                goodQty: 0,
                varianceQty: ORDER_QTY,
                achievementRate: 0,
                completionJudgmentCode: 'UNDER',
              },
            });
          },
        },
        {
          match: (request) =>
            request.method === 'GET' && pathOf(request) === '/production/production-results',
          respond: () => {
            const items = saved() ? [resultRow(ORDER_QTY)] : [];
            return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
          },
        },
        {
          match: (request) =>
            pathOf(request) === '/trace/lots' &&
            new URL(request.url).searchParams.get('completed') !== 'true' &&
            new URL(request.url).searchParams.get('size') !== '200',
          respond: () => {
            const lot = state.completed ? lotRow(NEXT_LOT_ID, NEXT_LOT_NO) : lotRow(LOT_ID, LOT_NO);
            return jsonResponse({ items: [lot], page: { page: 1, size: 1, total: 1 } });
          },
        },
        {
          match: (request) => pathOf(request) === `/trace/lots/${String(NEXT_LOT_ID)}`,
          respond: () =>
            jsonResponse(
              { lot: { lotId: NEXT_LOT_ID, lotNo: NEXT_LOT_NO }, externalReferences: [] },
              { headers: { ETag: LOT_ETAG } },
            ),
        },
        {
          match: (request) => pathOf(request) === `/trace/lots/${String(LOT_ID)}:complete`,
          respond: (request) => {
            writes.push(request.clone());
            state.completed = true;
            return jsonResponse({
              lotId: LOT_ID,
              lotNo: LOT_NO,
              completedAt: new Date().toISOString(),
            });
          },
        },
      ];

      return { routes: routesOf, workOrderReads };
    };

    it('진척이 낡아도 실적 합이 지시 수량에 이르면 스캔 단계와 다음 LOT 에서 마감이 선다', async () => {
      const writes: Request[] = [];
      const state = { completed: false };
      const stub = staleProgressRoutes(writes, state);
      const user = userEvent.setup();
      renderScreen(writes, stub.routes);

      const good = await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' });
      await waitFor(() => expect(good).toBeEnabled());
      await user.clear(good);
      await user.type(good, String(ORDER_QTY));
      await user.click(outputNow());

      const scan = await screen.findByLabelText(t.flow.scan.label);
      await waitFor(() => expect(scan).toBeEnabled());
      expect(
        await within(actionBarNow()).findByRole('button', { name: t.flow.woClose.button }),
      ).toBeInTheDocument();
      const readsBeforeComplete = stub.workOrderReads.length;
      await user.type(scan, LOT_NO);

      expect(await screen.findByText(t.flow.work.planReached)).toBeInTheDocument();
      expect(
        within(actionBarNow()).getByRole('button', { name: t.flow.woClose.button }),
      ).toBeInTheDocument();
      expect(stub.workOrderReads.length).toBeGreaterThan(readsBeforeComplete);
    });

    it('LOT 기준 수량보다 많이 치면 막지 않고 한 줄로 알린다', async () => {
      const writes: Request[] = [];
      const stub = staleProgressRoutes(writes, { completed: false });
      const user = userEvent.setup();
      renderScreen(writes, stub.routes);

      const good = await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' });
      await waitFor(() => expect(good).toBeEnabled());
      await user.clear(good);
      await user.type(good, '20');

      expect(await screen.findByText(/기준 수량/)).toHaveTextContent('12');
      expect(screen.getByText(/기준 수량/)).toHaveTextContent('8');
      await waitFor(() => expect(outputNow()).toBeEnabled());
    });

    it('작업지시 잔량을 넘는 안내가 서면 LOT 기준 수량 안내는 두지 않는다', async () => {
      const writes: Request[] = [];
      const stub = staleProgressRoutes(writes, { completed: false });
      const user = userEvent.setup();
      renderScreen(writes, stub.routes);

      const good = await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' });
      await waitFor(() => expect(good).toBeEnabled());
      await user.clear(good);
      await user.type(good, '30');

      expect(await screen.findByText(/초과 생산도 등록할 수 있습니다/)).toBeInTheDocument();
      expect(screen.queryByText(/기준 수량/)).toBeNull();
    });
  });

  it('남은 LOT 이 없으면 무엇이 문제이고 어디서 무엇을 할지 말한다', async () => {
    renderScreen(
      [],
      [
        {
          match: (request) => pathOf(request) === '/trace/lots',
          respond: () => jsonResponse({ items: [], page: { page: 1, size: 1, total: 0 } }),
        },
      ],
    );

    expect(await screen.findByText(NO_LOT_TEXT)).toBeInTheDocument();
  });

  it.each([
    ['두 건 이상', [lotRow(LOT_ID, LOT_NO), lotRow(NEXT_LOT_ID, NEXT_LOT_NO)]],
    [
      '이미 마감된 한 건',
      [{ ...lotRow(LOT_ID, LOT_NO), completedAt: '2026-10-22T09:00:00+09:00' }],
    ],
  ])('서버가 현재 LOT 을 하나로 정하지 못하면(%s) 쓰지 않고 막는다', async (_case, items) => {
    renderScreen(
      [],
      [
        {
          match: (request) =>
            pathOf(request) === '/trace/lots' &&
            new URL(request.url).searchParams.get('completed') !== 'true',
          respond: () => jsonResponse({ items, page: { page: 1, size: 20, total: items.length } }),
        },
      ],
    );

    const lotNos = items.map((item) => item.lotNo).join(', ');
    expect(await screen.findByText(t.flow.currentLot.unreliable(lotNos))).toBeInTheDocument();
    expect(
      screen.queryByLabelText(t.flow.quantity.actual, { selector: 'input' }),
    ).not.toBeInTheDocument();
    expect(outputNow()).toBeDisabled();
  });

  it('다시 읽은 현재 LOT 을 쓸 수 없으면 앞서 읽은 LOT 도 쓰지 않는다', async () => {
    let items = [lotRow(LOT_ID, LOT_NO)];
    const { queryClient } = renderScreen(
      [],
      [
        {
          match: (request) =>
            pathOf(request) === '/trace/lots' &&
            new URL(request.url).searchParams.get('completed') !== 'true',
          respond: () => jsonResponse({ items, page: { page: 1, size: 20, total: items.length } }),
        },
      ],
    );
    expect(
      await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' }),
    ).toBeInTheDocument();

    items = [lotRow(LOT_ID, LOT_NO), lotRow(NEXT_LOT_ID, NEXT_LOT_NO)];
    await queryClient.invalidateQueries({ queryKey: productionFlowKeys.currentLot(WORK_ORDER_ID) });

    expect(
      await screen.findByText(t.flow.currentLot.unreliable(`${LOT_NO}, ${NEXT_LOT_NO}`)),
    ).toBeInTheDocument();
    expect(screen.queryByText(LOT_NO)).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText(t.flow.quantity.actual, { selector: 'input' }),
    ).not.toBeInTheDocument();
    expect(outputNow()).toBeDisabled();
  });

  it('현재 LOT 을 못 불러오면 다시 시도할 길을 준다', async () => {
    let attempts = 0;
    const user = userEvent.setup();
    renderScreen(
      [],
      [
        {
          match: (request) =>
            pathOf(request) === '/trace/lots' &&
            new URL(request.url).searchParams.get('currentOnly') === 'true',
          respond: () => {
            attempts += 1;
            return attempts === 1
              ? jsonResponse({ message: '합성 실패' }, { status: 500 })
              : jsonResponse({
                  items: [lotRow(LOT_ID, LOT_NO)],
                  page: { page: 1, size: 1, total: 1 },
                });
          },
        },
      ],
    );

    expect(await screen.findByText(t.flow.currentLot.loadFailed)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.flow.retry }));

    await waitFor(() => expect(screen.queryByText(t.flow.currentLot.loadFailed)).toBeNull());
    expect(attempts).toBe(2);
  });
});

describe('ProductionFlowScreen — 보조 동작 자리', () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
    Object.defineProperty(window, 'pop', {
      configurable: true,
      value: { rendition: { save: vi.fn().mockResolvedValue('/tmp/lot.prn') } },
    });
  });

  afterEach(() => {
    globalThis.localStorage.clear();
    Reflect.deleteProperty(window, 'pop');
  });

  const bar = () => screen.getByRole('region', { name: messages.screenPatterns.actionBar.region });
  const findLotPane = (): Promise<HTMLElement> =>
    screen.findByRole('region', { name: t.flow.rounds.title });

  it('[작업 중단]은 머리줄에 없고, 현재 LOT 구획에 [부품 교체]가 없고(맨 위 [러닝체인지]와 같은 일), 실적 전에는 이른 마감을 두지 않는다', async () => {
    renderScreen([]);

    const header = screen.getAllByRole('banner')[0] as HTMLElement;
    const lotPane = await findLotPane();
    await within(bar()).findByRole('button', { name: messages.workStart.actions.cancelStart });
    expect(screen.queryByRole('button', { name: '부품 교체' })).toBeNull();
    expect(within(lotPane).queryByRole('button', { name: t.flow.woClose.button })).toBeNull();
    expect(within(bar()).queryByRole('button', { name: t.flow.woClose.button })).toBeNull();
    expect(within(header).queryByRole('button', { name: '작업 중단' })).toBeNull();
    expect(
      within(bar())
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([messages.workStart.actions.cancelStart, t.flow.output.saveAndIssue]);
    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    expect(output).not.toHaveAccessibleDescription();
  });

  it('작업이 시작되고 실적이 있으면 작업 줄에 이른 [작업지시 마감]이 선다', async () => {
    renderScreen(
      [],
      [
        {
          match: (request) =>
            pathOf(request) === `/production/work-orders/${String(WORK_ORDER_ID)}`,
          respond: () =>
            jsonResponse({
              workOrderId: WORK_ORDER_ID,
              workOrderNo: 'WO-SYN-001',
              productionPlanId: 1,
              routingOperationId: 1,
              itemId: 101,
              itemCode: 'ITEM-SYN-01',
              orderQty: 12,
              uomId: 1,
              workOrderTypeCode: 'NORMAL',
              statusCode: 'IN_PROGRESS',
              priorityNo: 1,
              progress: { goodQty: 5, varianceQty: 7, completionJudgmentCode: 'UNDER' },
            }),
        },
      ],
    );

    const early = await within(bar()).findByRole('button', { name: t.flow.woClose.button });
    expect(early).not.toHaveClass('primary');
    expect(
      within(bar())
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([t.flow.correction.button, t.flow.woClose.button, t.flow.output.saveAndIssue]);
    const lotPane = await findLotPane();
    expect(within(lotPane).queryByRole('button', { name: t.flow.woClose.button })).toBeNull();
  });

  const workOrderWith = (statusCode: string, progress: Record<string, unknown>): StubRoute => ({
    match: (request) => pathOf(request) === `/production/work-orders/${String(WORK_ORDER_ID)}`,
    respond: () =>
      jsonResponse({
        workOrderId: WORK_ORDER_ID,
        workOrderNo: 'WO-SYN-001',
        productionPlanId: 1,
        routingOperationId: 1,
        itemId: 101,
        itemCode: 'ITEM-SYN-01',
        orderQty: 12,
        uomId: 1,
        workOrderTypeCode: 'NORMAL',
        statusCode,
        priorityNo: 1,
        progress,
      }),
  });

  it('양품·불량을 모두 0 으로 정정해도 실적 행이 있으면 [수량 정정]이 남는다', async () => {
    renderScreen(
      [],
      [
        workOrderWith('IN_PROGRESS', { goodQty: 0, defectQty: 0, varianceQty: 12 }),
        {
          match: (request) => pathOf(request) === '/production/production-results',
          respond: () => jsonResponse({ items: [], page: { page: 1, size: 1, total: 1 } }),
        },
      ],
    );

    expect(
      await within(await actionBar()).findByRole('button', { name: t.flow.correction.button }),
    ).toBeInTheDocument();
  });

  it('마감된 작업지시에는 [수량 정정]을 두지 않는다', async () => {
    renderScreen([], [workOrderWith('CLOSED', { goodQty: 5, defectQty: 1 })]);

    await screen.findByText(t.flow.work.closed);
    expect(screen.queryByRole('button', { name: t.flow.correction.button })).toBeNull();
  });

  it('마감된 LOT 이 없으면 「마감 0 / 전체」와 지금 LOT 한 줄을 보인다', async () => {
    renderScreen([]);

    const rounds = await screen.findByRole('region', { name: t.flow.rounds.title });
    expect(await within(rounds).findByText(t.flow.rounds.progress(0, 1))).toBeInTheDocument();
    expect(within(rounds).getByText(t.flow.rounds.states.current)).toBeInTheDocument();
  });

  it('남은 LOT이 없으면 하단 바 주 동작이 [작업지시 마감]이고 현재 LOT 구획에는 두지 않는다', async () => {
    renderScreen(
      [],
      [
        {
          match: (request) => pathOf(request) === '/trace/lots',
          respond: () => jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } }),
        },
      ],
    );

    await screen.findByText(NO_LOT_TEXT);
    expect(
      await within(bar()).findByRole('button', { name: t.flow.woClose.button }),
    ).toBeInTheDocument();
    expect(within(bar()).queryByRole('button', { name: t.flow.output.issue })).toBeNull();
    const lotPane = await findLotPane();
    expect(within(lotPane).queryByRole('button', { name: t.flow.woClose.button })).toBeNull();
  });
});

describe('ProductionFlowScreen — [추가 투입]은 투입 탭으로', () => {
  const bar = () => screen.getByRole('region', { name: messages.screenPatterns.actionBar.region });

  it('작업 줄에 [추가 투입]이 없다', async () => {
    renderScreen([]);

    await within(bar()).findByRole('button', { name: CONFIRM });
    expect(within(bar()).queryByRole('button', { name: t.flow.work.extraInput.action })).toBeNull();
  });
});

describe('ProductionFlowScreen — 단말 역할 안내', () => {
  const processesRoute = (canInputMaterial: boolean): StubRoute => ({
    match: (request) => pathOf(request) === '/mdm/terminals/10/processes',
    respond: () =>
      jsonResponse({
        items: [
          {
            processId: 20,
            canInputResult: true,
            canPrintLabel: true,
            canCompleteWork: true,
            canInputMaterial,
          },
        ],
      }),
  });

  const finishedLotsRoute: StubRoute = {
    match: (request) => pathOf(request) === '/trace/lots',
    respond: (request) => {
      const query = new URL(request.url).searchParams;
      const done = {
        lotId: LOT_ID,
        lotNo: LOT_NO,
        itemId: 101,
        lotTypeCode: 'PRODUCTION',
        plantId: 1,
        initialQty: 12,
        uomId: 1,
        sourceTypeCode: 'WORK_ORDER',
        sourceId: WORK_ORDER_ID,
        statusCode: 'NORMAL',
        lifecycleStatusCode: 'ACTIVE',
        completedAt: '2026-12-18T09:00:00+07:00',
      };
      const items = query.get('currentOnly') === 'true' ? [] : [done];
      return jsonResponse({ items, page: { page: 1, size: 20, total: items.length } });
    },
  };

  it('자재 투입 기능이 없는 단말은 실적 입력이 끝나면 실적 입력만 하는 단말이라고 크게 알린다', async () => {
    renderScreen([], [processesRoute(false), finishedLotsRoute]);

    expect(await screen.findByText(t.flow.work.resultOnly.title)).toBeInTheDocument();
    expect(screen.getByText(t.flow.work.resultOnly.body)).toBeInTheDocument();
  });

  it('입력할 LOT 이 남았으면 실적 전용 안내를 두지 않는다', async () => {
    renderScreen([], [processesRoute(false)]);

    await screen.findByLabelText(t.flow.quantity.actual, { selector: 'input' });
    expect(screen.queryByText(t.flow.work.resultOnly.title)).toBeNull();
  });

  it('자재 투입도 하는 단말은 실적 입력이 끝나도 역할 안내를 두지 않는다', async () => {
    renderScreen([], [processesRoute(true), finishedLotsRoute]);

    await screen.findByText(t.flow.work.finishedNoLot);
    expect(screen.queryByText(t.flow.work.resultOnly.title)).toBeNull();
  });
});
