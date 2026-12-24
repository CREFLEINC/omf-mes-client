import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { ResultCorrectionAction, type ResultCorrectionActionProps } from './result-correction';

const t = messages.productionResult.flow.correction;
const WORK_ORDER_ID = 701;
const LOT_ID = 90101;
const CORRECT = (id: number) => `/production/production-results/${String(id)}:correct`;
const HISTORY_MESSAGE =
  '이 LOT은 이미 입고되어 수량을 정정할 수 없습니다. 입고를 취소한 뒤 정정해 주세요.';
const CLOSED_MESSAGE =
  '이 작업지시는 마감되어 수량을 정정할 수 없습니다. ERP 생산입고가 이미 송신 대기 중입니다.';

const pathOf = (request: Request): string => new URL(request.url).pathname;

const result = (
  productionResultId: number,
  resultSequence: number,
  goodQty: number,
  defectQty: number,
  correctsProductionResultId?: number,
) => ({
  productionResultId,
  productionResultNo: `PR-SYN-${String(productionResultId)}`,
  workOrderId: WORK_ORDER_ID,
  resultSequence,
  goodQty,
  defectQty,
  holdQty: 0,
  scrapQty: 0,
  reworkQty: 0,
  uomId: 1,
  resultSourceCode: 'MANUAL',
  occurredAt: `2026-12-03T0${String(resultSequence)}:00:00+07:00`,
  workerId: 1,
  statusCode: 'RECORDED',
  defects:
    defectQty === 0
      ? []
      : [
          {
            defectRecordId: 1,
            defectCodeId: 31,
            defectCode: 'D31',
            defectName: '긁힘',
            qty: defectQty,
          },
        ],
  lotAllocations:
    goodQty === 0 ? [] : [{ lotId: LOT_ID, lotNo: 'LOT-SYN-0001', allocatedQty: goodQty }],
  ...(correctsProductionResultId === undefined ? {} : { correctsProductionResultId }),
});

const DEFECT_CODES = [
  { defectCodeId: 30, defectCode: 'D30', defectName: '외관', isActive: true },
  {
    defectCodeId: 31,
    defectCode: 'D31',
    defectName: '긁힘',
    parentDefectCodeId: 30,
    isActive: true,
  },
  {
    defectCodeId: 32,
    defectCode: 'D32',
    defectName: '찍힘',
    parentDefectCodeId: 30,
    isActive: true,
  },
];

const RESULTS = [result(5001, 1, 10, 0), result(5002, 2, 9, 0, 5001), result(5003, 3, 6, 1)];

const codeValue = (code: string, codeName: string, displayOrder: number) => ({
  code,
  codeName,
  displayOrder,
  isActive: true,
});

const CORRECT_REASONS = [
  codeValue('MISENTRY', '오기입', 1),
  codeValue('ACTUAL_QTY_DIFF', '실수량 차이', 2),
  codeValue('REJUDGE', '양품·불량 재판정', 3),
  codeValue('DUPLICATE_ENTRY', '중복 입력', 4),
  codeValue('OTHER', '기타', 5),
];

const REISSUE_REASONS = [
  codeValue('PRINT_FAILURE', '인쇄 불량', 1),
  codeValue('RESULT_CORRECTION', '수량 정정', 2),
];

interface Written {
  path: string;
  key: string | null;
  workerNo: string | null;
  body: unknown;
}

const screenError = (message: string) =>
  jsonResponse({ errors: [{ scope: 'screen', code: 'STATE_LOCKED', message }] }, { status: 400 });

const corrected = (body: Record<string, unknown>) => {
  const goodQty = typeof body.goodQty === 'number' ? body.goodQty : 6;
  return jsonResponse(
    {
      ...result(5004, 4, goodQty, 1, 5003),
      lotAllocations: [{ lotId: LOT_ID, lotNo: 'LOT-SYN-0001', allocatedQty: goodQty }],
    },
    { status: 201 },
  );
};

const lotTotals: Record<number, number> = { 90103: 0, 90105: 3 };

