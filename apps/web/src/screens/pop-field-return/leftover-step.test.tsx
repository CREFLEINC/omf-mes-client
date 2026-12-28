import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import type { ReturnLabelLot, ReturnLabelResult } from '../pop-material-return/return-label-print';
import { POP_SCREENS } from '../../patterns/pop-screen-catalog';
import { PopWorkBar, isLeftoverStep, leftoverStepUrl } from '../../patterns/pop-work-steps';
import { PuToastHost } from '../../patterns/pop-uniform';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { leftoverLotsOf, leftoverProblemOf, returnQtyTextOf, transferableLot } from './leftover';
import { LeftoverMaterialStep } from './leftover-step';
import { type IssuedLotRow, type TransferTarget, type TransferTargets } from './lines';

const printLabels = vi.hoisted(() =>
  vi.fn((lots: readonly ReturnLabelLot[]): Promise<ReturnLabelResult[]> =>
    Promise.resolve(lots.map((each) => ({ lotId: each.lotId, outcome: 'printed', message: null }))),
  ),
);

vi.mock('../pop-material-return/return-label-print', () => ({
  RETURN_REISSUE_REASON: 'RETURN',
  useReturnLabelPrint: () => ({ print: printLabels, isPrinting: false }),
}));

beforeEach(() => {
  printLabels.mockClear();
});

const t = messages.fieldReturn.leftover;
const lb = messages.fieldReturn.label;
const r = messages.fieldReturn.lotReturn;
const sc = messages.fieldReturn.scrap;
const WORKER = '900031';
const WO = 610;

const lot = (extra: Partial<IssuedLotRow> = {}): IssuedLotRow => ({
  lotId: 32,
  lotNo: 'SYN-R|25|261209|1|0001-S1',
  itemId: 1,
  itemCode: 'SYN-R',
  itemName: '합성 레진',
  lotTypeCode: 'MATERIAL',
  uomId: 1,
  uomCode: 'KG',
  issuedQty: 25,
  fieldReturnQty: 0,
  warehouseReturnQty: 0,
  returnedQty: 0,
  scrappedQty: 0,
  filledQty: 0,
  transferredInQty: 0,
  transferredOutQty: 0,
  purgedQty: 0,
  remainingQty: 25,
  inputState: 'SCANNED',
  inputRequired: true,
  lastIssuedAt: '2026-12-09T06:00:00+07:00',
  ...extra,
});

const pin = (extra: Partial<IssuedLotRow> = {}): IssuedLotRow =>
  lot({
    lotId: 41,
    lotNo: 'SYN-P|500|261208|1|0001-S1',
    itemId: 2,
    itemCode: 'SYN-P',
    itemName: '합성 핀',
    uomCode: 'EA',
    issuedQty: 500,
    remainingQty: 500,
    lastIssuedAt: '2026-12-09T05:00:00+07:00',
    ...extra,
  });

const semi = (extra: Partial<IssuedLotRow> = {}): IssuedLotRow =>
  lot({
    lotId: 51,
    lotNo: 'SYN-S|13|261209|1|0001',
    itemId: 3,
    itemCode: 'SYN-S',
    itemName: '합성 반제품',
    lotTypeCode: 'PRODUCTION',
    uomCode: 'EA',
    issuedQty: 13,
    remainingQty: 3,
    leftoverQty: 3,
    productionLotReturnableQty: 13,
    returnDestinationDefault: 'IN_PROCESS',
    returnWarehouse: { warehouseId: 20, warehouseCode: 'WH20', warehouseName: '합성 제품창고' },
    lastIssuedAt: '2026-12-09T04:00:00+07:00',
    ...extra,
  });

const target = (extra: Partial<TransferTarget> = {}): TransferTarget => ({
  workOrderId: 612,
  workOrderNo: 'SYN-WO-12',
  statusCode: 'RELEASED',
  plannedStartAt: '2026-12-09T20:00:00+07:00',
  itemCode: 'SYN-F',
  itemName: '합성 제품',
  requiredQty: 6.8,
  unpickedQty: 0,
  ...extra,
});

