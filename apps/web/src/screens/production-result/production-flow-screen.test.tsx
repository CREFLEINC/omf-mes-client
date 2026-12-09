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

/* 보내지 않은 입력은 세션 저장소에 남는다(`input-draft`) — 앞 시험이 치던 값이 다음 시험에서 되살아나지 않게 비운다. */
beforeEach(() => {
  globalThis.sessionStorage.clear();
});
afterEach(() => {
  globalThis.sessionStorage.clear();
});

const LOT_ID = 90101;
const LOT_NO = 'LOT-SYN-0001';
/** 상세 조회가 내려주는 판 번호. 마감이 `If-Match` 로 되돌려 보내야 하는 값이다(#1005). */
const LOT_ETAG = '"7"';
const WORK_ORDER_ID = 701;
const WORK_SESSION_ID = 8801;
const pathOf = (request: Request): string => new URL(request.url).pathname;
/* LOT이 없을 때 단계 본문의 한 줄. 하단 바는 [작업지시 마감]의 사유나 마감 안내를 말한다. */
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
  /*
   * 열린 작업 세션. **자동 종료의 대상이다** — 마지막 LOT 을 마감하면 이 세션을 닫는다.
   * 이 줄이 없으면 세션 조회가 스텁에 걸리지 않아 다른 시험까지 함께 넘어진다.
   */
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
  /*
   * ⭐ **마감이 실을 낙관적 잠금 값의 출처다**(#1005). 이 줄이 없으면 `If-Match` 가 비고
   *    마감이 아예 나가지 않는다 — 전에는 헤더만 빠진 채 «성공»했다.
   */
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