const routes = (
  writes: Written[],
  correctResponse: (body: Record<string, unknown>) => Response = corrected,
  results: ReturnType<typeof result>[] = RESULTS,
): StubRoute[] => [
  {
    match: (request) => pathOf(request) === '/production/production-results',
    respond: (request) => {
      const latestOnly = new URL(request.url).searchParams.get('latestOnly') === 'true';
      const replaced = new Set(results.map((row) => row.correctsProductionResultId));
      const items = latestOnly
        ? results.filter((row) => !replaced.has(row.productionResultId))
        : results;
      return jsonResponse({ items, page: { page: 1, size: 200, total: items.length } });
    },
  },
  {
    match: (request) => pathOf(request) === '/quality/defect-codes',
    respond: () =>
      jsonResponse({
        items: DEFECT_CODES,
        page: { page: 1, size: 200, total: DEFECT_CODES.length },
      }),
  },
  {
    match: (request) => pathOf(request) === '/mdm/code-values',
    respond: (request) => {
      const group = new URL(request.url).searchParams.get('codeGroupCode');
      const items = group === 'REISSUE_REASON' ? REISSUE_REASONS : CORRECT_REASONS;
      return jsonResponse({ items, page: { page: 1, size: 100, total: items.length } });
    },
  },
  {
    match: (request) => pathOf(request) === '/trace/lots',
    respond: () =>
      jsonResponse({
        items: [
          { lotId: LOT_ID, lotNo: 'LOT-SYN-0001', lifecycleStatusCode: 'ACTIVE' },
          { lotId: 90102, lotNo: 'LOT-SYN-0002', lifecycleStatusCode: 'WAITING' },
          { lotId: 90109, lotNo: 'LOT-SYN-0009', lifecycleStatusCode: 'VOIDED' },
        ],
        page: { page: 1, size: 50, total: 3 },
      }),
  },
  {
    match: (request) => /^\/trace\/lots\/\d+$/u.test(pathOf(request)),
    respond: (request) => {
      const lotId = Number(pathOf(request).split('/').at(-1));
      return jsonResponse(
        {
          lot: {
            lotId,
            lotNo: `LOT-SYN-${String(lotId).slice(-4)}`,
            uomId: 1,
            lotTypeCode: 'PRODUCT',
            progress: { goodQty: lotTotals[lotId] ?? 4 },
          },
          externalIdentifiers: [],
          holds: [],
        },
        { headers: { ETag: '"3"' } },
      );
    },
  },
  {
    match: (request) => request.method === 'POST',
    respond: async (request) => {
      const path = pathOf(request);
      const body = path.endsWith(':report-print')
        ? null
        : ((await request.clone().json()) as Record<string, unknown>);
      writes.push({
        path,
        key: request.headers.get('Idempotency-Key'),
        workerNo: request.headers.get('X-Worker-No'),
        body,
      });
      if (path.endsWith(':correct')) return correctResponse(body ?? {});
      if (path === '/app/document-issues')
        return jsonResponse(
          {
            items: [
              {
                documentIssueLogId: 7001,
                issueSeq: 2,
                target: { displayName: 'LOT-SYN-0001' },
              },
            ],
          },
          { status: 201 },
        );
      return new Response(null, { status: 204 });
    },
  },
];

const baseProps: ResultCorrectionActionProps = {
  workOrderId: WORK_ORDER_ID,
  workOrderNo: 'WO-SYN-1',
  workerNo: '900028',
  gate: 'allowed',
  isOnline: true,
  pendingCount: 0,
  uomLabel: 'EA',
  decimal: false,
  processId: 20,
  reprint: {
    gate: 'allowed',
    currentLotId: LOT_ID,
    itemCode: 'ITEM-SYN',
    itemName: null,
    uomCodeOf: () => 'EA',
    printerName: 'LP-SYN',
    shellPrinterName: null,
  },
};

const renderAction = (
  routeList: StubRoute[],
  overrides: Partial<ResultCorrectionActionProps> = {},
) =>
  renderWithProviders(<ResultCorrectionAction {...baseProps} {...overrides} />, {
    fetch: createStubFetch(routeList),
  });

type User = ReturnType<typeof userEvent.setup>;

const openEdit = async (user: User): Promise<HTMLElement> => {
  await user.click(screen.getByRole('button', { name: t.button }));
  const pick = await screen.findByRole('dialog', { name: t.title('WO-SYN-1') });
  await user.click(await within(pick).findByRole('radio', { name: t.pick(3) }));
  await user.click(within(pick).getByRole('button', { name: t.next }));
  return screen.findByRole('dialog', { name: t.title('WO-SYN-1') });
};

const chooseReason = async (user: User, dialog: HTMLElement, name: string): Promise<void> => {
  await user.click(
    await within(dialog).findByRole('combobox', { name: new RegExp(t.fields.reason) }),
  );
  await user.click(await screen.findByRole('option', { name }));
};

const submitOf = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: t.submit });

const corrections = (writes: Written[]) =>
  writes.filter((write) => write.path.endsWith(':correct'));

afterEach(() => {
  Reflect.deleteProperty(window, 'pop');
});