describe('남은 자재 — 순수 판정', () => {
  it('앞서 이관한 LOT 도 남는 양이 있으면 보이고, 다시 이관할 수는 없어 반납 줄', () => {
    const sent = lot({
      issuedQty: 50,
      transferredOutQty: 12.5,
      remainingQty: 37.5,
      leftoverQty: 37.5,
    });
    expect(leftoverLotsOf([sent]).map((row) => row.lotId)).toEqual([32]);
    expect(transferableLot(sent, true)).toBe(false);
    expect(transferableLot(lot({ leftoverQty: 16.9 }), true)).toBe(true);
    expect(transferableLot(lot({ leftoverQty: 16.9 }), false)).toBe(false);
  });

  it('#2772 반납 수량 기본값은 잔량(반납 가능 양을 넘지 않게), 비거나 넘으면 막는다', () => {
    expect(returnQtyTextOf(pin({ leftoverQty: 110 }))).toBe('110');
    expect(returnQtyTextOf(pin({ leftoverQty: 900 }))).toBe('500');
    expect(returnQtyTextOf(pin({ remainingQty: 0, leftoverQty: 0 }))).toBe('');
    const row = { lot: pin({ fieldReturnQty: 100 }), choice: 'return' as const };
    expect(leftoverProblemOf([{ ...row, qtyText: '' }])).toEqual({
      kind: 'empty',
      choice: 'return',
      lotNo: 'SYN-P|500|261208|1|0001-S1',
      limitQty: 400,
    });
    expect(leftoverProblemOf([{ ...row, qtyText: '401' }])?.kind).toBe('over');
    expect(leftoverProblemOf([{ ...row, qtyText: '400' }])).toBeNull();
  });
});

interface Options {
  rejectReturnOnce?: number;
  lots?: IssuedLotRow[];
  targets?: Record<number, TransferTargets>;
  settleStatus?: number;
}

