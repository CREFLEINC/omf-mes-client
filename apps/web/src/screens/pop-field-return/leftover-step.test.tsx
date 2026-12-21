import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PopIdentityProvider, type PopIdentity } from '../../patterns/pop-identity';
import { POP_SCREENS } from '../../patterns/pop-screen-catalog';
import { PopWorkSteps, isLeftoverStep, leftoverStepUrl } from '../../patterns/pop-work-steps';
import { PuToastHost } from '../../patterns/pop-uniform';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import {
  defaultTargetIdOf,
  leftoverChoiceOf,
  leftoverLotsOf,
  leftoverProblemOf,
  leftoverQtyTextOf,
  lotTailOf,
  qtyLimitOf,
  targetsUnionOf,
  transferableLot,
} from './leftover';
import { LeftoverMaterialStep } from './leftover-step';
import { type IssuedLotRow, type TransferTarget, type TransferTargets } from './lines';

const t = messages.fieldReturn.leftover;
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
  it('남은 양이 있고 이관하지 않은 LOT 만, 실적 기준 남는 양이 0 이면 뺀다', () => {
    const rows = [
      lot({ leftoverQty: 16.9 }),
      pin({ leftoverQty: 0 }),
      lot({ lotId: 33, lotNo: 'SYN-R-2', transferredOutQty: 5, remainingQty: 20 }),
      lot({ lotId: 34, lotNo: 'SYN-R-3', remainingQty: 0 }),
    ];
    expect(leftoverLotsOf(rows).map((row) => row.lotId)).toEqual([32]);
    expect(leftoverLotsOf([pin()]).map((row) => row.lotId)).toEqual([41]);
    expect(leftoverLotsOf([pin({ transferredOutQty: 5, remainingQty: 495 })])).toEqual([]);
  });

  it('반제품 LOT 은 되돌릴 수 있는 양이 있고 남는 양이 0 이 아닐 때만 남은 자재로 보인다', () => {
    expect(leftoverLotsOf([semi()]).map((row) => row.lotId)).toEqual([51]);
    expect(leftoverLotsOf([semi({ leftoverQty: 0 })])).toEqual([]);
    expect(leftoverLotsOf([semi({ productionLotReturnableQty: 0 })])).toEqual([]);
    expect(transferableLot(semi(), true)).toBe(true);
    expect(transferableLot(semi({ transferredOutQty: 1 }), true)).toBe(false);
    expect(leftoverQtyTextOf(semi(), [semi()], null)).toBe('3');
    expect(leftoverQtyTextOf(semi({ leftoverQty: 20 }), [semi()], null)).toBe('13');
  });

  it('창고에서 출고받은 반제품 LOT(되돌림 칸 없음)은 자재처럼 남은 자재로 보이고 이관할 수 있다(omf-all-around#513)', () => {
    const issued = semi({ issuedQty: 1560, remainingQty: 780, leftoverQty: 780 });
    delete issued.productionLotReturnableQty;
    delete issued.returnDestinationDefault;
    delete issued.returnWarehouse;
    expect(leftoverLotsOf([issued]).map((row) => row.lotId)).toEqual([51]);
    expect(transferableLot(issued, true)).toBe(true);
    expect(qtyLimitOf(issued, 'transfer')).toBe(780);
    expect(leftoverQtyTextOf(issued, [issued], null)).toBe('780');
  });

  it('반제품은 받을 작업지시가 있으면 이관, 없으면 되돌림이 기본이다', () => {
    expect(leftoverChoiceOf(semi(), true, undefined)).toBe('transfer');
    expect(leftoverChoiceOf(semi(), true, 'lotReturn')).toBe('lotReturn');
    expect(leftoverChoiceOf(semi(), false, 'transfer')).toBe('lotReturn');
    expect(leftoverChoiceOf(lot(), false, undefined)).toBe('return');
    expect(leftoverChoiceOf(lot(), true, 'lotReturn')).toBe('transfer');
  });

  it('반제품 수량 상한 — 되돌림은 되돌릴 수 있는 양, 이관은 남은 양', () => {
    expect(leftoverProblemOf([{ lot: semi(), choice: 'transfer', qtyText: '4' }])).toMatchObject({
      kind: 'over',
      choice: 'transfer',
      limitQty: 3,
    });
    expect(leftoverProblemOf([{ lot: semi(), choice: 'transfer', qtyText: '3' }])).toBeNull();
    expect(leftoverProblemOf([{ lot: semi(), choice: 'lotReturn', qtyText: '14' }])).toMatchObject({
      kind: 'over',
      choice: 'lotReturn',
      limitQty: 13,
    });
    expect(leftoverProblemOf([{ lot: semi(), choice: 'lotReturn', qtyText: '13' }])).toBeNull();
  });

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

  it('불량 · 보류로 막힌 LOT 도 남은 자재로 보이지만 이관할 수 없고 반납이 기본이다', () => {
    const held = lot({ transferBlockedReason: 'HELD' });
    expect(leftoverLotsOf([held]).map((row) => row.lotId)).toEqual([32]);
    expect(
      leftoverLotsOf([pin({ transferBlockedReason: 'DEFECTIVE' })]).map((row) => row.lotId),
    ).toEqual([41]);
    expect(transferableLot(held, true)).toBe(false);
    expect(leftoverChoiceOf(held, transferableLot(held, true), undefined)).toBe('return');
  });

  it('이관 수량 처음 값 = LOT 별 남는 양, 없으면 품목 LOT 이 하나뿐일 때만 품목 남는 양', () => {
    expect(leftoverQtyTextOf(lot({ leftoverQty: 16.9 }), [lot()], null)).toBe('16.9');
    expect(leftoverQtyTextOf(lot(), [lot()], 16.9)).toBe('16.9');
    expect(leftoverQtyTextOf(lot(), [lot(), lot({ lotId: 33 })], 16.9)).toBe('');
    expect(leftoverQtyTextOf(lot({ leftoverQty: 30 }), [lot()], null)).toBe('25');
  });

  it('받을 작업지시 = 이관 예정 W/O, 없으면 계획 시작이 이 W/O 보다 늦은 것 가운데 가장 이른 것', () => {
    const earlier = target({
      workOrderId: 608,
      workOrderNo: 'SYN-WO-08',
      plannedStartAt: '2026-12-08T07:00:00+07:00',
    });
    const next = target();
    const later = target({
      workOrderId: 615,
      workOrderNo: 'SYN-WO-15',
      plannedStartAt: '2026-12-10T07:00:00+07:00',
    });
    const union = targetsUnionOf([
      [later, next],
      [earlier, next],
    ]);
    expect(union.map((item) => item.workOrderId)).toEqual([608, 612, 615]);
    expect(defaultTargetIdOf([lot()], union, '2026-12-09T07:00:00+07:00')).toBe(612);
    expect(
      defaultTargetIdOf(
        [
          lot({
            transferPlan: {
              transferPlanId: 1,
              toWorkOrderId: 615,
              toWorkOrderNo: 'SYN-WO-15',
              plannedQty: 16.9,
            },
          }),
        ],
        union,
        '2026-12-09T07:00:00+07:00',
      ),
    ).toBe(615);
    expect(defaultTargetIdOf([lot()], [earlier], '2026-12-09T07:00:00+07:00')).toBeNull();
  });

  it('확인 전 — 이관할 줄의 수량이 비었거나 남은 양을 넘으면 그 LOT', () => {
    expect(leftoverProblemOf([{ lot: lot(), choice: 'transfer', qtyText: '' }])?.kind).toBe(
      'empty',
    );
    expect(leftoverProblemOf([{ lot: lot(), choice: 'transfer', qtyText: '26' }])?.kind).toBe(
      'over',
    );
    expect(leftoverProblemOf([{ lot: lot(), choice: 'return', qtyText: '' }])).toBeNull();
    expect(lotTailOf('SYN-R|25|261209|1|0001-S1')).toBe('0001-S1');
  });
});