/** 서버가 그림을 내주지 못하는 상태. 클라이언트가 막던 시절과 달리 요청은 나가고 500 이 온다. */
const renderScreen = (
  writes: Request[],
  extraRoutes: StubRoute[] = [],
  options: {
    workerNo?: string | null;
    route?: string;
    strict?: boolean;
    processes?: { processId: number }[];
    /** 화면 이동을 `router.state.location` 으로 잴 때(#480). */
    dataRouter?: boolean;
  } = {},
) => {
  /*
   * ⚠ **`StrictMode` 는 선택으로 둔다.** POP 앱은 실제로 `StrictMode` 아래서 돌고
   *   (`app/pop-main.tsx`), 개발 모드의 이중 실행이 **효과로 쓰기를 내보내는 자리**를 정확히
   *   때린다. 되돌릴 수 없는 전이를 그렇게 내보내는 곳만 이 길로 잰다.
   */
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

/*
 * 작업 줄 단계 버튼(사용자 지시 2026-11-19, omf-all-around#481): ① 실적 입력(양품 · 불량 한 화면) [확인] →
 * ② 라벨 스캔 [이전] + 그 단계의 일. ① 의 [확인]이 종전 [LOT 라벨 출력]이다 — 실적 저장 → 발행 → 인쇄가 여기서 나간다.
 */
const CONFIRM = messages.common.confirm;
const actionBarNow = (): HTMLElement =>
  screen.getByRole('region', { name: messages.screenPatterns.actionBar.region });
const actionBar = async (): Promise<HTMLElement> =>
  screen.findByRole('region', { name: messages.screenPatterns.actionBar.region });
/** ① [확인](저장 버튼). */
const outputNow = (): HTMLElement => within(actionBarNow()).getByRole('button', { name: CONFIRM });
/** ① [확인](저장 버튼)을 찾는다. */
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

  /*
   * 저장 → 발행 → 그림 → 인쇄 → 보고가 한 줄로 이어지고, 그 끝에서 스캔 칸이 열린다.
   * 한때 클라이언트가 생산 LOT 라벨의 그림 요청을 막아 여기서 멎었다(WIP-CHAIN-01 D1) —
   * 스캔이 열리지 않으면 `:complete` 로 가는 길이 없으므로, 그 이어짐을 여기서 고정한다.
   */
  /* 사번이 없으면 실적을 받지 않는다. 들어오자마자 사번 입력 창을 열고 하단 바가 사번을 말한다(PI-17). */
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

    /* 인쇄까지 끝나면 스캔 칸이 열린다 — 여기서부터 LOT 마감으로 갈 수 있다. */
    await waitFor(() => {
      expect(screen.getByLabelText(t.flow.scan.label)).toBeEnabled();
    });
  });

  /*
   * 실적 입력과 불량 등록은 한 화면이다(omf-all-around#481). 단계는 ① 실적 입력 → ② 라벨 스캔 둘이고, 불량 줄은
   * 미리 만들지 않는다. ② 는 ① 의 [확인](저장)으로만 열린다.
   */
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
    /* ① 에서는 단계 줄에 누를 곳이 없고 [이전]도 없다. */
    expect(within(steps).queryAllByRole('button')).toHaveLength(0);
    expect(within(actionBarNow()).queryByRole('button', { name: t.flow.work.toGood })).toBeNull();
    expect(screen.getByLabelText(t.flow.quantity.actual)).toHaveValue('12');
    const defects = screen.getByRole('region', { name: t.flow.defects.title });
    /* 이 작업지시에는 불량 유형이 없다 — 미리 펼칠 줄도 없다. */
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
    /* ② 에서는 끝난 ① 만 눌러 돌아간다. */
    expect(
      within(screen.getByRole('list', { name: t.flow.work.stepsLabel }))
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([`✓${t.flow.work.steps.input}`]);
  });

  /* ② 에도 [이전]이 있다(사용자 지시 2026-11-19). 실적은 이미 보냈으므로 ① 은 보기만 하고, 다시 보내지 않는다. */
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
    const good = screen.getByLabelText(t.flow.quantity.actual);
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

  /* 다른 라벨을 읽으면 방금 출력한 LOT 번호를 대며 그 라벨을 찾으라고 한다 — 마감은 나가지 않는다(#295 시안). */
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

  /* 라벨을 낸 뒤에는 [LOT 라벨 재출력]과 「입력한 실적」이 선다(사용자 지시 2026-11-16). */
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

    /* 이 단계의 할 일은 라벨 스캔이다 — 재인쇄는 빨간 주 버튼이 아니다. */
    expect(screen.getByRole('button', { name: t.flow.output.reprint })).not.toHaveClass('primary');
    await user.click(screen.getByRole('button', { name: t.flow.output.reprint }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByLabelText(t.flow.scan.label)).toBeEnabled());

    /*
     * 재출력은 찍기만 한다 — 실적·발행을 새로 만들지 않고 인쇄 결과도 다시 보고하지 않는다. 서버는 성공으로
     * 잠긴 발행에 두 번째 보고를 거절해, 보고하면 「결과를 보내지 못했습니다」가 떴다(실측 2026-11-16).
     */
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
      /* 정정 뒤 다시 읽은 LOT 누계 — 같은 LOT 의 다른 실적 5 를 더해 15 다(실적 한 건의 배분 10 이 아니다). */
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
    /* 유형 없이 남은 불량 몫은 「유형 없음」으로 적는다. */
    expect(screen.getByText(`${t.flow.work.untypedDefect} 2 EA`)).toBeInTheDocument();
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
      /* 정정 뒤 다시 읽기가 실패한다. */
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
    /* 정정 전 누계(12)를 정정된 값처럼 고쳐 쓰지 않는다 — 다시 읽기 전 그대로다. */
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

    /* 리뷰 지적 2026-11-16 — 프린터가 고장 나도 손에 든 라벨로 빠져나올 수 있어야 한다. */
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
        /* 한 쪽 5건씩 묻는다(사용자 지시 2026-11-16). */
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
    /* LOT별 현황이 읽는 작업지시 LOT 전부 — 마감하면 그 LOT 이 마감으로 바뀐다. */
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

    /* LOT별 현황의 그 LOT 줄 상태가 「마감 완료」다. */
    const rounds = screen.getByRole('region', { name: t.flow.rounds.title });
    expect(await within(rounds).findByText(t.flow.currentLot.justCompleted)).toBeInTheDocument();

    /* 아무 버튼이나 누르면(누르는 순간) 거둔다. */
    fireEvent.pointerDown(screen.getAllByRole('button')[0]!);
    expect(screen.queryByText(t.flow.currentLot.justCompleted)).not.toBeInTheDocument();
  });

  /*
   * ⛔ **라벨 수량은 수량 칸이 아니라 «실제로 올라간 실적»에서 온다**(리뷰 지적 2026-09-16).
   *    수량 칸은 LOT 이 서면 계획 수량(`initialQty`)으로 미리 채워진다 — 큐에 들어 있던 실적이
   *    적용되는 경로에서는 작업자가 그 칸을 손대지 않으므로, 칸을 읽으면 **실제 보고 수량이
   *    아니라 계획 수량이 라벨에 찍힌다.** 종이는 되돌릴 수 없다.
   *
   *    그래서 이 시험은 계획 수량(12)과 큐에 든 실적(7)을 **일부러 다르게** 둔다. 두 값이 같으면
   *    두 경로가 구분되지 않아 결함이 드러나지 않는다.
   */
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

    /* 50 × 30 표 — 이름표 `QTY` 옆 칸에 값만 적는다(12-04 규격). */
    expect(command).toContain('"7 EA"');
    expect(command).not.toContain('"12 EA"');
  });

  /*
   * ⛔ **라벨은 화면이 짜고 서버 그림은 받지 않는다**(사용자 지시 2026-09-16 · `label-tspl`).
   *    이 배선이 되돌려지면 100 × 60 mm 좌표로 그려진 판이 다시 나가 80 × 30 mm 라벨지에서
   *    잘린다 — 화면은 「인쇄 완료」로 보이므로 시험이 없으면 되돌림을 아무도 못 잡는다.
   */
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

    /* ⛔ 바이트가 TSPL 이면 형식도 TSPL 이다 — 셸 사정이 정하지 않는다. */
    expect(format).toBe('tspl');
    expect(command.startsWith('SIZE 50 mm,30 mm')).toBe(true);
    expect(command).toContain(`,M2,"${LOT_NO}"`);
    /* 생산 LOT 번호는 맨 아래 줄에 그 글 그대로(12-04 규격). */
    expect(command).toContain(`"${LOT_NO}"\r\n`);
  });

  /* 피처 016 — 현재 LOT 이 공정 반제품이면 라벨 첫 줄에 공정 순번을 적는다(D-8). */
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

  /*
   * ⭐ **라벨은 화면이 직접 짠다**(사용자 지시 2026-09-16 · `label-tspl`). 서버에서 그림을 받는
   * 걸음이 사라져 이 시험의 옛 전제(`renditionFailed`)는 더 일어나지 않는다 — 같은 원칙을
   * **프린터로 보내다 실패한** 자리에서 잰다. 다시 눌러도 **같은 멱등 키로 같은 실패 사유만**
   * 다시 보고한다(둘 다 `outcome: FAILED` 라 슬롯이 같다).
   */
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

  /**
   * ⛔ **상세가 늦게 닿아도 이미 적용된 실적을 덮지 않는다**(#1095).
   *
   * 양품 누계의 출처가 목록에서 상세로 옮겨졌다. 목록만 먼저 닿은 순간에는 초기수량이 서지만,
   * 상세가 늦게 닿아도 **끝내 서버의 누계로 되돌아와야 한다.** 그러지 않으면 작업자가 초기수량을
   * 그대로 저장해 실적이 두 번 올라간다 — 되돌릴 수 없는 쓰기다.
   */
  it('상세가 늦게 닿아도 이미 적용된 양품 누계가 초기수량에 덮이지 않는다', async () => {
    const writes: Request[] = [];
    let releaseDetail = (): void => {
      /* 아래 Promise 가 곧바로 덮어쓴다 — 실행기는 동기이므로 이 몸통은 불리지 않는다. */
    };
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

    await screen.findByLabelText(t.flow.quantity.actual);
    releaseDetail();

    /* 서버 누계가 닿으면 실적 입력 칸은 닫힌다(라벨 스캔 단계). 현재 LOT 진행 줄은 두지 않는다(2026-11-16). */
    await waitFor(() => {
      expect(screen.queryByLabelText(t.flow.quantity.actual)).not.toBeInTheDocument();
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
    /* 양품 누계는 상세에만 실린다(#1095) — 목록에 얹으면 화면이 읽지 못한다. */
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
    /* 사용자 결정 2026-11-16 — 단말은 서버에서 불량 기록을 읽지 못하므로 보낸 줄을 단말에 기억한다. */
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
    /* 양품 누계는 상세에만 실린다(#1095) — 목록에 얹으면 화면이 읽지 못한다. */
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

    /* 실적이 서버에 있으면 라벨 스캔 단계로 연다. 실적 입력 칸은 없다(다시 올릴 길이 없다). */
    expect(await screen.findByText(t.flow.work.enteredGood('8', 'EA'))).toBeInTheDocument();
    expect(screen.queryByLabelText(t.flow.quantity.actual)).not.toBeInTheDocument();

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
    /* 주 동작은 잠긴다. 사유는 결과 줄 하나가 말하고 하단에 되풀이하지 않는다(사용자 지시 2026-11-16). */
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

    /*
     * 이 시험의 핵심은 **새 발행 기록을 만들지 않고 기존 이력으로 재인쇄만 한다**는 것이다.
     * 실적 저장 한 번 · 신규 발행 0회 · 재인쇄 결과 보고 한 번으로 잰다.
     */
    await waitFor(() => {
      expect(
        writes.filter((request) => pathOf(request) === '/app/document-issues/44001:report-print'),
      ).toHaveLength(1);
    });
    /* 인쇄까지 끝나면 스캔 칸이 열린다 — 여기서부터 LOT 마감으로 갈 수 있다. */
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

  /*
   * 인쇄가 끝나면 스캔 칸이 열리고, 라벨 번호를 읽으면 **버튼 없이 곧바로** 마감이 나간다.
   * 막힘을 걷기 전에는 이 갈래에 이를 수 없었다(WIP-CHAIN-01 D1).
   */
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
    /* 마감은 낙관적 잠금 토큰을 싣는다 — 없으면 요청 자체를 보내지 않는다. */
    const complete = writes.find((request) => pathOf(request).endsWith(':complete'));
    expect(complete?.headers.get('If-Match')).not.toBeNull();
  });

  /*
   * LOT별 현황(사용자 지시 2026-12-09) — 작업지시의 LOT 마다 기준 · 양품 · 불량 · 상태. 양품 · 불량은 실적의 LOT
   * 배분으로 세고, 불량만 등록한 실적은 「LOT 없이 등록한 불량」으로 따로 보인다.
   */
  it('LOT별 현황은 No. 와 LOT 마다 기준 · 양품 · 불량 · 상태, 합계를 보인다', async () => {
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
        .slice(1)
        .map((row) =>
          within(row)
            .getAllByRole('cell')
            .map((cell) => cell.textContent),
        );
    await waitFor(() =>
      expect(rows()).toEqual([
        ['1', '12', '12', '2', t.flow.rounds.states.done],
        ['2', '12', '0', '0', t.flow.rounds.states.current],
        ['3', '12', '-', '-', t.flow.rounds.states.waiting],
      ]),
    );
    /* 지금 LOT 줄을 강조한다. */
    expect(within(rounds).getAllByRole('row')[2]).toHaveAttribute('aria-current', 'step');
    /* 불량만 등록한 실적은 따로 한 줄 · 합계에는 들어간다. */
    const foot = within(rounds).getAllByRole('table')[1] as HTMLElement;
    expect(
      within(foot).getByRole('rowheader', { name: t.flow.rounds.unassigned }).closest('tr'),
    ).toHaveTextContent('3');
    expect(
      within(foot).getByRole('rowheader', { name: t.flow.rounds.total }).closest('tr'),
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

    /*
     * ⛔⛔ **`IDENTIFICATION_TAG` 발행은 서버가 항상 422 `STATE_LOCKED` 로 거부한다**
     * (대응표 P1 「공용 문서 발행」 · I-27 마감 결정 · `screen.tsx` 의
     * `IDENTIFICATION_TAG_ISSUE_LOCKED`). 원래 이 시험은 부족분 1001장을 1000장·1장으로
     * 나눠 두 번의 개체 생성으로 잇는 것을 쟀다 — 그 발행 동작 자체를 잠갔으므로 단추는
     * 계속 비활성이고, 개체 생성(`POST /trace/serial-numbers`)도 그 뒤(`POST
     * /app/document-issues`)도 나가지 않는다.
     */
    /* 늘 쓸 수 없는 동작은 잠근 채 두지 않고 화면에서 뺀다(C-4). 발행 현황만 남는다. */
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

    /*
     * ⛔⛔ **`IDENTIFICATION_TAG` 발행은 서버가 항상 422 `STATE_LOCKED` 로 거부한다**
     * (대응표 P1 「공용 문서 발행」· I-27 마감 결정 · `screen.tsx` 의
     * `IDENTIFICATION_TAG_ISSUE_LOCKED`). 원래 이 시험은 「복구」 단추가 미발행 개체만 골라
     * `POST /app/document-issues` 로 인식표 발행 기록을 복구하는 것을 쟀다 — 그 발행 동작을
     * 잠갔으므로 단추는 계속 비활성이고, 눌러도(막혀 있어 실제로는 반응하지 않지만) 그
     * 요청은 나가지 않는다.
     */
    /* 재출력 선택, 재출력, 복구는 늘 잠긴 동작이라 화면에서 뺀다(C-4). 인쇄가 덜 된 현황은 남는다. */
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

/**
 * 잔여수량 초과 — **막지도 되묻지도 않고 «말한다»**(✓확정 QA #27 「초과 달성」 · 사용자 결정
 * 2026-09-11 · #1040).
 *
 * ⛔ **저장 단추를 끄는 것으로 재지 않는다.** 끄면 현장이 초과분을 등록할 길이 없어져, 설계가
 * 허용한 동작을 화면이 막는 것이 된다.
 * ⛔ **확인 팝업이 서지 않는 것도 함께 잰다** — 되묻는 형태로 되돌아가면 이 시험이 문다.
 */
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

  /** 잔여를 바꿔 끼운다 — 화면의 기본 수량(LOT 초기수량 12)이 잔여를 넘게 만든다. */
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
    /* 저장 전에는 잔여 12, 저장 뒤 다시 읽으면 서버가 12/12 를 정상(달성)으로 판정한다. */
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

  /*
   * 서버 #1305 — 실적 등록 응답에 작업지시 진척이 실려 오면 그 값을 바로 쓴다. 저장 뒤 작업지시 다시 읽기가 늦거나
   * 닿지 않아도 「계획 수량 달성」이 선다(2026-12-09 마감 버튼 늦게 선 버그).
   */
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
    /* 저장 뒤의 작업지시 다시 읽기는 끝나지 않는다 — 화면이 달성을 말한다면 응답의 진척을 쓴 것이다. */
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

  /*
   * 계획을 달성해도 LOT이 남으면 [작업지시 마감]이 주 동작이고 [생산 라벨 출력]은 테두리로 남는다.
   * 그 버튼이 잠기면 「남은 일」이 마감 안내 뒤에 잠긴 사유를 잇는다(C-4).
   */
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
    /* 달성 사실은 오른쪽 위 파란 안내 줄이, 막힌 이유는 하단 바가 말한다(개선 명세 ④-1). */
    expect(await screen.findByText(t.flow.work.planReached)).toBeInTheDocument();
    /* 프린터는 ① 의 [확인](저장 → 라벨 출력)에서 본다(omf-all-around#481). */
    const output = await findOutput();
    expect(output).toBeDisabled();
    /* 프린터가 없다는 사실은 공통 메뉴 맨 위 줄 프린터 칩 한 곳만 말한다(#291) — 하단에 같은 말을 두지 않는다. */
    expect(screen.getAllByTitle(t.flow.work.printerNone)).toHaveLength(1);
    expect(screen.queryByText(t.flow.work.printerNone)).not.toBeInTheDocument();
    expect(output).not.toHaveAccessibleDescription();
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
    /* 잔여 2 인데 기본 수량이 12 다 — 10 을 넘는다. */
    renderScreen(writes, [workOrderWith({ goodQty: 10, varianceQty: 2 })]);

    expect(await screen.findByText(t.overrun.notice('10 EA', '2 EA'))).toBeInTheDocument();

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    await user.click(output);

    /*
     * ⛔ 손짓 한 번으로 끝난다 — 되묻는 팝업이 끼어들지 않는다.
     *
     * ⚠ 건수는 **흐름이 멎은 뒤에** 센다. `waitFor` 로 1 에 닿는 순간 재면 뒤따라 오는 둘째
     *    요청을 놓친다 — 되돌릴 수 없는 쓰기라 멎은 자리에서 센다(이 파일 맨 앞 시험과 같다).
     *
     * ⚠ **멎는 자리는 스캔 칸이다.** 인쇄까지 끝나면 스캔이 열리고 거기서 멎는다 — 이 시험이
     *    재는 것은 **초과를 말하는 것과 저장이 그대로 나가는 것**이고 그 둘은 인쇄와 무관하다.
     */
    await waitFor(() => {
      expect(screen.getByLabelText(t.flow.scan.label)).toBeEnabled();
    });

    expect(savedCount(writes)).toBe(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  /* 경계 — 잔여와 «같은» 수량은 초과가 아니다. 여기서 말하면 정상 작업마다 경고가 선다. */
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

  /*
   * 이미 지시를 넘겨 만든 지시는 `varianceQty` 가 **음수**로 온다(「지시 − 양품 누계」).
   * ⛔ 그 수를 그대로 적으면 「잔여 -4 EA」가 되어 음수를 수량으로 읽게 된다.
   */
  it('잔여가 이미 0 아래면 0 으로 세우고, 뺄셈을 보이지 않는다', async () => {
    const writes: Request[] = [];
    renderScreen(writes, [workOrderWith({ goodQty: 16, varianceQty: -4 })]);

    /* 초과 안내는 양품을 치는 ① 에 선다. */
    const go = await within(await actionBar()).findByRole('button', { name: CONFIRM });
    await waitFor(() => expect(go).toBeEnabled());

    /* W/O 실적은 「실적 / 지시」로 보이고 잔량은 0 이하라 두지 않는다(C-21). */
    expect(
      screen.getByText(t.flow.work.workOrderProgressText('16', '12', 'EA')),
    ).toBeInTheDocument();
    expect(screen.queryByText(/잔량 /u)).not.toBeInTheDocument();
    expect(await screen.findByText(t.overrun.noticeNoRemaining)).toBeInTheDocument();
    expect(screen.queryByText(/-4/u)).not.toBeInTheDocument();
  });

  /*
   * ⚠ 진척이 없으면 잔여는 **0 이 아니라 «모른다»**다. 모르는 것으로 막지도, 경고하지도
   * 않는다 — 대신 모른다는 사실을 화면이 적는다.
   */
  it('잔여를 받지 못하면 경고하지 않고, 잔량과 W/O 실적 줄을 두지 않는다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [workOrderWith(undefined)]);

    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    /* 값이 없으면 그 줄을 숨긴다(C-10). 0 으로 그리면 잔량이 없다는 뜻이 된다. */
    expect(screen.queryByText(/잔량 /u)).not.toBeInTheDocument();
    expect(screen.queryByText(t.flow.work.workOrderProgress)).not.toBeInTheDocument();
    expect(screen.queryByText(/초과 달성/u)).not.toBeInTheDocument();

    await user.click(output);
    await waitFor(() => expect(savedCount(writes)).toBe(1));
  });

  /* 공통 [화면 이동]으로 오면 작업지시가 없다 — 할 일까지 말해야 고장으로 읽히지 않는다(#1151). */
  it('작업지시 없이 들어오면 하단 바가 작업 지시 목록에서 고르라고 말한다', async () => {
    renderScreen([], [], { route: '/pop/production-result' });

    expect(await screen.findByText(t.flow.next.noWorkOrder)).toBeInTheDocument();
    expect(outputNow()).toBeDisabled();
  });

  it('작업지시를 받고 들어오면 그 안내를 세우지 않는다', async () => {
    renderScreen([]);

    await screen.findByText(/WO-SYN-001/u);

    expect(screen.queryByText(t.flow.next.noWorkOrder)).not.toBeInTheDocument();
  });
});

/* 긴급 W/O 에서 넘어오면 긴급 표식이 머리줄에 남는다(`P-02-12` §5-1 · #1147). */
describe('ProductionFlowScreen — 긴급 표식', () => {
  const emergencyWorkOrder: StubRoute = {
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
        workOrderTypeCode: 'EMERGENCY',
        statusCode: 'IN_PROGRESS',
        priorityNo: 1,
        progress: { goodQty: 0, varianceQty: 12 },
      }),
  };

  /* W/O·공정·긴급은 머리줄이 아니라 왼쪽 구획 제목 아래 이름표 칸에 선다(#291 · #295 시안). */
  const header = async (): Promise<HTMLElement> =>
    (await screen.findByText(/WO-SYN-001/)).closest('dd') as HTMLElement;

  it('긴급 작업지시면 상자 제목에 긴급을 세운다', async () => {
    renderScreen([], [emergencyWorkOrder]);

    expect(
      await within(await header()).findByText(messages.popChrome.header.emergency),
    ).toBeInTheDocument();
  });

  it('긴급이 아니면 세우지 않는다', async () => {
    renderScreen([]);

    await header();

    expect(
      within(await header()).queryByText(messages.popChrome.header.emergency),
    ).not.toBeInTheDocument();
  });
});

/*
 * ## 작업 세션 자동 종료
 *
 * 마지막 LOT 을 마감하면 세션이 닫힌다. 안 닫히면 관리웹의 W/O 마감이 `409
 * OPEN_SESSION_EXISTS` 로 막혀, 현장은 다 끝냈는데 지시가 영영 열려 있다.
 *
 * ⛔ **사람이 누르는 [세션 종료]는 이 화면 것이 아니다** — `P-02-10`(작업 중단) 소관이다.
 *    여기서 재는 것은 «저절로 닫히는가»뿐이다.
 */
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

  /**
   * 마감 전에는 LOT 한 건을 주고, **마감이 나간 뒤부터는 빈 목록**을 준다 — 「선발행 LOT 이
   * 더 없다」가 그 모양이다.
   */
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

  /** 발행 → 인쇄 → 스캔까지 몰고 가 LOT 하나를 마감시킨다. */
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

    /* 귀속 사번과 멱등 키는 계약이 «필수»로 둔 헤더다 — 없으면 서버가 거부한다. */
    expect(end.headers.get('X-Worker-No')).toBe('100029');
    expect(end.headers.get('Idempotency-Key')).not.toBeNull();

    /*
     * ⛔ **`stopReasonCode` 를 싣지 않는다** — 계약이 「비우기로 정했다」로 못박은 칸이다
     *    (A-21 · A-25). 자리가 있다고 채우면 정한 것을 화면이 되돌린다.
     */
    const body = (await end.json()) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(['endedAt']);

    /*
     * ⛔ **잘 닫힌 것은 말하지 않는다**(사용자 지시 2026-09-16). 「생산할 LOT이 없습니다」가
     *    이미 서 있으므로 성공 안내를 얹지 않는다 — 요청이 나갔다는 사실로 잰다.
     */
    expect(screen.queryByRole('button', { name: t.flow.session.retry })).not.toBeInTheDocument();
  });

  it('생산할 LOT 이 남아 있으면 세션을 닫지 않는다', async () => {
    const writes: Request[] = [];
    /* 마감해도 목록이 마르지 않는다 — 이 작업지시에 선발행 LOT 이 더 달려 있는 경우다. */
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

  /*
   * ⛔ **「아직 못 보냈다」에는 빠져나갈 길이 있어야 한다**(재리뷰 지적). 세션을 못 찾아 멈춘
   *    것은 요청을 «한 번도 보내지 않은» 상태라 오류가 없다 — 그것을 「다시 눌러도 같다」로
   *    읽으면, 다시 읽으면 풀릴 일에 「종료할 수 없습니다」를 띄우고 길까지 막는다.
   *    이 자리를 지키는 화면 감지기가 없어 앞 회차에 구멍이 그대로 났다.
   */
  it('세션을 못 찾아 못 닫았으면 재시도 단추가 뜬다', async () => {
    const writes: Request[] = [];
    const state = { completed: false };
    /* 옆 단말(99) 세션이 «중단» 중이다 — 작업자가 일부러 걸어 둔 상태라 닫을 대상이 없다(#381 뒤에도). */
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
    /* 중단 세션은 닫지 않는다 — 요청 자체가 나가지 않았다. */
    expect(writes.some((request) => pathOf(request).endsWith(':end'))).toBe(false);
  });

  /*
   * 단말 분리(피처 017): 「작업 시작」 단말(99)이 세션을 열고 이 단말(10)이 마지막 LOT 을 마감한다. 이 단말
   * 세션만 찾으면 시작 단말 세션이 남아 W/O 마감이 막힌다 — 옆 단말의 진행 중 세션을 닫는다(omf-all-around#381).
   */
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

  /* 작업 시작 없이 들어와 열린 세션이 아예 없으면 닫을 것이 없다 — 경고하지 않는다(사용자 지시 2026-11-16). */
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

    /* 마지막 LOT 을 마감했으니 「작업지시 마감 또는 불량 등록」 안내다(omf-all-around#477). */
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

    /* 권한이 없으면 스캔 칸 자체가 잠긴다 — 마감에 이를 길이 없고, 따라서 세션도 닫히지 않는다. */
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

    /*
     * ⭐ **같은 키로 다시 보낸다.** 앞 시도가 서버에 닿았는지 모르는 채 새 키로 보내면 서버가
     *    두 요청을 묶어 주지 못해, 되돌릴 수 없는 전이가 두 번 실행될 여지가 생긴다(C-1 #5).
     */
    const ends = writes.filter((request) => pathOf(request) === END_PATH);
    expect(ends).toHaveLength(2);
    expect(ends[0]?.headers.get('Idempotency-Key')).toBe(ends[1]?.headers.get('Idempotency-Key'));

    /* 닫히고 나면 안내가 사라진다 — 잘 된 것은 말하지 않는다. */
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: t.flow.session.retry })).not.toBeInTheDocument();
    });
  });

  /*
   * ⚠ **「이미 종료됨」이 실제로 어느 코드로 오는지는 «미실증»이다**(리뷰 지적 ⑦). 여기서는
   *   스텁이 400 + `STATE_LOCKED` 로 답하도록 «정해» 두고 화면이 그것을 접는지만 잰다. 계약은
   *   이 경로에 409 도 두므로, 실서버가 409 로 답하면 이 시험은 통과하면서 화면은 다른 갈래로
   *   간다 — 다만 그 갈래도 「다시 눌러도 같다」로 접히므로 재시도를 권하지는 않는다.
   */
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
    /* 이미 닫혀 있으면 원하던 상태가 이미 섰다 — 실패로 말하지 않으므로 재시도도 권하지 않는다. */
    expect(screen.queryByRole('button', { name: t.flow.session.retry })).not.toBeInTheDocument();
  });
});