const render = (options: Options = {}) => {
  const posts: { path: string; body: unknown }[] = [];
  const pathOf = (request: Request) => new URL(request.url).pathname;
  const onLeave = vi.fn();
  let lots = options.lots ?? [lot({ leftoverQty: 16.9 }), pin({ leftoverQty: 110 })];
  const fetch = createStubFetch([
    {
      match: (request) => /\/transfer-targets$/u.test(pathOf(request)),
      respond: (request) => {
        const lotId = Number(new URL(request.url).searchParams.get('lotId'));
        return jsonResponse(
          options.targets?.[lotId] ?? { surplusQty: null, uomCode: 'KG', items: [target()] },
        );
      },
    },
    {
      match: (request) => /^\/production\/work-orders\/\d+$/u.test(pathOf(request)),
      respond: () =>
        jsonResponse({
          workOrderId: WO,
          workOrderNo: 'SYN-WO-10',
          productionPlanId: 1,
          routingOperationId: 1,
          itemId: 90,
          itemCode: 'SYN-F',
          processName: '합성 사출',
          orderQty: 390,
          uomId: 1,
          workOrderTypeCode: 'NORMAL',
          priorityNo: 1,
          statusCode: 'CLOSED',
          plannedStartAt: '2026-12-09T07:00:00+07:00',
        }),
    },
    {
      match: (request) => /\/issued-lots$/u.test(pathOf(request)),
      respond: () => jsonResponse({ items: lots }),
    },
    {
      match: (request) => request.method === 'POST' && /:settle$/u.test(pathOf(request)),
      respond: () => {
        posts.push({ path: 'settle', body: null });
        return options.settleStatus === undefined
          ? jsonResponse({ items: [] })
          : jsonResponse({ errors: [] }, { status: options.settleStatus });
      },
    },
    {
      match: (request) =>
        request.method === 'POST' && /\/close-adjustments$/u.test(pathOf(request)),
      respond: async (request) => {
        const body = (await request.clone().json()) as {
          kind: string;
          lotId: number;
          qty: number;
          reasonCode?: string;
        };
        if (body.kind === 'SCRAP') {
          posts.push({ path: 'scrap', body });
          return jsonResponse(
            {
              adjustmentId: 7301,
              workOrderId: WO,
              kind: 'SCRAP',
              lotId: body.lotId,
              lotNo: 'SYN-R|25|261209|1|0001-S1',
              itemId: 1,
              itemCode: 'SYN-R',
              itemName: '합성 레진',
              qty: body.qty,
              reasonCode: body.reasonCode,
              reasonName: '낙하',
              createdAt: '2026-12-09T19:00:00+07:00',
            },
            { status: 201 },
          );
        }
        if (body.kind === 'FIELD_RETURN') {
          if (options.rejectReturnOnce === body.lotId) {
            options.rejectReturnOnce = undefined;
            return jsonResponse({ code: 'CONFLICT', message: '반납 거부' }, { status: 409 });
          }
          posts.push({ path: 'return', body });
          return jsonResponse(
            {
              adjustmentId: 7400 + body.lotId,
              workOrderId: WO,
              kind: 'FIELD_RETURN',
              lotId: body.lotId,
              lotNo: 'SYN',
              itemId: 1,
              itemCode: 'SYN',
              itemName: '합성',
              qty: body.qty,
              createdAt: '2026-12-09T19:00:00+07:00',
            },
            { status: 201 },
          );
        }
        posts.push({ path: 'transfer', body });
        lots = lots.map((row) =>
          row.lotId === body.lotId
            ? {
                ...row,
                leftoverQty: 0,
                transferredOutQty: row.transferredOutQty + body.qty,
                remainingQty: row.remainingQty - body.qty,
              }
            : row,
        );
        return jsonResponse(
          {
            adjustmentId: 7201,
            workOrderId: WO,
            kind: 'TRANSFER',
            lotId: body.lotId,
            lotNo: 'SYN-R|25|261209|1|0001-S1',
            itemId: 1,
            itemCode: 'SYN-R',
            itemName: '합성 레진',
            qty: body.qty,
            createdAt: '2026-12-09T19:00:00+07:00',
          },
          { status: 201 },
        );
      },
    },
    {
      match: (request) => request.method === 'POST' && /:cancel$/u.test(pathOf(request)),
      respond: (request) => {
        posts.push({ path: 'cancel', body: pathOf(request) });
        return jsonResponse({ adjustmentId: 7301, workOrderId: WO, kind: 'SCRAP', lotId: 32 });
      },
    },
    {
      match: (request) => /\/mdm\/code-values$/u.test(pathOf(request)),
      respond: () =>
        jsonResponse({
          items: [
            { code: 'CONTAMINATED', codeName: '오염' },
            { code: 'DROPPED', codeName: '낙하' },
            { code: 'DEGRADED', codeName: '변질' },
            { code: 'ETC', codeName: '기타' },
          ],
          page: { page: 1, size: 200, total: 4 },
        }),
    },
  ]);
  const identity: PopIdentity = {
    terminalId: 7,
    processes: [],
    equipment: null,
    workerNo: WORKER,
    plantId: 7701,
    terminalCode: 'SYN-POP-7',
  };
  renderWithProviders(
    <PopIdentityProvider value={identity}>
      <LeftoverMaterialStep workOrderId={WO} onLeave={onLeave} />
      <PuToastHost />
    </PopIdentityProvider>,
    { fetch, route: `/pop/production-result?workOrderId=${String(WO)}&step=leftover` },
  );
  return { posts, onLeave };
};

