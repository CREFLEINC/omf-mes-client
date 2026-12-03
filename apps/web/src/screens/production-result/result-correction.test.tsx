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
  /* 불량은 유형 「외관 › 긁힘」 한 줄이다. */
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
  /* 양품은 지금 LOT 하나에 다 배분했다. */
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

/* 순번 1 은 순번 2 로 이미 정정됐다 — 서버(`latestOnly`)가 체인 끝(2)과 순번 3 만 낸다. */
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

/** 정정 응답 — 양품을 고쳤으면 지금 LOT 배분이 그 수량이 된다(서버 규칙). */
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

/** LOT 마다 서버 누계(정정 반영). 없으면 4. */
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

/** 순번 3 을 골라 입력 창까지 간다. */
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
    /* 숫자판으로 양품을 고친다(오기입 6 → 5). 불량은 그대로라 싣지 않는다. */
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
    /* 불량 줄을 건드리지 않았으면 불량을 싣지 않는다 — 서버가 원본 유형별 내역을 옮긴다. */
    expect(corrections(writes)[0]?.body).toEqual({ reasonCode: 'MISENTRY', goodQty: 5 });
    expect(corrections(writes)[0]?.key).toBeTruthy();
    expect(await screen.findByText(t.done)).toBeVisible();
    /* 본 화면이 들고 있는 LOT 값을 정정본으로 바꾸게 알린다. */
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
    /* 새 줄을 고르면 숫자판이 그 줄에 넣는다. */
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

  /* 양품 0 · 불량 3 이던 실적 — 배분이 하나도 없어 정정 양품을 받을 LOT 을 골라야 한다. */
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
    /* 폐번 슬롯은 고르지 못한다 — 대기 슬롯은 고를 수 있다. */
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
        /*
         * 배분 행(0)이 남아 화면은 LOT 이 필요 없다고 본다. 판정의 정본은 체인 전체를 보는 서버라, 서버가 요구하면
         * 화면이 따른다 — 화면 판정이 어긋날 때를 대비한 길이다.
         */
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
        /* 자기 배분 행은 없지만 조상에 배분이 있는 옛 정정본 — 화면은 LOT 이 필요하다고 본다. */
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
    /* 라벨 수량은 서버가 센 LOT 양품 누계(정정 반영)다. */
    const bytes = save.mock.calls[0]?.[0] ?? new Uint8Array();
    expect(new TextDecoder().decode(bytes)).toContain('QTY 4 EA');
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