/*
 * ⭐ **세션 종료가 두 번 나가면 안 된다.** 되돌릴 수 없는 전이라, 방아쇠가 두 번 당겨지면
 *    서버가 같은 세션을 두 번 닫으려 든다. POP 은 실제로 `StrictMode` 아래서 돌고
 *    (`app/pop-main.tsx`), 그 이중 실행이 **효과로 쓰기를 내보내는 이 자리**를 정확히 때린다.
 */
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

  /*
   * ⛔ **열어 보기만 해서는 닫히지 않는다.** 이미 다 돌린 작업지시를 열면 「생산할 LOT 이
   *    없습니다」가 처음부터 떠 있는데, 그 상태만 보고 닫으면 남이 돌리던 세션을 구경하던
   *    단말이 끊는다. 닫는 근거는 «이 단말이 마지막 LOT 을 마감했다»는 사실이다.
   */
  /*
   * ⛔ **넣을 LOT 이 없으면 수량을 받지 않는다**(사용자 지시 2026-09-16). 실적은 LOT 에 붙는
   *    값이라 받을 그릇이 없는데, 칸이 열려 있으면 작업자가 수를 쳐 넣고 아무 일도 일어나지
   *    않는 것을 본다. 「0보다 큰 수량을 입력하세요」도 이 상태에서는 틀린 말이다 — 값이
   *    잘못된 것이 아니라 넣을 곳이 없다.
   */
  it('생산할 LOT 이 없으면 수량 칸과 숫자판을 두지 않고 수량 오류를 말하지 않는다', async () => {
    const writes: Request[] = [];
    const emptyLots: StubRoute = {
      match: (request) => pathOf(request) === '/trace/lots',
      respond: () => jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } }),
    };

    renderScreen(writes, [emptyLots]);

    await screen.findByText(NO_LOT_TEXT);

    /* 받을 그릇이 없으면 양품 칸을 두지 않는다. 늘 잠긴 칸을 두지 않는다(C-4). */
    expect(screen.queryByLabelText(t.flow.quantity.actual)).not.toBeInTheDocument();
    expect(screen.queryByText(t.flow.quantity.invalid)).not.toBeInTheDocument();
    expect(screen.getByText(t.flow.work.noLot)).toBeInTheDocument();
    /*
     * 불량만 등록하는 화면이다 — 「실적 입력」 제목 없이 불량 구획만 선다. 이 공정에는 불량 유형이 없어 미리 펼칠
     * 줄도 없다(유형이 있으면 미리 펼친 첫 줄을 숫자판이 받는다 — 아래 「생산할 LOT이 없어도」).
     */
    expect(
      screen.queryByRole('heading', { name: t.flow.work.steps.input }),
    ).not.toBeInTheDocument();
    const defects = screen.getByRole('region', { name: t.flow.defects.title });
    expect(within(defects).queryAllByRole('listitem')).toHaveLength(0);
    /* 생산할 LOT 이 없으면 하단 주 버튼은 [작업지시 마감] 하나다 — [LOT 라벨 출력]은 두지 않는다(개선 명세 ④-2). */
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