describe('남은 자재 단계', () => {
  it('확인 — 이관할 LOT 만 등록하고 예정을 닫은 뒤, 반납을 고른 LOT 을 창고로 반납할 LOT 으로 보인다', async () => {
    const user = userEvent.setup();
    const { posts, onLeave } = render();
    const lots = await screen.findByRole('list', { name: t.lotsTitle });
    await within(lots).findByRole('textbox', { name: t.qtyOf('합성 레진') });
    const pinChoice = within(lots).getByRole('radiogroup', {
      name: t.actionLabel('SYN-P|500|261208|1|0001-S1'),
    });
    await user.click(within(pinChoice).getByRole('radio', { name: /반납/u }));
    expect(screen.getByText(t.summaryReturn(1))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.confirm }));

    const done = await screen.findByRole('list', { name: t.transferredTitle });
    expect(within(done).getAllByRole('listitem')).toHaveLength(1);
    expect(within(done).getByText('16.9 KG')).toBeInTheDocument();
    await waitFor(() => {
      expect(onLeave).not.toHaveBeenCalled();
    });
    expect(posts).toEqual([
      { path: 'transfer', body: { kind: 'TRANSFER', lotId: 32, qty: 16.9, toWorkOrderId: 612 } },
      { path: 'return', body: { kind: 'FIELD_RETURN', lotId: 41, qty: 110 } },
      { path: 'settle', body: null },
    ]);
    const back = screen.getByRole('list', { name: t.returnList });
    expect(within(back).getByText('합성 핀')).toBeInTheDocument();
    expect(within(back).getByText('SYN-P|500|261208|1|0001-S1')).toBeInTheDocument();
    expect(within(back).getByText('110 EA')).toBeInTheDocument();
    expect(printLabels).toHaveBeenCalledTimes(1);
    expect(printLabels.mock.calls[0]?.[0]).toEqual([
      {
        lotId: 41,
        lotNo: 'SYN-P|500|261208|1|0001-S1',
        itemCode: 'SYN-P',
        itemName: '합성 핀',
        qty: 110,
      },
    ]);
    expect(await within(back).findByText(lb.resultPrinted)).toBeInTheDocument();
  });

  it('#2772 반납 수량을 고쳐 적을 수 있고, 반납 가능 양보다 많으면 보내지 않는다', async () => {
    const user = userEvent.setup();
    const { posts } = render({
      lots: [pin({ leftoverQty: 110, fieldReturnQty: 300 })],
      targets: { 41: { surplusQty: null, uomCode: 'EA', items: [] } },
    });
    const lots = await screen.findByRole('list', { name: t.lotsTitle });
    const input = await within(lots).findByRole('textbox', { name: t.returnQtyOf('합성 핀') });
    expect(input).toHaveValue('110');
    await user.click(input);
    for (const digit of '999')
      await user.click(screen.getAllByRole('button', { name: digit }).at(-1) as HTMLElement);
    await user.click(screen.getByRole('button', { name: t.confirm }));
    expect(await screen.findByText(messages.fieldReturn.over('200'))).toBeInTheDocument();
    expect(posts).toEqual([]);
    expect(printLabels).not.toHaveBeenCalled();
  });

  it('#2772 라벨 인쇄가 실패하면 결과의 그 줄에 [다시 인쇄] 를 보이고 다시 찍는다', async () => {
    const user = userEvent.setup();
    printLabels.mockResolvedValueOnce([
      { lotId: 41, outcome: 'printFailed', message: '용지 없음' },
    ]);
    render({
      lots: [pin({ leftoverQty: 110 })],
      targets: { 41: { surplusQty: null, uomCode: 'EA', items: [] } },
    });
    await screen.findByRole('list', { name: t.lotsTitle });
    await user.click(screen.getByRole('button', { name: t.confirm }));
    const back = await screen.findByRole('list', { name: t.returnList });
    const retry = await within(back).findByRole('button', {
      name: lb.retryOf('SYN-P|500|261208|1|0001-S1'),
    });
    await user.click(retry);
    await waitFor(() => expect(printLabels).toHaveBeenCalledTimes(2));
    expect(await within(back).findByText(lb.resultPrinted)).toBeInTheDocument();
  });

  it('#2772 두 번째 반납이 거부되면 먼저 등록된 LOT 라벨은 바로 찍고 그 LOT 은 고칠 수 없게 잠근다', async () => {
    const user = userEvent.setup();
    render({
      lots: [lot({ leftoverQty: 16.9 }), pin({ leftoverQty: 110 })],
      targets: {
        32: { surplusQty: null, uomCode: 'KG', items: [] },
        41: { surplusQty: null, uomCode: 'EA', items: [] },
      },
      rejectReturnOnce: 41,
    });
    const lots = await screen.findByRole('list', { name: t.lotsTitle });
    await user.click(await screen.findByRole('button', { name: t.confirm }));
    expect(await screen.findByText('반납 거부')).toBeInTheDocument();

    await waitFor(() => expect(printLabels).toHaveBeenCalledTimes(1));
    expect(printLabels.mock.calls[0]?.[0].map((each) => [each.lotId, each.qty])).toEqual([
      [32, 16.9],
    ]);
    const choice = within(lots).getByRole('radiogroup', {
      name: t.actionLabel('SYN-R|25|261209|1|0001-S1'),
    });
    for (const radio of within(choice).getAllByRole('radio')) expect(radio).toBeDisabled();
    expect(within(lots).getByRole('textbox', { name: t.returnQtyOf('합성 레진') })).toBeDisabled();
    expect(
      within(lots).getByRole('textbox', { name: t.returnQtyOf('합성 핀') }),
    ).not.toBeDisabled();
  });

  it('#2772 두 번째 반납이 거부된 뒤 다시 확인하면 앞 LOT 은 다시 등록 · 인쇄하지 않는다', async () => {
    const user = userEvent.setup();
    const { posts } = render({
      lots: [lot({ leftoverQty: 16.9 }), pin({ leftoverQty: 110 })],
      targets: {
        32: { surplusQty: null, uomCode: 'KG', items: [] },
        41: { surplusQty: null, uomCode: 'EA', items: [] },
      },
      rejectReturnOnce: 41,
    });
    await screen.findByRole('list', { name: t.lotsTitle });
    await user.click(await screen.findByRole('button', { name: t.confirm }));
    expect(await screen.findByText('반납 거부')).toBeInTheDocument();
    expect(posts).toEqual([
      { path: 'return', body: { kind: 'FIELD_RETURN', lotId: 32, qty: 16.9 } },
    ]);
    await user.click(screen.getByRole('button', { name: t.confirm }));
    await screen.findByRole('list', { name: t.returnList });
    expect(posts).toEqual([
      { path: 'return', body: { kind: 'FIELD_RETURN', lotId: 32, qty: 16.9 } },
      { path: 'return', body: { kind: 'FIELD_RETURN', lotId: 41, qty: 110 } },
      { path: 'settle', body: null },
    ]);
    expect(printLabels).toHaveBeenCalledTimes(2);
    expect(printLabels.mock.calls.map((call) => call[0].map((each) => each.lotId))).toEqual([
      [32],
      [41],
    ]);
    const back = screen.getByRole('list', { name: t.returnList });
    expect(within(back).getAllByText(lb.resultPrinted)).toHaveLength(2);
  });

  it('반제품 LOT 은 받을 작업지시가 있으면 이관이 먼저 골라지고, 같은 작업지시로 이관한다', async () => {
    const user = userEvent.setup();
    const { posts } = render({ lots: [semi()] });
    const lots = await screen.findByRole('list', { name: t.lotsTitle });
    const choice = within(lots).getByRole('radiogroup', {
      name: t.actionLabel('SYN-S|13|261209|1|0001'),
    });
    await waitFor(() => {
      expect(within(choice).getAllByRole('radio')[0]).toHaveAttribute('aria-checked', 'true');
    });
    const radios = within(choice).getAllByRole('radio');
    expect(radios).toHaveLength(2);
    expect(radios[0]).toHaveTextContent(t.actions.transfer);
    expect(radios[1]).toHaveTextContent(r.action);
    expect(radios[1]).toHaveTextContent(r.toInProcess);
    expect(within(lots).getByRole('textbox', { name: t.qtyOf('합성 반제품') })).toHaveValue('3');
    await user.click(screen.getByRole('button', { name: t.confirm }));

    await screen.findByRole('list', { name: t.transferredTitle });
    expect(posts).toEqual([
      { path: 'transfer', body: { kind: 'TRANSFER', lotId: 51, qty: 3, toWorkOrderId: 612 } },
      { path: 'settle', body: null },
    ]);
  });

  it('반제품 LOT 을 되돌림으로 바꾸면 늘 재공으로 되돌린다', async () => {
    const user = userEvent.setup();
    const { posts } = render({
      lots: [lot({ leftoverQty: 16.9 }), semi({ returnDestinationDefault: 'WAREHOUSE' })],
    });
    const lots = await screen.findByRole('list', { name: t.lotsTitle });
    const choice = within(lots).getByRole('radiogroup', {
      name: t.actionLabel('SYN-S|13|261209|1|0001'),
    });
    await waitFor(() => {
      expect(within(choice).getAllByRole('radio')[0]).not.toBeDisabled();
    });
    await user.click(within(choice).getByRole('radio', { name: new RegExp(r.action) }));
    expect(await within(lots).findByRole('textbox', { name: r.qtyOf('합성 반제품') })).toHaveValue(
      '3',
    );
    expect(screen.getByText(r.summary(1))).toBeInTheDocument();
    await within(lots).findByRole('textbox', { name: t.qtyOf('합성 레진') });
    await user.click(screen.getByRole('button', { name: t.confirm }));

    const back = await screen.findByRole('list', { name: r.resultTitle });
    expect(within(back).getByText('3 EA')).toBeInTheDocument();
    expect(screen.getByText(r.inProcess)).toBeInTheDocument();
    expect(posts).toEqual([
      {
        path: 'transfer',
        body: { kind: 'PRODUCTION_LOT_RETURN', lotId: 51, qty: 3, destination: 'IN_PROCESS' },
      },
      { path: 'transfer', body: { kind: 'TRANSFER', lotId: 32, qty: 16.9, toWorkOrderId: 612 } },
      { path: 'settle', body: null },
    ]);
  });

  it('반제품 되돌림 수량이 되돌릴 수 있는 양을 넘으면 막는다', async () => {
    const user = userEvent.setup();
    const { posts } = render({
      lots: [semi({ leftoverQty: 3, productionLotReturnableQty: 2 })],
      targets: { 51: { surplusQty: null, uomCode: 'EA', items: [] } },
    });
    const lots = await screen.findByRole('list', { name: t.lotsTitle });
    await waitFor(() => {
      expect(within(lots).getByRole('textbox', { name: r.qtyOf('합성 반제품') })).toHaveValue('2');
    });
    await user.click(screen.getByRole('button', { name: '9' }));
    await user.click(screen.getByRole('button', { name: t.confirm }));
    expect(await screen.findByText(r.over('2'))).toBeInTheDocument();
    expect(posts).toEqual([]);
  });

  it('이관 수량이 비면 막고 그 LOT 을 알린다', async () => {
    const user = userEvent.setup();
    const { posts } = render({ lots: [lot()] });
    const lots = await screen.findByRole('list', { name: t.lotsTitle });
    await waitFor(() => {
      expect(within(lots).getByRole('textbox', { name: t.qtyOf('합성 레진') })).toHaveValue('');
    });
    await user.click(screen.getByRole('button', { name: t.confirm }));
    expect(await screen.findByText(t.needQty('SYN-R|25|261209|1|0001-S1'))).toBeInTheDocument();
    expect(posts).toEqual([]);
  });

  it('남은 자재가 없으면 이 단계를 건너뛰고 작업지시 목록으로 간다', async () => {
    const { onLeave } = render({ lots: [lot({ leftoverQty: 0 })] });
    await waitFor(() => {
      expect(onLeave).toHaveBeenCalled();
    });
  });
});