describe('ResultCorrectionAction — 정정', () => {
  it('정정 체인의 끝만 고르게 하고, 바꾼 수량과 사유를 작업자 번호와 함께 보낸다', async () => {
    const writes: Written[] = [];
    const onCorrected = vi.fn();
    const user = userEvent.setup();
    renderAction(routes(writes), { onCorrected });

    await user.click(screen.getByRole('button', { name: t.button }));
    const pick = await screen.findByRole('dialog', { name: t.title('WO-SYN-1') });
    expect(await within(pick).findByRole('radio', { name: t.pick(2) })).toBeVisible();
    expect(within(pick).queryByRole('radio', { name: t.pick(1) })).toBeNull();
    expect(within(pick).getByText(t.correctedChip)).toBeVisible();
    expect(within(pick).getByRole('button', { name: t.next })).toBeDisabled();
    await user.click(within(pick).getByRole('radio', { name: t.pick(3) }));
    await user.click(within(pick).getByRole('button', { name: t.next }));

    const dialog = await screen.findByRole('dialog', { name: t.title('WO-SYN-1') });
    const good = within(dialog).getByRole('textbox', { name: t.fields.goodQty });
    expect(good).toHaveValue('6');
    await user.click(
      within(dialog).getByRole('button', { name: messages.popUniform.keypad.clearAll }),
    );
    await user.click(within(dialog).getByRole('button', { name: '5' }));
    expect(good).toHaveValue('5');
    expect(submitOf(dialog)).toBeDisabled();

    await chooseReason(user, dialog, '오기입');
    await waitFor(() => expect(submitOf(dialog)).toBeEnabled());
    await user.click(submitOf(dialog));

    await waitFor(() => expect(corrections(writes)).toHaveLength(1));
    expect(corrections(writes)[0]).toMatchObject({
      path: CORRECT(5003),
      workerNo: '900028',
      body: { reasonCode: 'MISENTRY', goodQty: 5 },
    });
    expect(corrections(writes)[0]?.body).toEqual({ reasonCode: 'MISENTRY', goodQty: 5 });
    expect(corrections(writes)[0]?.key).toBeTruthy();
    expect(await screen.findByText(t.done)).toBeVisible();
    expect(onCorrected).toHaveBeenCalledWith(
      expect.objectContaining({
        lotAllocations: [{ lotId: LOT_ID, lotNo: 'LOT-SYN-0001', allocatedQty: 5 }],
      }),
    );
  });

  it('불량을 고치면 원본 유형 줄을 처음 값으로 두고 고친 유형별 내역을 defects 로 보낸다', async () => {
    const writes: Written[] = [];
    const user = userEvent.setup();
    renderAction(routes(writes));

    const dialog = await openEdit(user);
    const first = within(dialog).getByRole('listitem', { name: t.defects.row(1) });
    expect(within(first).getByRole('combobox', { name: t.defects.type })).toHaveTextContent(
      '외관 › 긁힘',
    );
    const firstQty = within(first).getByRole('textbox', { name: t.defects.qty });
    expect(firstQty).toHaveValue('1');
    await user.clear(firstQty);
    await user.type(firstQty, '2');

    await user.click(within(dialog).getByRole('button', { name: t.defects.add }));
    const second = within(dialog).getByRole('listitem', { name: t.defects.row(2) });
    await user.click(within(second).getByRole('combobox', { name: t.defects.type }));
    await user.click(await screen.findByRole('option', { name: '외관 › 찍힘' }));
    await user.click(within(dialog).getByRole('button', { name: '1' }));
    expect(within(second).getByRole('textbox', { name: t.defects.qty })).toHaveValue('1');

    await chooseReason(user, dialog, '양품·불량 재판정');
    await user.click(submitOf(dialog));

    await waitFor(() => expect(corrections(writes)).toHaveLength(1));
    expect(corrections(writes)[0]?.body).toEqual({
      reasonCode: 'REJUDGE',
      defects: [
        { defectCodeId: 31, qty: 2 },
        { defectCodeId: 32, qty: 1 },
      ],
    });
  });

  it('불량 줄의 유형이 비었으면 보내지 않고 칸 아래에만 까닭을 보인다', async () => {
    const writes: Written[] = [];
    const user = userEvent.setup();
    renderAction(routes(writes));

    const dialog = await openEdit(user);
    await user.click(within(dialog).getByRole('button', { name: t.defects.add }));
    await chooseReason(user, dialog, '오기입');
    await user.click(submitOf(dialog));

    expect(within(dialog).getByText(t.errors.defects)).toBeVisible();
    expect(within(dialog).queryByText(t.failTitle)).toBeNull();
    expect(corrections(writes)).toHaveLength(0);
  });

  it('「기타」는 내용을 적어야 정정이 열리고, 적은 내용을 함께 보낸다', async () => {
    const writes: Written[] = [];
    const user = userEvent.setup();
    renderAction(routes(writes));

    const dialog = await openEdit(user);
    await chooseReason(user, dialog, '기타');
    expect(within(dialog).getByText(t.noteRequiredHint)).toBeVisible();
    expect(submitOf(dialog)).toBeDisabled();

    await user.type(within(dialog).getByPlaceholderText(t.notePlaceholder), 'SYN memo');
    await waitFor(() => expect(submitOf(dialog)).toBeEnabled());
    await user.click(submitOf(dialog));

    await waitFor(() => expect(corrections(writes)).toHaveLength(1));
    expect(corrections(writes)[0]?.body).toEqual({ reasonCode: 'OTHER', note: 'SYN memo' });
  });

  it('실적이 한 쪽(200건)을 넘으면 최근 것만 보인다고 알린다', async () => {
    const user = userEvent.setup();
    renderAction([
      {
        match: (request) => pathOf(request) === '/production/production-results',
        respond: () =>
          jsonResponse({
            items: [result(5003, 3, 6, 1)],
            page: { page: 1, size: 200, total: 201 },
          }),
      },
    ]);

    await user.click(screen.getByRole('button', { name: t.button }));
    const pick = await screen.findByRole('dialog', { name: t.title('WO-SYN-1') });
    expect(await within(pick).findByText(t.truncated(200))).toBeVisible();
  });

  const defectOnly = { ...result(5006, 6, 0, 3), lotAllocations: [] };

  const openResult = async (user: User, sequence: number): Promise<HTMLElement> => {
    await user.click(screen.getByRole('button', { name: t.button }));
    const pick = await screen.findByRole('dialog', { name: t.title('WO-SYN-1') });
    await user.click(await within(pick).findByRole('radio', { name: t.pick(sequence) }));
    await user.click(within(pick).getByRole('button', { name: t.next }));
    return screen.findByRole('dialog', { name: t.title('WO-SYN-1') });
  };

  it('양품이 없던 실적에 양품을 넣으면 LOT 칸이 지금 LOT 으로 서고 lotId 를 함께 보낸다', async () => {
    const writes: Written[] = [];
    const user = userEvent.setup();
    renderAction(routes(writes, corrected, [defectOnly]));

    const dialog = await openResult(user, 6);
    expect(within(dialog).queryByRole('combobox', { name: new RegExp(t.fields.lot) })).toBeNull();
    await user.click(
      within(dialog).getByRole('button', { name: messages.popUniform.keypad.clearAll }),
    );
    await user.click(within(dialog).getByRole('button', { name: '3' }));

    const lot = await within(dialog).findByRole('combobox', { name: new RegExp(t.fields.lot) });
    expect(lot).toHaveTextContent('LOT-SYN-0001');
    await user.click(lot);
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'LOT-SYN-0001',
      'LOT-SYN-0002',
    ]);
    await user.click(screen.getByRole('option', { name: 'LOT-SYN-0001' }));
    await chooseReason(user, dialog, '양품·불량 재판정');
    await user.click(submitOf(dialog));

    await waitFor(() => expect(corrections(writes)).toHaveLength(1));
    expect(corrections(writes)[0]?.body).toEqual({
      reasonCode: 'REJUDGE',
      goodQty: 3,
      lotId: LOT_ID,
    });
  });

  it('화면이 LOT 이 필요 없다고 본 정정을 서버가 REQUIRED 로 막으면 LOT 칸을 열고 그 문구를 칸 아래에 보인다', async () => {
    const writes: Written[] = [];
    const user = userEvent.setup();
    let attempts = 0;
    renderAction(
      routes(
        writes,
        (body) => {
          attempts += 1;
          return attempts === 1
            ? jsonResponse(
                {
                  errors: [
                    {
                      scope: 'field',
                      field: 'lotId',
                      code: 'REQUIRED',
                      message: '양품을 받을 LOT 이 필요합니다(서버)',
                    },
                  ],
                },
                { status: 400 },
              )
            : corrected(body);
        },
        [
          {
            ...result(5006, 6, 0, 3),
            lotAllocations: [{ lotId: LOT_ID, lotNo: 'LOT-SYN-0001', allocatedQty: 0 }],
          },
        ],
      ),
    );

    const dialog = await openResult(user, 6);
    await user.click(
      within(dialog).getByRole('button', { name: messages.popUniform.keypad.clearAll }),
    );
    await user.click(within(dialog).getByRole('button', { name: '3' }));
    expect(within(dialog).queryByRole('combobox', { name: new RegExp(t.fields.lot) })).toBeNull();
    await chooseReason(user, dialog, '양품·불량 재판정');
    await user.click(submitOf(dialog));

    expect(await within(dialog).findByText('양품을 받을 LOT 이 필요합니다(서버)')).toBeVisible();
    expect(corrections(writes)[0]?.body).toEqual({ reasonCode: 'REJUDGE', goodQty: 3 });
    expect(
      await within(dialog).findByRole('combobox', { name: new RegExp(t.fields.lot) }),
    ).toHaveTextContent('LOT-SYN-0001');
    await user.click(submitOf(dialog));

    await waitFor(() => expect(corrections(writes)).toHaveLength(2));
    expect(corrections(writes)[1]?.body).toEqual({
      reasonCode: 'REJUDGE',
      goodQty: 3,
      lotId: LOT_ID,
    });
  });

  it('서버가 lotId 를 INVALID 로 거절하면 LOT 칸을 접고 문구를 보이며, 다음 정정은 lotId 없이 보낸다', async () => {
    const message = '이미 LOT 에 배분된 실적은 LOT 을 고르지 않습니다(서버)';
    const writes: Written[] = [];
    const user = userEvent.setup();
    let attempts = 0;
    renderAction(
      routes(
        writes,
        (body) => {
          attempts += 1;
          return attempts === 1
            ? jsonResponse(
                { errors: [{ scope: 'field', field: 'lotId', code: 'INVALID', message }] },
                { status: 400 },
              )
            : corrected(body);
        },
        [defectOnly],
      ),
    );

    const dialog = await openResult(user, 6);
    await user.click(
      within(dialog).getByRole('button', { name: messages.popUniform.keypad.clearAll }),
    );
    await user.click(within(dialog).getByRole('button', { name: '3' }));
    await within(dialog).findByRole('combobox', { name: new RegExp(t.fields.lot) });
    await chooseReason(user, dialog, '양품·불량 재판정');
    await user.click(submitOf(dialog));

    expect(await within(dialog).findByText(message, { exact: false })).toBeVisible();
    expect(within(dialog).queryByRole('combobox', { name: new RegExp(t.fields.lot) })).toBeNull();
    await user.click(submitOf(dialog));

    await waitFor(() => expect(corrections(writes)).toHaveLength(2));
    expect(corrections(writes)[0]?.body).toMatchObject({ lotId: LOT_ID });
    expect(corrections(writes)[1]?.body).toEqual({ reasonCode: 'REJUDGE', goodQty: 3 });
  });

  it('사유를 고르지 않으면 정정을 보내지 않는다', async () => {
    const writes: Written[] = [];
    const user = userEvent.setup();
    renderAction(routes(writes));

    const dialog = await openEdit(user);
    await within(dialog).findByRole('combobox', { name: new RegExp(t.fields.reason) });
    expect(submitOf(dialog)).toBeDisabled();
    await user.click(submitOf(dialog));
    expect(corrections(writes)).toHaveLength(0);
  });

  it.each([
    ['이력 있는 LOT', HISTORY_MESSAGE],
    ['마감된 작업지시', CLOSED_MESSAGE],
  ])('%s 이면 서버 문구를 그대로 보이고 창에 머문다', async (_case, message) => {
    const writes: Written[] = [];
    const user = userEvent.setup();
    renderAction(routes(writes, () => screenError(message)));

    const dialog = await openEdit(user);
    await user.click(
      within(dialog).getByRole('button', { name: messages.popUniform.keypad.clearAll }),
    );
    await user.click(within(dialog).getByRole('button', { name: '3' }));
    await chooseReason(user, dialog, '실수량 차이');
    await user.click(submitOf(dialog));

    expect(await within(dialog).findByText(message, { exact: false })).toBeVisible();
    expect(screen.queryByText(t.done)).toBeNull();
    expect(screen.queryByRole('region', { name: t.reprint.title })).toBeNull();
  });

  it('보내지 못한 실적이 있으면 단추를 막고 까닭을 잇는다', () => {
    renderAction(routes([]), { pendingCount: 2 });
    expect(screen.getByRole('button', { name: t.button })).toBeDisabled();
    expect(screen.getByRole('button', { name: t.button })).toHaveAccessibleDescription(
      t.blocked.pending(2),
    );
  });
});