/*
 * PQC 는 이 화면에 띄우지 않는다(P-02-04 개선 명세 §1 · 앞선 분할(omf-all-around#107)을 거둔다). 의뢰가 있든
 * 없든 실적이 전체 폭을 쓰고, 정보 영역에 PQC 줄·[검사]도 없다. 검사는 「PQC 제품 검사」(P-02-13)에서 한다.
 */
/*
 * 프린터는 머리줄 칩에서 고른다(개선 명세 ⑤). 고른 프린터는 이 화면 열쇠로 단말에 기억하고, 셸이 고른 프린터를
 * 받을 때만 셸 인쇄에 이름을 싣는다 — 받지 못하는 옛 설치본에는 싣지 않는다(자재 LOT 라벨과 같은 규칙).
 */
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
          /* 셸이 있으면 프린터 목록은 셸이 말한다(`terminalPrinters`). */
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
    /* 「프린터 선택」 창: 줄을 누르고 [선택](사용자 지시 2026-11-19). 모든 줄에 같은 「이 프린터로 나갑니다」를 붙이지 않는다. */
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

  /*
   * 맨 위 줄에서 이 단말이 고른 프린터(`pop-printer-choice`, 단말 코드마다 기억)를 발행의 `printerName` 으로 쓴다.
   * 셸이 고른 프린터를 받지 못하면 셸 인쇄에는 이름을 싣지 않는다(종전 규칙 그대로).
   */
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

    expect(await screen.findByLabelText(t.flow.quantity.actual)).toBeInTheDocument();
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
            /* 미리 펼치는 유형은 여섯이다 — 일곱째부터는 [불량 추가]로 더한다. */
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

  /*
   * 자주 나는 유형 여섯은 처음부터 줄로 서 있다(사용자 지시 2026-12-09) — 줄을 누르거나 수량 칸에 바로 친다.
   * 나머지는 [불량 추가] → 유형 선택 창에서 고른다.
   */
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
    await screen.findByRole('region', { name: t.flow.defects.title });
  };
  /* 불량 구획은 ① 실적 입력에 양품 칸과 함께 있다(omf-all-around#481). */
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

    /* 미리 펼친 여섯 유형이 줄로 서 있다 — 대분류가 하나라 줄에는 상세 이름만 보인다. */
    expect(within(defectSection()).getAllByRole('listitem')).toHaveLength(6);
    expect(defectRow('긁힘')).toHaveTextContent('긁힘');
    expect(defectRow('긁힘')).not.toHaveTextContent('외관');
    /* 줄을 누르면 키패드가 그 줄의 수량 칸에 친다. */
    await user.click(defectRow('긁힘'));
    await user.click(screen.getByRole('button', { name: '3' }));
    expect(defectQty('긁힘')).toHaveValue('3');
    expect(within(defectSection()).getByText(t.flow.defects.total('3 EA'))).toBeInTheDocument();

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
    const good = await screen.findByLabelText(t.flow.quantity.actual);
    await waitFor(() => expect(good).toBeEnabled());
    await user.clear(good);
    await user.type(good, '0');
    await user.type(defectQty('찍힘'), '2');

    /* 양품 없이 불량만이면 ① 의 [확인]이 라벨 없이 불량만 등록한다(사용자 지시 2026-11-16 · 2026-11-19, omf-all-around#481). */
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
    /* 줄은 그대로 두고 수량만 비운다. */
    expect(defectQty('찍힘')).toHaveValue('');
  });

  /*
   * 입력 중에 다른 화면에 다녀오면 치던 값이 지워졌다(사용자 지시 2026-12-10). 같은 작업자 · 같은 작업지시 · 같은 LOT
   * 이면 떠날 때의 양품 수량 · 불량 수량을 그대로 되살린다.
   */
  it('다른 화면에 다녀와도 보내지 않은 양품 · 불량 수량이 남는다', async () => {
    const user = userEvent.setup();
    const first = renderScreen([], defectRoutes);
    const good = await screen.findByLabelText(t.flow.quantity.actual);
    await waitFor(() => expect(good).toBeEnabled());
    await user.clear(good);
    await user.type(good, '7');
    await user.type(defectQty('찍힘'), '2');
    first.unmount();

    renderScreen([], defectRoutes);
    await openDefectStep();
    await waitFor(() => expect(screen.getByLabelText(t.flow.quantity.actual)).toHaveValue('7'));
    expect(defectQty('찍힘')).toHaveValue('2');
  });

  it('다른 작업자로 들어오면 앞사람이 치던 값을 되살리지 않는다', async () => {
    const user = userEvent.setup();
    const first = renderScreen([], defectRoutes);
    const good = await screen.findByLabelText(t.flow.quantity.actual);
    await waitFor(() => expect(good).toBeEnabled());
    await user.clear(good);
    await user.type(good, '7');
    first.unmount();

    renderScreen([], defectRoutes, { workerNo: '100030' });
    await openDefectStep();
    await waitFor(() => expect(screen.getByLabelText(t.flow.quantity.actual)).toHaveValue('12'));
  });

  it('보낸 입력은 다녀와도 다시 서지 않는다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    const first = renderScreen(writes, defectRoutes);
    const good = await screen.findByLabelText(t.flow.quantity.actual);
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

  /* [불량 등록]은 확인 창을 거친다 — 취소하면 저장하지 않고 줄도 그대로다(사용자 지시 2026-11-16). */
  it('불량만 등록은 확인 창에서 [등록]을 눌러야 저장한다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, defectRoutes);
    const good = await screen.findByLabelText(t.flow.quantity.actual);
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
    /* 미리 펼친 유형은 후보에 없다. */
    expect(
      within(dialog)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([defectName('흑점'), defectName('기포')]);
    await user.click(within(dialog).getByRole('option', { name: defectName('흑점') }));

    const rows = within(defectSection()).getAllByRole('listitem');
    expect(rows).toHaveLength(7);
    expect(rows[6]).toHaveAccessibleName(defectName('흑점'));
    await user.click(screen.getByRole('button', { name: '4' }));
    expect(defectQty('흑점')).toHaveValue('4');
    /* 더한 줄만 뺄 수 있다. */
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

  /*
   * omf-all-around#477 — 작업을 끝내 LOT 이 없으면(마감된 LOT 이 있음) 불량 칸을 펼치지 않고 [작업지시 마감]으로
   * 이끈다. [불량 등록]을 누르면 미리 펼친 유형 줄이 선 불량 칸이 열리고 숫자판은 첫 줄을 받는다.
   */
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
    /* 계획량 미달이어도 「불량 등록만 가능」이라 하지 않는다 — 마감도 할 수 있다. */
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
        screen.getByRole('group', { name: messages.popUniform.keypad.region }),
      ).toHaveTextContent(defectName('긁힘')),
    );
    expect(
      within(actionBarNow()).getByRole('button', { name: t.flow.woClose.button }),
    ).toBeInTheDocument();
  });

  /* 넣을 LOT이 없어도(마지막 LOT을 마감한 뒤 등) 불량만은 등록할 수 있다. */
  it('생산할 LOT이 없어도 불량만 저장할 수 있다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    const emptyLots: StubRoute = {
      match: (request) => pathOf(request) === '/trace/lots',
      respond: () => jsonResponse({ items: [], page: { page: 1, size: 20, total: 0 } }),
    };
    renderScreen(writes, [emptyLots, ...defectRoutes]);
    await screen.findByText(NO_LOT_TEXT);

    expect(screen.queryByLabelText(t.flow.quantity.actual)).not.toBeInTheDocument();
    await user.click(defectRow('찍힘'));
    /* 키보드 없는 단말도 화면 숫자판으로 불량 수량을 넣는다. */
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
    const good = await screen.findByLabelText(t.flow.quantity.actual);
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
    /* 잠그지 않는다 — 바로 다음 불량을 넣을 수 있다. */
    expect(
      within(defectSection()).getByRole('combobox', { name: t.flow.defects.type }),
    ).toBeEnabled();
    expect(JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY) ?? '[]')).toHaveLength(1);
    vi.restoreAllMocks();
  });

  it('키패드는 고른 칸에 치고, 그 칸을 이름으로 말한다', async () => {
    const user = userEvent.setup();
    renderScreen([], defectRoutes);
    const good = await screen.findByLabelText(t.flow.quantity.actual);
    await waitFor(() => expect(good).toBeEnabled());

    await user.click(defectRow('긁힘'));
    /* 맨 오른쪽 「수량」 키패드가 지금 넣는 칸을 이름으로 말한다(#295 규칙 8). */
    const keypad = () => screen.getByRole('group', { name: messages.popUniform.keypad.region });
    expect(keypad()).toHaveTextContent('외관 › 긁힘');
    await user.click(screen.getByRole('button', { name: '5' }));
    expect(defectQty('긁힘')).toHaveValue('5');

    /* 같은 화면의 양품 칸을 누르면 숫자판은 양품 칸에 친다(omf-all-around#481). 불량 줄은 그대로다. */
    await user.click(good);
    expect(keypad()).toHaveTextContent(t.flow.quantity.actual);
    /* 「.」 키 자리는 늘 있고, 정수 단위(EA)에서는 눌리지 않는다(사용자 지시 2026-11-16). */
    expect(screen.getByRole('button', { name: '.' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: '1' }));
    expect(good).toHaveValue('121');
    expect(defectQty('긁힘')).toHaveValue('5');

    /* 불량 수량 칸을 다시 누르면 숫자판은 그 줄에 친다. */
    await user.click(defectQty('긁힘'));
    expect(keypad()).toHaveTextContent('외관 › 긁힘');
    await user.click(screen.getByRole('button', { name: '3' }));
    expect(defectQty('긁힘')).toHaveValue('53');
    expect(good).toHaveValue('121');
  });

  /*
   * 미리 펼친 줄은 수량이 비어 있어도 「불량 없음」이다 — 빨간 테두리도, 잠금도 없다(사용자 지시 2026-12-09).
   * 0 처럼 쓸 수 없는 값을 치면 그 칸만 빨간 테두리로 말하고 출력을 잠근다.
   */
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
    const good = await screen.findByLabelText(t.flow.quantity.actual);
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

    /* 리뷰 지적 2026-11-16 — 거부된 불량은 서버에 없으므로 다시 연 화면에 보이면 안 된다. */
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
    const good = await screen.findByLabelText(t.flow.quantity.actual);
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
    const good = await screen.findByLabelText(t.flow.quantity.actual);
    await waitFor(() => expect(good).toBeEnabled());
    await user.clear(good);
    await user.type(good, '0');
    await user.type(defectQty('긁힘'), '2');
  };

  /*
   * 양품 칸과 불량 줄이 한 화면이다(omf-all-around#481). 양품 0 이면 「0보다 큰 수량」을 말하지만, 불량 줄을 넣기
   * 시작하면 불량만 등록하는 길이라 그 말을 거둔다.
   */
  it('양품 0 안내는 불량 줄을 넣으면 거두고, 불량만 [확인]하면 확인 창을 거친다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, defectRoutes);
    const good = await screen.findByLabelText(t.flow.quantity.actual);
    await waitFor(() => expect(good).toBeEnabled());
    await user.clear(good);
    await user.type(good, '0');
    expect(screen.getByText(t.flow.quantity.invalid)).toBeInTheDocument();

    await user.type(defectQty('긁힘'), '2');
    expect(screen.queryByText(t.flow.quantity.invalid)).not.toBeInTheDocument();

    await user.click(outputNow());
    const dialog = await screen.findByRole('dialog');
    expect(writes.some((write) => pathOf(write) === '/production/production-results')).toBe(false);

    /* 등록하면 「불량을 등록했습니다」만 남고, 양품 0 안내를 다시 세우지 않는다. */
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

    /* 실적 입력이 꺼진 단말은 ① 의 [확인]이 잠기고, 까닭을 그 단추에 잇는다(사용자 지시 2026-11-19). */
    const good = await screen.findByLabelText(t.flow.quantity.actual);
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
  /** 부를 때마다 `next()` 가 그때의 LOT 상태를 낸다 — 마감 거부 뒤 다시 읽는 값을 바꿔 보려고. */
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
            /* 누계 0 이면 화면이 «적용 전»으로 읽는다 — 판정만 서버가 내린 값을 쓴다. */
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

  /* 마감 결과는 라벨 스캔 단계의 한 줄로 말하고, 마감한 LOT의 수량 칸을 다시 열지 않는다(C-21). */
  it('마감하면 결과를 한 줄로 알리고 마감한 LOT 의 양품 수량 칸을 다시 열지 않는다', async () => {
    const writes: Request[] = [];
    const user = userEvent.setup();
    renderScreen(writes, [lotDetailJudged('NORMAL'), completeRoute(writes)]);

    await user.type(await reachScan(user), LOT_NO);
    await waitFor(async () => expect(await completeBodies(writes)).toHaveLength(1));

    expect(await screen.findByText(t.flow.scan.completed)).toBeInTheDocument();
    expect(screen.queryByLabelText(t.flow.quantity.actual)).not.toBeInTheDocument();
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
      /* 화면은 미달로 들고 있었지만, 거부 뒤 다시 읽으면 서버는 이미 정상이다. */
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
      /* 화면은 정상으로 들고 있었지만 서버는 미달로 판정했다. */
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
      /* 실적을 올리면(누계 7) 판정은 미달이다. 올리기 전에는 실적 입력 단계로 연다. */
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
        /* 현재 LOT 조회만 받는다 — LOT별 현황의 전체 LOT 조회는 기본 경로로 간다. */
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

    /* 현재 LOT 번호 줄은 두지 않는다(2026-11-16) — 다음 LOT 의 실적 입력 칸이 다시 열리는 것으로 본다. */
    expect(await screen.findByLabelText(t.flow.quantity.actual)).toBeInTheDocument();
    expect(screen.queryByText(NO_LOT_TEXT)).toBeNull();
    expect(currentOnly.every((value) => value === 'true')).toBe(true);
  });

  /*
   * 2026-12-09 버그 — 지시 1000 을 첫 LOT(기준 200)에 다 넣었는데 남은 LOT 을 다 쓸 때까지 [작업지시 마감]이 서지 않았다.
   * 서버 기록으로는 원인을 못 찾아, 작업지시 진척이 낡아 있어도 마감이 서게 막는다(`close-guard`).
   */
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

    /** 진척은 낡은 채(양품 0 · 미달)로 두고, 실적 목록만 저장을 반영한다. */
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

      const good = await screen.findByLabelText(t.flow.quantity.actual);
      await waitFor(() => expect(good).toBeEnabled());
      await user.clear(good);
      await user.type(good, String(ORDER_QTY));
      await user.click(outputNow());

      /* ② 라벨 스캔 — 서버 진척은 0 이지만 실적 목록에 양품이 있어 테두리 [작업지시 마감]이 선다. */
      const scan = await screen.findByLabelText(t.flow.scan.label);
      await waitFor(() => expect(scan).toBeEnabled());
      expect(
        await within(actionBarNow()).findByRole('button', { name: t.flow.woClose.button }),
      ).toBeInTheDocument();
      const readsBeforeComplete = stub.workOrderReads.length;
      await user.type(scan, LOT_NO);

      /* 다음 LOT ① — 계획 달성으로 보고 [작업지시 마감]이 주 동작, 「계획 수량 달성」 안내가 선다. */
      expect(await screen.findByText(t.flow.work.planReached)).toBeInTheDocument();
      expect(
        within(actionBarNow()).getByRole('button', { name: t.flow.woClose.button }),
      ).toBeInTheDocument();
      /* LOT 을 마감하면 작업지시 진척을 다시 읽는다. */
      expect(stub.workOrderReads.length).toBeGreaterThan(readsBeforeComplete);
    });

    it('LOT 기준 수량보다 많이 치면 막지 않고 한 줄로 알린다', async () => {
      const writes: Request[] = [];
      const stub = staleProgressRoutes(writes, { completed: false });
      const user = userEvent.setup();
      renderScreen(writes, stub.routes);

      const good = await screen.findByLabelText(t.flow.quantity.actual);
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

      const good = await screen.findByLabelText(t.flow.quantity.actual);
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
    expect(screen.queryByLabelText(t.flow.quantity.actual)).not.toBeInTheDocument();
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
    expect(await screen.findByLabelText(t.flow.quantity.actual)).toBeInTheDocument();

    items = [lotRow(LOT_ID, LOT_NO), lotRow(NEXT_LOT_ID, NEXT_LOT_NO)];
    await queryClient.invalidateQueries({ queryKey: productionFlowKeys.currentLot(WORK_ORDER_ID) });

    expect(
      await screen.findByText(t.flow.currentLot.unreliable(`${LOT_NO}, ${NEXT_LOT_NO}`)),
    ).toBeInTheDocument();
    expect(screen.queryByText(LOT_NO)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(t.flow.quantity.actual)).not.toBeInTheDocument();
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

/*
 * 보조 동작의 자리(사용자 결정 2026-10-28). 늘 쓸 수 있는 동작은 머리줄, 대상에 딸린 동작은 그 정보 곁,
 * 다음 단계는 「남은 일」과 주 동작이 낸다. 하단 바의 채움 버튼은 늘 하나다.
 */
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
  /* 왼쪽 「현재 LOT」 구획 — 제목은 품목 이름이라 「마감된 LOT」 목록이 든 구획으로 찾는다. */
  const findLotPane = async (): Promise<HTMLElement> =>
    (await screen.findByRole('region', { name: t.flow.rounds.title })).parentElement?.closest(
      'section',
    ) as HTMLElement;

  /* #291 — [작업 중단]은 머리줄에서 뺐다. 작업 중단 화면은 공통 메뉴의 탭으로 간다. */
  it('[작업 중단]은 머리줄에 없고, 현재 LOT 구획에 [부품 교체]가 없고(맨 위 [러닝체인지]와 같은 일), 실적 전에는 이른 마감을 두지 않는다', async () => {
    renderScreen([]);

    const header = screen.getAllByRole('banner')[0] as HTMLElement;
    const lotPane = await findLotPane();
    /* 작업지시를 받은 뒤에 잰다(종전에는 [부품 교체]가 그 표시였다). */
    await within(bar()).findByRole('button', { name: CONFIRM });
    expect(screen.queryByRole('button', { name: '부품 교체' })).toBeNull();
    /* 마감할 수 없는 상태에서 늘 잠긴 버튼을 두지 않는다(C-3 보조 동작의 자리). */
    expect(within(lotPane).queryByRole('button', { name: t.flow.woClose.button })).toBeNull();
    expect(within(bar()).queryByRole('button', { name: t.flow.woClose.button })).toBeNull();
    expect(within(header).queryByRole('button', { name: '작업 중단' })).toBeNull();
    expect(
      within(bar())
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([t.flow.work.extraInput.action, CONFIRM]);
    /* 입력이 다 되면 하단 바는 비운다 — 「~출력할 수 있습니다」 같은 문장을 두지 않는다(개선 명세 §1). */
    const output = await findOutput();
    await waitFor(() => expect(output).toBeEnabled());
    expect(output).not.toHaveAccessibleDescription();
  });

  /* #295 — 이른 마감은 현재 LOT 구획 아래가 아니라 아래 작업 줄 왼쪽(테두리)에 선다. */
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
    /* 빨간 주 버튼은 ① 의 [확인] 하나 — 이른 마감은 테두리다. */
    expect(early).not.toHaveClass('primary');
    expect(
      within(bar())
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([
      t.flow.work.extraInput.action,
      t.flow.correction.button,
      t.flow.woClose.button,
      CONFIRM,
    ]);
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

    await screen.findByText('WO-SYN-001');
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

/** omf-all-around#480 — 투입 기록이 있는 작업지시는 이 화면으로 바로 온다. 자재를 더 넣을 때는 확인 뒤 자재 투입으로. */
describe('ProductionFlowScreen — [추가 투입](#480)', () => {
  const bar = () => screen.getByRole('region', { name: messages.screenPatterns.actionBar.region });

  it('누르면 확인 창이 서고, [추가 투입]을 누르면 그 작업지시의 자재 투입 화면으로 간다', async () => {
    const rendered = renderScreen([], [], { dataRouter: true });
    const user = userEvent.setup();

    await user.click(
      await within(bar()).findByRole('button', { name: t.flow.work.extraInput.action }),
    );
    const dialog = await screen.findByRole('dialog', { name: t.flow.work.extraInput.title });
    expect(within(dialog).getByText(t.flow.work.extraInput.note)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: t.flow.work.extraInput.confirm }));

    await waitFor(() => {
      expect(rendered.router?.state.location.pathname).toBe('/pop/material-input');
    });
    expect(rendered.router?.state.location.search).toBe(`?workOrderId=${String(WORK_ORDER_ID)}`);
  });

  it('[취소]하면 창만 닫고 이 화면에 남는다', async () => {
    const rendered = renderScreen([], [], { dataRouter: true });
    const user = userEvent.setup();
    const before = rendered.router?.state.location.pathname;

    await user.click(
      await within(bar()).findByRole('button', { name: t.flow.work.extraInput.action }),
    );
    const dialog = await screen.findByRole('dialog', { name: t.flow.work.extraInput.title });
    await user.click(within(dialog).getByRole('button', { name: t.flow.work.extraInput.cancel }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: t.flow.work.extraInput.title })).toBeNull();
    });
    expect(rendered.router?.state.location.pathname).toBe(before);
  });
});