describe('작업 줄 — 남은 자재', () => {
  it('생산 작업 주소에 step=leftover 가 붙으면 남은 자재 탭이 서고 실적 탭은 고른 상태가 아니다', async () => {
    const url = leftoverStepUrl(WO);
    expect(url).toBe(`/pop/production-result?workOrderId=${String(WO)}&step=leftover`);
    const [pathname = '', query = ''] = url.split('?');
    expect(isLeftoverStep(pathname, `?${query}`)).toBe(true);
    expect(isLeftoverStep(pathname, `?workOrderId=${String(WO)}`)).toBe(false);

    const fetch = createStubFetch([
      {
        match: (request) => /^\/production\/work-orders\/\d+$/u.test(new URL(request.url).pathname),
        respond: () =>
          jsonResponse({ workOrderId: WO, workOrderNo: 'SYN-WO-10', statusCode: 'CLOSED' }),
      },
    ]);
    renderWithProviders(
      <PopWorkBar
        entry={null}
        workOrderId={WO}
        tabs={POP_SCREENS.filter((item) => item.path === pathname)}
        during={[]}
        pathname={pathname}
        search={`?${query}`}
        go={vi.fn()}
        onLeave={vi.fn()}
      />,
      { fetch, route: url },
    );
    const w = messages.popChrome.workSteps;
    expect(screen.getByRole('tab', { name: w.leftover })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: new RegExp(`^${w.tabs.result}`, 'u') })).toHaveAttribute(
      'aria-selected',
      'false',
    );
  });
});