const overCheck = messages.productionResult.flow.overCheck;
const cancelText = t.cancelResult;
const CANCEL = (id: number) => `/production/production-results/${String(id)}:cancel`;

const resultCheckRoute = (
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
    materialShortage?: {
      items: {
        itemId: number;
        itemCode: string;
        itemName: string;
        uomId: number;
        uomCode: string;
        requiredQty: number;
        heldQty: number;
        shortageQty: number;
      }[];
    } | null;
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

const wipShortageText = messages.productionResult.flow.wipShortageCheck;

const cancelRoute = (
  writes: Written[],
  respond: () => Response = () =>
    jsonResponse(
      {
        ...result(5004, 4, 0, 0, 5003),
        cancelled: true,
        lotAllocations: [{ lotId: LOT_ID, lotNo: 'LOT-SYN-0001', allocatedQty: 0 }],
      },
      { status: 201 },
    ),
): StubRoute => ({
  match: (request) => request.method === 'POST' && pathOf(request).endsWith(':cancel'),
  respond: async (request) => {
    writes.push({
      path: pathOf(request),
      key: request.headers.get('Idempotency-Key'),
      workerNo: request.headers.get('X-Worker-No'),
      body: await request.clone().json(),
    });
    return respond();
  },
});

const openCancel = async (user: User): Promise<HTMLElement> => {
  await user.click(screen.getByRole('button', { name: t.button }));
  const pick = await screen.findByRole('dialog', { name: t.title('WO-SYN-1') });
  await user.click(await within(pick).findByRole('radio', { name: t.pick(3) }));
  await user.click(within(pick).getByRole('button', { name: cancelText.button }));
  return screen.findByRole('dialog', { name: t.title('WO-SYN-1') });
};

const cancelSubmitOf = (dialog: HTMLElement) =>
  within(dialog).getByRole('button', { name: cancelText.submit });

describe('ResultCorrectionAction — 정정 저장 전 초과 확인', () => {
  it('양품을 늘려 지시 수량을 넘으면 묻고, [저장]이면 정정한다', async () => {
    const writes: Written[] = [];
    const seen: URL[] = [];
    const user = userEvent.setup();
    renderAction([
      resultCheckRoute(seen, { orderQty: 12, goodQty: 16, projectedGoodQty: 19, overQty: 7 }),
      ...routes(writes),
    ]);

    const dialog = await openEdit(user);
    await user.click(
      within(dialog).getByRole('button', { name: messages.popUniform.keypad.clearAll }),
    );
    await user.click(within(dialog).getByRole('button', { name: '9' }));
    await chooseReason(user, dialog, '실수량 차이');
    await user.click(submitOf(dialog));

    const ask = await screen.findByRole('dialog', { name: overCheck.title });
    expect(ask).toHaveTextContent(overCheck.lead('12 EA', '19 EA', '7 EA'));
    expect(seen[0]?.searchParams.get('goodQty')).toBe('9');
    expect(seen[0]?.searchParams.get('productionResultId')).toBe('5003');
    expect(corrections(writes)).toHaveLength(0);

    await user.click(within(ask).getByRole('button', { name: overCheck.save }));
    await waitFor(() => expect(corrections(writes)).toHaveLength(1));
    expect(corrections(writes)[0]?.body).toEqual({ reasonCode: 'ACTUAL_QTY_DIFF', goodQty: 9 });
  });

  it('양품을 줄이는 정정은 묻지 않는다', async () => {
    const writes: Written[] = [];
    const seen: URL[] = [];
    const user = userEvent.setup();
    renderAction([
      resultCheckRoute(seen, { orderQty: 12, goodQty: 16, projectedGoodQty: 15, overQty: 3 }),
      ...routes(writes),
    ]);

    const dialog = await openEdit(user);
    await user.click(
      within(dialog).getByRole('button', { name: messages.popUniform.keypad.clearAll }),
    );
    await user.click(within(dialog).getByRole('button', { name: '5' }));
    await chooseReason(user, dialog, '오기입');
    await user.click(submitOf(dialog));

    await waitFor(() => expect(corrections(writes)).toHaveLength(1));
    expect(seen).toHaveLength(0);
  });
});

describe('ResultCorrectionAction — 정정 저장 전 반제품 확인', () => {
  it('불량만 늘려도 확인을 부르고, 반제품이 모자라면 막는 창을 띄우고 정정하지 않는다', async () => {
    const writes: Written[] = [];
    const seen: URL[] = [];
    const user = userEvent.setup();
    renderAction([
      resultCheckRoute(seen, {
        orderQty: 12,
        goodQty: 16,
        projectedGoodQty: 16,
        overQty: 4,
        wipReconcile: {
          wipInputQty: 17,
          producedQty: 17,
          projectedProducedQty: 18,
          shortageQty: 1,
        },
      }),
      ...routes(writes),
    ]);

    const dialog = await openEdit(user);
    const first = within(dialog).getByRole('listitem', { name: t.defects.row(1) });
    const firstQty = within(first).getByRole('textbox', { name: t.defects.qty });
    await user.clear(firstQty);
    await user.type(firstQty, '2');
    await chooseReason(user, dialog, '양품·불량 재판정');
    await user.click(submitOf(dialog));

    const notice = await screen.findByRole('dialog', { name: wipShortageText.title });
    expect(notice).toHaveTextContent(wipShortageText.lead('17 EA', '18 EA', '1 EA'));
    expect(seen[0]?.searchParams.get('defectQty')).toBe('2');
    expect(seen[0]?.searchParams.get('productionResultId')).toBe('5003');
    expect(seen[0]?.searchParams.has('purpose')).toBe(false);
    expect(screen.queryByRole('dialog', { name: overCheck.title })).toBeNull();

    await user.click(within(notice).getByRole('button', { name: wipShortageText.ok }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: wipShortageText.title })).toBeNull();
    });
    expect(corrections(writes)).toHaveLength(0);
  });

  it('늘린 정정에 자재가 모자라면 자재 부족 창을 띄우고 정정하지 않는다', async () => {
    const writes: Written[] = [];
    const seen: URL[] = [];
    const user = userEvent.setup();
    const material = messages.productionResult.flow.materialShortageCheck;
    renderAction([
      resultCheckRoute(seen, {
        orderQty: 12,
        goodQty: 16,
        projectedGoodQty: 16,
        overQty: 4,
        materialShortage: {
          items: [
            {
              itemId: 901,
              itemCode: 'SCR-01',
              itemName: '나사',
              uomId: 1,
              uomCode: 'EA',
              requiredQty: 72,
              heldQty: 68,
              shortageQty: 4,
            },
          ],
        },
      }),
      ...routes(writes),
    ]);

    const dialog = await openEdit(user);
    const first = within(dialog).getByRole('listitem', { name: t.defects.row(1) });
    const firstQty = within(first).getByRole('textbox', { name: t.defects.qty });
    await user.clear(firstQty);
    await user.type(firstQty, '2');
    await chooseReason(user, dialog, '양품·불량 재판정');
    await user.click(submitOf(dialog));

    const notice = await screen.findByRole('dialog', { name: material.title });
    expect(within(notice).getByRole('row', { name: /SCR-01/u })).toHaveTextContent('4 EA');
    expect(screen.queryByRole('dialog', { name: overCheck.title })).toBeNull();

    await user.click(within(notice).getByRole('button', { name: material.ok }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: material.title })).toBeNull();
    });
    expect(corrections(writes)).toHaveLength(0);
  });

  it('불량만 늘린 정정은 반제품이 넉넉하면 초과를 묻지 않고 정정한다', async () => {
    const writes: Written[] = [];
    const seen: URL[] = [];
    const user = userEvent.setup();
    renderAction([
      resultCheckRoute(seen, {
        orderQty: 12,
        goodQty: 16,
        projectedGoodQty: 16,
        overQty: 4,
        wipReconcile: {
          wipInputQty: 30,
          producedQty: 17,
          projectedProducedQty: 18,
          shortageQty: 0,
        },
      }),
      ...routes(writes),
    ]);

    const dialog = await openEdit(user);
    const first = within(dialog).getByRole('listitem', { name: t.defects.row(1) });
    const firstQty = within(first).getByRole('textbox', { name: t.defects.qty });
    await user.clear(firstQty);
    await user.type(firstQty, '2');
    await chooseReason(user, dialog, '양품·불량 재판정');
    await user.click(submitOf(dialog));

    await waitFor(() => expect(corrections(writes)).toHaveLength(1));
    expect(seen).toHaveLength(1);
    expect(screen.queryByRole('dialog', { name: overCheck.title })).toBeNull();
  });
});

