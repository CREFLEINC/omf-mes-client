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
  leftoverLotsOf,
  leftoverProblemOf,
  leftoverQtyTextOf,
  lotTailOf,
  targetsUnionOf,
  transferableLot,
} from './leftover';
import { LeftoverMaterialStep } from './leftover-step';
import type { IssuedLotRow, TransferTarget, TransferTargets } from './lines';

/*
 * 작업지시 마감 뒤 「남은 자재」 단계(사용자 결정 2026-12-10 · 서버 회신 msg_8e62904ef01a). 값은 모두 합성값이다.
 */
const t = messages.fieldReturn.leftover;
const WORKER = '900031';
const WO = 610;

const lot = (extra: Partial<IssuedLotRow> = {}): IssuedLotRow => ({
  lotId: 32,
  lotNo: 'SYN-R|25|261209|1|0001-S1',
  itemId: 1,
  itemCode: 'SYN-R',
  itemName: '합성 레진',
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
    /* 서버가 남는 양을 모르면(키 없음) 남은 양이 있고 이관하지 않은 LOT 만. */
    expect(leftoverLotsOf([pin()]).map((row) => row.lotId)).toEqual([41]);
    expect(leftoverLotsOf([pin({ transferredOutQty: 5, remainingQty: 495 })])).toEqual([]);
  });

  it('앞서 이관한 LOT 도 남는 양이 있으면 보이고, 다시 이관할 수는 없어 반납 줄', () => {
    /* 실데이터(로컬 W/O 573): 50 kg 출고 · 12.5 kg 이관 · 실적 없음 → 남는 양 37.5. */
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

  it('이관 수량 처음 값 = LOT 별 남는 양, 없으면 품목 LOT 이 하나뿐일 때만 품목 남는 양', () => {
    expect(leftoverQtyTextOf(lot({ leftoverQty: 16.9 }), [lot()], null)).toBe('16.9');
    expect(leftoverQtyTextOf(lot(), [lot()], 16.9)).toBe('16.9');
    expect(leftoverQtyTextOf(lot(), [lot(), lot({ lotId: 33 })], 16.9)).toBe('');
    /* 상한은 그 LOT 의 남은 양. */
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
        const body = (await request.clone().json()) as { lotId: number; qty: number };
        posts.push({ path: 'transfer', body });
        /* 서버처럼 이관한 LOT 은 남는 양이 0 이 된다 — 다시 읽혀도 결과 화면에 머물러야 한다(실데이터 W/O 568). */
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
    /* 이관을 고른 LOT 은 이관 단추가 눌린 채, 마감 안내 문장은 없다. */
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