describe('남은 자재 단계 — 폐기', () => {
  const openScrap = async (user: ReturnType<typeof userEvent.setup>, lotNo: string) => {
    await user.click(await screen.findByRole('button', { name: sc.openOf(lotNo) }));
    return screen.findByRole('dialog', { name: sc.title });
  };

  const typeQty = async (
    user: ReturnType<typeof userEvent.setup>,
    dialog: HTMLElement,
    keys: string,
  ) => {
    for (const key of keys) await user.click(within(dialog).getByRole('button', { name: key }));
  };

  it('사유를 고르고 수량을 넣어 등록하면 사유 코드로 폐기하고, 남은 양과 이관 수량이 그만큼 준다', async () => {
    const user = userEvent.setup();
    const { posts } = render();
    const lots = await screen.findByRole('list', { name: t.lotsTitle });
    await within(lots).findByRole('textbox', { name: t.qtyOf('합성 레진') });
    const dialog = await openScrap(user, 'SYN-R|25|261209|1|0001-S1');
    await user.click(await within(dialog).findByRole('button', { name: '낙하' }));
    await typeQty(user, dialog, '1.2');
    await user.click(within(dialog).getByRole('button', { name: sc.submit }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: sc.title })).not.toBeInTheDocument();
    });
    expect(posts).toEqual([
      { path: 'scrap', body: { kind: 'SCRAP', lotId: 32, qty: 1.2, reasonCode: 'DROPPED' } },
    ]);
    expect(within(lots).getByText(sc.recorded)).toBeInTheDocument();
    expect(within(lots).getByText('1.2 KG')).toBeInTheDocument();
    expect(within(lots).getByRole('textbox', { name: t.qtyOf('합성 레진') })).toHaveValue('15.7');
  });

  it('사유가 없거나 남은 양보다 많으면 보내지 않는다', async () => {
    const user = userEvent.setup();
    const { posts } = render();
    const dialog = await openScrap(user, 'SYN-R|25|261209|1|0001-S1');
    await typeQty(user, dialog, '1');
    await user.click(within(dialog).getByRole('button', { name: sc.submit }));
    expect(within(dialog).getByText(sc.needReason)).toBeInTheDocument();

    await user.click(await within(dialog).findByRole('button', { name: '오염' }));
    await typeQty(user, dialog, '7');
    await user.click(within(dialog).getByRole('button', { name: sc.submit }));
    expect(within(dialog).getByText(sc.over('16.9'))).toBeInTheDocument();
    expect(posts).toEqual([]);
  });

  it('취소하면 그 폐기 기록을 취소하고 남은 양을 되살린다', async () => {
    const user = userEvent.setup();
    const { posts } = render();
    const lots = await screen.findByRole('list', { name: t.lotsTitle });
    await within(lots).findByRole('textbox', { name: t.qtyOf('합성 레진') });
    const dialog = await openScrap(user, 'SYN-R|25|261209|1|0001-S1');
    await user.click(await within(dialog).findByRole('button', { name: '낙하' }));
    await typeQty(user, dialog, '2');
    await user.click(within(dialog).getByRole('button', { name: sc.submit }));
    await user.click(
      await within(lots).findByRole('button', { name: sc.undoOf('SYN-R|25|261209|1|0001-S1') }),
    );

    await waitFor(() => {
      expect(within(lots).queryByText(sc.recorded)).not.toBeInTheDocument();
    });
    expect(posts.map((post) => post.path)).toEqual(['scrap', 'cancel']);
    expect(posts[1]?.body).toBe(
      `/production/work-orders/${String(WO)}/close-adjustments/7301:cancel`,
    );
    expect(within(lots).getByRole('textbox', { name: t.qtyOf('합성 레진') })).toHaveValue('16.9');
  });

  it('남은 양을 모두 폐기한 LOT 은 확인 때 이관하지도 창고로 가져가지도 않는다', async () => {
    const user = userEvent.setup();
    const { posts } = render({ lots: [lot({ leftoverQty: 16.9 })] });
    const lots = await screen.findByRole('list', { name: t.lotsTitle });
    await within(lots).findByRole('textbox', { name: t.qtyOf('합성 레진') });
    const dialog = await openScrap(user, 'SYN-R|25|261209|1|0001-S1');
    await user.click(await within(dialog).findByRole('button', { name: '변질' }));
    await typeQty(user, dialog, '16.9');
    await user.click(within(dialog).getByRole('button', { name: sc.submit }));

    expect(await within(lots).findByText(t.noneLeft)).toBeInTheDocument();
    expect(
      within(lots).getByRole('button', { name: sc.openOf('SYN-R|25|261209|1|0001-S1') }),
    ).toBeDisabled();
    await user.click(screen.getByRole('button', { name: t.confirm }));
    await screen.findByRole('heading', { name: t.transferredTitle });
    expect(posts.map((post) => post.path)).toEqual(['scrap', 'settle']);
    expect(screen.getByText(t.noneTransferred)).toBeInTheDocument();
    expect(screen.getByText(t.noneReturned)).toBeInTheDocument();
  });
});