describe('ResultCorrectionAction — 실적 취소', () => {
  it('사유를 골라야 취소가 열리고, 사유와 작업자 번호로 보낸 뒤 「취소했습니다」를 보인다', async () => {
    const writes: Written[] = [];
    const onCorrected = vi.fn();
    const user = userEvent.setup();
    renderAction([cancelRoute(writes), ...routes(writes)], { onCorrected });

    const dialog = await openCancel(user);
    expect(within(dialog).getByText(cancelText.lead)).toBeVisible();
    expect(cancelSubmitOf(dialog)).toBeDisabled();

    await chooseCancelReason(user, dialog, '중복 입력');
    await waitFor(() => expect(cancelSubmitOf(dialog)).toBeEnabled());
    await user.click(cancelSubmitOf(dialog));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({
      path: CANCEL(5003),
      workerNo: '900028',
      body: { reasonCode: 'DUPLICATE_ENTRY' },
    });
    expect(writes[0]?.key).toBeTruthy();
    expect(await screen.findByText(cancelText.done)).toBeVisible();
    expect(onCorrected).toHaveBeenCalledWith(expect.objectContaining({ cancelled: true }));
  });

  it('「기타」는 내용을 적어야 취소가 열린다', async () => {
    const writes: Written[] = [];
    const user = userEvent.setup();
    renderAction([cancelRoute(writes), ...routes(writes)]);

    const dialog = await openCancel(user);
    await chooseCancelReason(user, dialog, '기타');
    expect(cancelSubmitOf(dialog)).toBeDisabled();
    expect(within(dialog).getByText(cancelText.noteRequiredHint)).toBeVisible();

    await user.type(within(dialog).getByRole('textbox', { name: t.fields.note }), '다른 W/O');
    await user.click(cancelSubmitOf(dialog));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]?.body).toEqual({ reasonCode: 'OTHER', note: '다른 W/O' });
  });

  it('서버가 막으면 그 문구를 그대로 보이고 창에 머문다', async () => {
    const writes: Written[] = [];
    const user = userEvent.setup();
    renderAction([cancelRoute(writes, () => screenError(HISTORY_MESSAGE)), ...routes(writes)]);

    const dialog = await openCancel(user);
    await chooseCancelReason(user, dialog, '오기입');
    await user.click(cancelSubmitOf(dialog));

    expect(await within(dialog).findByText(HISTORY_MESSAGE, { exact: false })).toBeVisible();
    expect(screen.queryByText(cancelText.done)).toBeNull();
  });

  it('취소한 실적은 「취소됨」으로 보이고 고를 수 없다', async () => {
    const user = userEvent.setup();
    const cancelledRow = { ...result(5004, 4, 0, 0, 5003), cancelled: true };
    renderAction(routes([], corrected, [...RESULTS, cancelledRow]));

    await user.click(screen.getByRole('button', { name: t.button }));
    const pick = await screen.findByRole('dialog', { name: t.title('WO-SYN-1') });
    const radio = await within(pick).findByRole('radio', { name: t.pick(4) });
    expect(radio).toBeDisabled();
    expect(within(pick).getByText(t.cancelledChip)).toBeVisible();
    expect(within(pick).getByRole('button', { name: cancelText.button })).toBeDisabled();
    expect(within(pick).getByRole('button', { name: t.next })).toBeDisabled();
  });
});