interface Options {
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
  it('LOT 마다 남은 양 · 이관 수량(처음 값)이 보이고, 받을 작업지시는 계획 시작이 다음인 W/O', async () => {
    render();
    const lots = await screen.findByRole('list', { name: t.lotsTitle });
    expect(await within(lots).findByRole('textbox', { name: t.qtyOf('합성 레진') })).toHaveValue(
      '16.9',
    );
    expect(within(lots).getAllByRole('listitem')).toHaveLength(2);
    expect(await screen.findByText('SYN-WO-12')).toBeInTheDocument();
    const resin = within(lots).getByRole('radiogroup', {
      name: t.actionLabel('SYN-R|25|261209|1|0001-S1'),
    });
    expect(within(resin).getByRole('radio', { name: /이관/u })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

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
      { path: 'settle', body: null },
    ]);
    const back = screen.getByRole('list', { name: t.returnList });
    expect(within(back).getByText('합성 핀')).toBeInTheDocument();
    expect(within(back).getByText('0001-S1')).toBeInTheDocument();
    expect(screen.getByText(t.relabelHint)).toBeInTheDocument();
  });

  it('반납할 LOT 이 출고한 양 그대로면 라벨 다시 출력 안내를 띄우지 않는다', async () => {
    const user = userEvent.setup();
    render({ lots: [lot({ leftoverQty: 16.9 }), pin({ leftoverQty: 500 })] });
    const lots = await screen.findByRole('list', { name: t.lotsTitle });
    await within(lots).findByRole('textbox', { name: t.qtyOf('합성 레진') });
    const pinChoice = within(lots).getByRole('radiogroup', {
      name: t.actionLabel('SYN-P|500|261208|1|0001-S1'),
    });
    await user.click(within(pinChoice).getByRole('radio', { name: /반납/u }));
    await user.click(screen.getByRole('button', { name: t.confirm }));

    await screen.findByRole('list', { name: t.returnList });
    expect(screen.queryByText(t.relabelHint)).not.toBeInTheDocument();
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

  it('예정 닫기가 실패해도(서버 안전망) 결과로 넘어간다', async () => {
    const user = userEvent.setup();
    render({ settleStatus: 404 });
    const lots = await screen.findByRole('list', { name: t.lotsTitle });
    await within(lots).findByRole('textbox', { name: t.qtyOf('합성 레진') });
    await user.click(screen.getByRole('button', { name: t.confirm }));
    const done = await screen.findByRole('list', { name: t.transferredTitle });
    expect(within(done).getAllByRole('listitem')).toHaveLength(2);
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

  it('이미 이관한 LOT 은 이관 단추를 끄고 까닭을 적은 채 반납으로 둔다', async () => {
    render({ lots: [lot({ transferredOutQty: 5, remainingQty: 20, leftoverQty: 4 })] });
    const lots = await screen.findByRole('list', { name: t.lotsTitle });
    const choice = await within(lots).findByRole('radiogroup', {
      name: t.actionLabel('SYN-R|25|261209|1|0001-S1'),
    });
    const transfer = within(choice).getByRole('radio', { name: /이관/u });
    expect(transfer).toBeDisabled();
    expect(transfer).toHaveTextContent(t.cannotTransfer.transferred);
    expect(within(choice).getByRole('radio', { name: /반납/u })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(within(lots).getByText(t.wholeLot)).toBeInTheDocument();
  });

  it('불량 판정 LOT 은 이관 단추를 끄고 까닭을 적은 채 반납으로 둔다', async () => {
    render({ lots: [lot({ leftoverQty: 16.9, transferBlockedReason: 'DEFECTIVE' })] });
    const lots = await screen.findByRole('list', { name: t.lotsTitle });
    const choice = await within(lots).findByRole('radiogroup', {
      name: t.actionLabel('SYN-R|25|261209|1|0001-S1'),
    });
    const transfer = within(choice).getByRole('radio', { name: /이관/u });
    expect(transfer).toBeDisabled();
    expect(transfer).toHaveTextContent(messages.fieldReturn.transferBlocked.DEFECTIVE);
    expect(within(choice).getByRole('radio', { name: /반납/u })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('남은 자재가 없으면 이 단계를 건너뛰고 작업지시 목록으로 간다', async () => {
    const { onLeave } = render({ lots: [lot({ leftoverQty: 0 })] });
    await waitFor(() => {
      expect(onLeave).toHaveBeenCalled();
    });
  });
});

describe('작업 단계 줄 — ④ 남은 자재', () => {
  it('생산 작업 주소에 step=leftover 가 붙으면 ③ 까지 지난 단계, ④ 남은 자재가 지금 단계', async () => {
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
      <PopWorkSteps
        entry={null}
        steps={POP_SCREENS.filter((item) => item.workFlow === 'step')}
        during={[]}
        pathname={pathname}
        search={`?${query}`}
        go={vi.fn()}
      />,
      { fetch, route: url },
    );
    const steps = screen.getByRole('list', { name: messages.popChrome.workSteps.label });
    const current = within(steps).getByRole('button', { current: 'step' });
    expect(current).toHaveTextContent(messages.popChrome.workSteps.leftover);
    expect(
      within(steps).getByRole('button', { name: new RegExp(messages.productionResult.title, 'u') }),
    ).toHaveAttribute('data-done', 'true');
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

  it('반제품 LOT 에는 폐기 단추가 없다', async () => {
    render({ lots: [lot({ leftoverQty: 16.9 }), semi()] });
    await screen.findByRole('list', { name: t.lotsTitle });
    expect(
      await screen.findByRole('button', { name: sc.openOf('SYN-R|25|261209|1|0001-S1') }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: sc.openOf('SYN-S|13|261209|1|0001') }),
    ).not.toBeInTheDocument();
  });
});