const chooseCancelReason = async (user: User, dialog: HTMLElement, name: string) => {
  await user.click(
    await within(dialog).findByRole('combobox', { name: new RegExp(cancelText.reason) }),
  );
  await user.click(await screen.findByRole('option', { name }));
};

describe('ResultCorrectionAction — 라벨 재출력', () => {
  it('정정 직후 현재 LOT 과 「수량 정정」 사유로 다시 발행하고 정정된 수량으로 찍는다', async () => {
    const save = vi.fn(async (_bytes: Uint8Array) => '/tmp/lot.prn');
    Object.defineProperty(window, 'pop', {
      configurable: true,
      value: {
        rendition: { save },
        printers: { capabilities: async () => ({ raw: true }) },
      },
    });
    const writes: Written[] = [];
    const user = userEvent.setup();
    renderAction(routes(writes));

    const dialog = await openEdit(user);
    await chooseReason(user, dialog, '오기입');
    await user.click(submitOf(dialog));

    const reprint = await screen.findByRole('region', { name: t.reprint.title });
    expect(
      await within(reprint).findByRole('combobox', { name: new RegExp(t.reprint.lot) }),
    ).toHaveTextContent('LOT-SYN-0001');
    expect(
      await within(reprint).findByRole('combobox', { name: new RegExp(t.reprint.reason) }),
    ).toHaveTextContent('수량 정정');
    expect(await within(reprint).findByText(t.reprint.qty('4 EA'))).toBeVisible();
    const button = within(reprint).getByRole('button', { name: t.reprint.button });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);

    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const issue = writes.find((write) => write.path === '/app/document-issues');
    expect(issue).toMatchObject({
      workerNo: '900028',
      body: {
        documentTypeCode: 'PRODUCTION_LOT_LABEL',
        targets: [{ targetTypeCode: 'LOT', targetId: LOT_ID, lotId: LOT_ID }],
        reissueReasonCode: 'RESULT_CORRECTION',
        printerName: 'LP-SYN',
      },
    });
    const bytes = save.mock.calls[0]?.[0] ?? new Uint8Array();
    expect(new TextDecoder().decode(bytes)).toContain('"4 EA"');
    expect(await within(reprint).findByText(t.reprint.printed)).toBeVisible();
    await waitFor(() =>
      expect(writes.some((write) => write.path === '/app/document-issues/7001:report-print')).toBe(
        true,
      ),
    );
  });

  it('수량이 바뀐 LOT 만 목록에 두고 지금 LOT 을 먼저 고르며, 누계가 0 이 된 LOT 은 빼고 떼어 폐기하라고 한다', async () => {
    const lots = (qty: [number, number, number]) => [
      { lotId: LOT_ID, lotNo: 'LOT-SYN-0001', allocatedQty: qty[0] },
      { lotId: 90103, lotNo: 'LOT-SYN-0003', allocatedQty: qty[1] },
      { lotId: 90105, lotNo: 'LOT-SYN-0005', allocatedQty: qty[2] },
    ];
    const writes: Written[] = [];
    const user = userEvent.setup();
    renderAction(
      routes(
        writes,
        () =>
          jsonResponse(
            { ...result(5004, 4, 6, 1, 5003), lotAllocations: lots([2, 0, 3]) },
            { status: 201 },
          ),
        [{ ...result(5003, 3, 9, 1), lotAllocations: lots([4, 2, 3]) }],
      ),
    );

    const dialog = await openEdit(user);
    await user.click(
      within(dialog).getByRole('button', { name: messages.popUniform.keypad.clearAll }),
    );
    await user.click(within(dialog).getByRole('button', { name: '6' }));
    await chooseReason(user, dialog, '실수량 차이');
    await user.click(submitOf(dialog));

    const reprint = await screen.findByRole('region', { name: t.reprint.title });
    const lot = await within(reprint).findByRole('combobox', { name: new RegExp(t.reprint.lot) });
    expect(lot).toHaveTextContent('LOT-SYN-0001');
    expect(await within(reprint).findByText(t.reprint.zeroed('LOT-SYN-0003'))).toBeVisible();
    await user.click(lot);
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'LOT-SYN-0001',
    ]);
  });

  it('정정 뒤 LOT 누계를 다시 읽기 전에는 인쇄를 잠그고, 실패하면 다시 시도로 풀어 정정 뒤 수량을 찍는다', async () => {
    Object.defineProperty(window, 'pop', {
      configurable: true,
      value: {
        rendition: { save: vi.fn(async (_bytes: Uint8Array) => '/tmp/lot.prn') },
        printers: { capabilities: async () => ({ raw: true }) },
      },
    });
    const writes: Written[] = [];
    const user = userEvent.setup();
    let release: (response: Response) => void = () => undefined;
    let reads = 0;
    renderAction([
      {
        match: (request) => pathOf(request) === `/trace/lots/${String(LOT_ID)}`,
        respond: () => {
          reads += 1;
          if (reads === 1)
            return new Promise<Response>((resolve) => {
              release = resolve;
            });
          return jsonResponse({
            lot: { lotId: LOT_ID, lotNo: 'LOT-SYN-0001', uomId: 1, progress: { goodQty: 5 } },
            externalIdentifiers: [],
            holds: [],
          });
        },
      },
      ...routes(writes),
    ]);

    const dialog = await openEdit(user);
    await user.click(
      within(dialog).getByRole('button', { name: messages.popUniform.keypad.clearAll }),
    );
    await user.click(within(dialog).getByRole('button', { name: '5' }));
    await chooseReason(user, dialog, '오기입');
    await user.click(submitOf(dialog));

    const reprint = await screen.findByRole('region', { name: t.reprint.title });
    expect(await within(reprint).findByText(t.reprint.qtyChecking)).toBeVisible();
    expect(within(reprint).getByRole('button', { name: t.reprint.button })).toBeDisabled();

    release(jsonResponse({ message: 'failure' }, { status: 500 }));
    expect(await within(reprint).findByText(t.reprint.qtyFailed)).toBeVisible();
    expect(within(reprint).getByRole('button', { name: t.reprint.button })).toBeDisabled();
    expect(writes.some((write) => write.path === '/app/document-issues')).toBe(false);

    await user.click(within(reprint).getByRole('button', { name: messages.common.retry }));
    expect(await within(reprint).findByText(t.reprint.qty('5 EA'))).toBeVisible();
    await waitFor(() =>
      expect(within(reprint).getByRole('button', { name: t.reprint.button })).toBeEnabled(),
    );
  });

  it('라벨 출력이 꺼진 단말이면 재출력 단추를 막고 까닭을 보인다', async () => {
    const writes: Written[] = [];
    const user = userEvent.setup();
    renderAction(routes(writes), { reprint: { ...baseProps.reprint, gate: 'denied' } });

    const dialog = await openEdit(user);
    await chooseReason(user, dialog, '오기입');
    await user.click(submitOf(dialog));

    const reprint = await screen.findByRole('region', { name: t.reprint.title });
    expect(within(reprint).getByText(t.reprint.gate)).toBeVisible();
    expect(within(reprint).getByRole('button', { name: t.reprint.button })).toBeDisabled();
  });
});
