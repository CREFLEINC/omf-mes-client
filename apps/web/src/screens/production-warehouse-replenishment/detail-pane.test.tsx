import { messages } from '@omf-mes/i18n';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse } from '../../test/api-harness';
import { ARRIVALS, arrival, demandWorkOrder, setupScreen, writesTo } from './test-fixtures';

const t = messages.productionWarehouseReplenishment;
const tp = t.progress;
const td = t.detail;
const tr = t.receiveDialog;

const BASE = '/production/warehouse-replenishment';

const detail = async () => {
  const region = within(await screen.findByRole('region', { name: td.label }));
  await region.findByRole('tablist');
  return region;
};
const issuesTab = async () => {
  const region = await detail();
  fireEvent.click(
    region.getByRole('tab', {
      name: new RegExp(`^${td.tabs.issues(0).replace(/\d+$/u, '')}`, 'u'),
    }),
  );
  await region.findByRole('tabpanel');
  return region;
};
const issueRows = async () => {
  const table = within(
    await (await issuesTab()).findByRole('table', { name: td.goodsIssues.label }),
  );
  return table
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row));
};

const fillAndConfirm = async (
  dialog: ReturnType<typeof within>,
  user: ReturnType<typeof setupScreen>['user'],
): Promise<void> => {
  await user.type(
    dialog.getByRole('textbox', { name: tr.receivedLabel('SYN-IT-1 합성 동선') }),
    '30',
  );
  await user.click(dialog.getByRole('checkbox', { name: tr.exceptionConfirm }));
  await user.click(dialog.getByRole('button', { name: tr.submit }));
};

const openReceive = async (user: ReturnType<typeof setupScreen>['user']) => {
  const [, waiting] = await issueRows();
  await user.click(await waiting!.findByRole('button', { name: td.goodsIssues.receive }));
  return within(await screen.findByRole('dialog', { name: `${tr.title} SYN-GI-91` }));
};

describe('W-02-12 생산 창고 보충 — 요청 상세(오른쪽 칸)', () => {
  it('FR-023 출고 전표마다 번호 · 출고 시각 · 경과 · 수령 여부를 보이고, 받지 않은 줄에만 [수령]이 있다', async () => {
    setupScreen({ route: `${BASE}?id=2` });

    const region = await issuesTab();
    expect(region.queryByText(/장$/)).toBeNull();
    const [received, waiting] = await issueRows();
    expect(received!.getByText('SYN-GI-90')).toBeInTheDocument();
    expect(received!.getByText('11-03 14:20')).toBeInTheDocument();
    expect(received!.getByText(td.goodsIssues.receivedYes)).toBeInTheDocument();
    expect(received!.queryByRole('button')).toBeNull();

    expect(waiting!.getByText('SYN-GI-91')).toBeInTheDocument();
    expect(waiting!.getByText(td.goodsIssues.receivedNo)).toBeInTheDocument();
    expect(await waiting!.findByText(t.arrival.elapsed(0))).toBeInTheDocument();
    expect(waiting!.getByRole('button', { name: td.goodsIssues.receive })).toBeInTheDocument();
  });

  it('받지 않은 출고를 그 요청의 생산 창고 · 출고일로 도착 대기에서 찾고, 경과 3일 이상은 노랑으로 보인다', async () => {
    const { gets } = setupScreen({
      route: `${BASE}?id=2`,
      arrivals: [arrival(91, { elapsedDays: 4 }), ...ARRIVALS.slice(1)],
    });

    const [, waiting] = await issueRows();
    const cell = (await waiting!.findByText(t.arrival.elapsed(4))).closest('td');
    expect(cell).toHaveClass('replenishment-late');
    const query = gets.find((url) => url.pathname.endsWith('/arrivals'));
    expect(query?.searchParams.get('productionWarehouseId')).toBe('7001');
    expect(query?.searchParams.get('goodsIssuedFrom')).toBe('2026-11-04');
  });

  it('받지 않은 출고가 없으면 도착 대기를 묻지 않는다', async () => {
    const { gets } = setupScreen({ route: `${BASE}?id=1` });

    await detail();
    expect(gets.filter((url) => url.pathname.endsWith('/arrivals'))).toHaveLength(0);
  });

  it('소포장 단위로 맞춘 줄은 요청 수량 옆 ⓘ 에 필요 수량과 소포장 단위를 둔다', async () => {
    setupScreen({ route: `${BASE}?id=3` });

    const region = await detail();
    const note = messages.packageFit.detail('250', '300', '100', 'KG');
    expect(await region.findByRole('button', { name: note })).toBeInTheDocument();
    expect(region.queryByText(note)).toBeNull();
  });

  it('수령은 PDA 가 원칙이라는 ⓘ 를 출고 전표 제목 옆에 두고, 일괄 수령은 없다', async () => {
    const { writes } = setupScreen({ route: `${BASE}?id=2` });

    const region = await issuesTab();
    expect(
      region.getByRole('button', {
        name: (name) =>
          name.replace(/\s+/g, ' ') ===
          `${t.arrival.pdaNote} ${t.arrival.footNote}`.replace(/\s+/g, ' '),
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /수령\(차이 없음\)/ })).toBeNull();
    expect(writesTo(writes, 'POST', '/shopfloor-receipts:bulk')).toHaveLength(0);
  });

  it('#472 [수령] 창은 받은 수량이 비어 있고, 예외 확인을 체크해야 수령이 켜진다', async () => {
    const { user, writes } = setupScreen({ route: `${BASE}?id=2` });

    const dialog = await openReceive(user);
    expect(dialog.getByText(tr.exceptionWarning)).toBeInTheDocument();
    const qty = dialog.getByRole('textbox', { name: tr.receivedLabel('SYN-IT-1 합성 동선') });
    expect(qty).toHaveValue('');
    expect(dialog.queryByRole('alert')).toBeNull();
    const submit = dialog.getByRole('button', { name: tr.submit });
    expect(submit).toBeDisabled();

    await user.type(qty, '30');
    expect(submit).toBeDisabled();
    expect(submit).toHaveAccessibleDescription(tr.exceptionRequired);

    await user.click(dialog.getByRole('checkbox', { name: tr.exceptionConfirm }));
    expect(submit).toBeEnabled();
    await user.click(submit);
    await waitFor(() => expect(writesTo(writes, 'POST', '/arrivals/91:receive')).toHaveLength(1));
  });

  it('US2-5 받은 수량을 바꾸면 차이 안내와 사유 필수, 모든 줄을 …:receive 로 보낸다', async () => {
    const { user, writes } = setupScreen({ route: `${BASE}?id=2` });

    const dialog = await openReceive(user);
    const qty = dialog.getByRole('textbox', { name: tr.receivedLabel('SYN-IT-1 합성 동선') });
    await user.click(dialog.getByRole('checkbox', { name: tr.exceptionConfirm }));
    const reason = dialog.getByRole('combobox', { name: tr.reasonLabel('SYN-IT-1 합성 동선') });
    expect(reason).not.toHaveAttribute('aria-required', 'true');
    await user.type(qty, '28');
    expect(dialog.getByText(tr.shortage('2 KG'))).toBeInTheDocument();
    expect(dialog.getByText(tr.diffNotice)).toBeInTheDocument();
    expect(reason).toHaveAttribute('aria-required', 'true');
    expect(reason.closest('td')).toHaveClass('replenishment-required-empty');
    const submit = dialog.getByRole('button', { name: tr.submit });
    expect(submit).toBeDisabled();
    expect(submit).toHaveAccessibleDescription(tr.reasonRequired('SYN-IT-1 합성 동선'));

    await user.click(reason);
    await user.click(await screen.findByRole('option', { name: '합성 덜 옴' }));
    await user.click(dialog.getByRole('button', { name: tr.submit }));

    await waitFor(() => expect(writesTo(writes, 'POST', '/arrivals/91:receive')).toHaveLength(1));
    const body = writesTo(writes, 'POST', '/arrivals/91:receive')[0]?.body as Record<
      string,
      unknown
    >;
    expect(body).toMatchObject({
      lines: [
        {
          goodsIssueLineId: 910,
          itemId: 601,
          lotId: 1010,
          uomId: 1,
          issuedQty: 30,
          receivedQty: 28,
          varianceReasonCode: 'SHORT_DELIVERY',
        },
      ],
    });
    expect(body).toHaveProperty('businessDate');
    expect(body).not.toHaveProperty('destinationLocationId');
  });

  it('US6-2 구역을 나눈 생산 창고로 받으면 「적치 지시 N건이 생겼습니다」를 알린다', async () => {
    const { user } = setupScreen({
      route: `${BASE}?id=2`,
      respondWrite: (method, path) =>
        method === 'POST' && path.endsWith(':receive')
          ? jsonResponse(
              {
                shopfloorReceipt: {
                  shopfloorReceiptId: 801,
                  shopfloorReceiptNo: 'SYN-SR-1',
                  goodsIssueId: 91,
                  workOrderId: null,
                  destinationLocationId: 501,
                  receivedAt: '2026-11-05T03:00:00Z',
                  statusCode: 'RECEIVED',
                  putawayTaskIds: [71, 72],
                },
                lines: [],
              },
              { status: 201 },
            )
          : undefined,
    });

    await fillAndConfirm(await openReceive(user), user);
    expect(await screen.findByText(t.receiveToast.putaway('SYN-GI-91', 2))).toBeInTheDocument();
  });

  it('US2-7 그사이 이미 받은 출고(409 ALREADY_RECEIVED)는 안내하고 상세 · 도착 대기를 다시 받는다', async () => {
    const { user, gets } = setupScreen({
      route: `${BASE}?id=2`,
      respondWrite: () =>
        jsonResponse(
          { conflictCause: 'user', code: 'ALREADY_RECEIVED', message: 'already' },
          { status: 409 },
        ),
    });

    const dialog = await openReceive(user);
    await fillAndConfirm(dialog, user);
    expect(await dialog.findByText(tr.already)).toBeInTheDocument();

    const count = (suffix: string) => gets.filter((url) => url.pathname.endsWith(suffix)).length;
    const arrivalsBefore = count('/arrivals');
    const detailBefore = count('/material-issue-requests/2');
    await user.click(dialog.getByRole('button', { name: t.common.reload }));
    await waitFor(() => expect(count('/arrivals')).toBeGreaterThan(arrivalsBefore));
    expect(count('/material-issue-requests/2')).toBeGreaterThan(detailBefore);
  });

  it('덜 받은 출고는 「수령 부족」으로 보이고 [추가 수령]에서 미수령 수량만 받는다', async () => {
    const base = arrival(90).lines[0]!;
    const { user, writes, gets } = setupScreen({
      route: `${BASE}?id=2`,
      goodsIssues: [
        {
          goodsIssueId: 90,
          goodsIssueNo: 'SYN-GI-90',
          issuedAt: '2026-11-03T07:20:00Z',
          received: true,
          partiallyReceived: true,
          shopfloorReceiptId: 81,
        },
      ],
      partialArrivals: [
        arrival(90, {
          issuedAt: '2026-11-03T07:20:00Z',
          elapsedDays: 2,
          lines: [
            { ...base, issueQty: 30, receivedQty: 20, remainingQty: 10 },
            {
              ...base,
              goodsIssueLineId: 901,
              lotId: 1001,
              lotNo: 'SYN-L-901',
              issueQty: 5,
              receivedQty: 5,
              remainingQty: 0,
            },
          ],
        }),
      ],
    });

    const [partly] = await issueRows();
    expect(partly!.getByText(td.goodsIssues.receivedPartly)).toBeInTheDocument();
    await user.click(await partly!.findByRole('button', { name: td.goodsIssues.receiveRest }));
    const dialog = within(
      await screen.findByRole('dialog', { name: `${tr.titleRemainder} SYN-GI-90` }),
    );
    expect(dialog.getByRole('columnheader', { name: tr.columns.remaining })).toBeInTheDocument();
    expect(dialog.queryByText('SYN-L-901')).toBeNull();
    expect(dialog.getByText('10 KG')).toBeInTheDocument();

    const qty = dialog.getByRole('textbox', { name: tr.receivedLabel('SYN-IT-1 합성 동선') });
    const submit = dialog.getByRole('button', { name: tr.submit });
    await user.click(dialog.getByRole('checkbox', { name: tr.exceptionConfirm }));
    await user.type(qty, '11');
    expect(submit).toHaveAccessibleDescription(
      tr.qtyInvalidRemainder('SYN-IT-1 합성 동선', '10 KG'),
    );

    await user.clear(qty);
    await user.type(qty, '0');
    await user.click(dialog.getByRole('combobox', { name: tr.reasonLabel('SYN-IT-1 합성 동선') }));
    await user.click(await screen.findByRole('option', { name: '합성 덜 옴' }));
    expect(
      dialog.getByText(tr.nothingReceived, { selector: '[role="alert"]' }),
    ).toBeInTheDocument();
    expect(submit).toBeDisabled();

    await user.clear(qty);
    await user.type(qty, '6');
    expect(dialog.getByText(tr.diffNoticeInTransit)).toBeInTheDocument();
    await user.click(submit);

    await waitFor(() => expect(writesTo(writes, 'POST', '/arrivals/90:receive')).toHaveLength(1));
    const body = writesTo(writes, 'POST', '/arrivals/90:receive')[0]?.body as { lines: unknown[] };
    expect(body.lines).toEqual([
      expect.objectContaining({
        goodsIssueLineId: 900,
        issuedQty: 10,
        receivedQty: 6,
        varianceReasonCode: 'SHORT_DELIVERY',
      }),
    ]);
    expect(
      gets.some(
        (url) =>
          url.pathname.endsWith('/arrivals') && url.searchParams.get('receiptState') === 'PARTIAL',
      ),
    ).toBe(true);
  });

  it('덜 받은 출고를 알려 주지 않는 서버에는 덜 받은 도착을 묻지 않는다', async () => {
    const { gets } = setupScreen({ route: `${BASE}?id=2` });

    await issueRows();
    await waitFor(() => expect(gets.some((url) => url.pathname.endsWith('/arrivals'))).toBe(true));
    expect(gets.some((url) => url.searchParams.has('receiptState'))).toBe(false);
  });

  it('US3-3 진행 없는 요청은 [요청 취소] 확인 창(「피킹 지시도 닫힙니다」)에서 versionNo 와 함께 :cancel 로 보낸다', async () => {
    const { user, writes } = setupScreen({ route: `${BASE}?id=1` });
    const region = await detail();

    expect(region.queryByRole('button', { name: td.closeRemaining })).not.toBeInTheDocument();
    await user.click(region.getByRole('button', { name: td.cancel }));
    const confirm = within(
      await screen.findByRole('dialog', { name: t.cancelDialog.title('SYN-MIR-01') }),
    );
    expect(confirm.getByText(t.cancelDialog.body)).toBeInTheDocument();
    await user.click(confirm.getByRole('button', { name: t.cancelDialog.submit }));

    await waitFor(() => expect(writesTo(writes, 'POST', ':cancel')).toHaveLength(1));
    expect(writesTo(writes, 'POST', ':cancel')[0]?.body).toEqual({ versionNo: 4 });
  });

  it('US3-3 진행 있는 요청은 취소 대신 [잔량 마감] — 사유가 없으면 막고, 고르면 사유 · 메모 · versionNo 를 보낸다', async () => {
    const { user, writes } = setupScreen({ route: `${BASE}?id=2` });
    const region = await detail();

    expect(region.queryByRole('button', { name: td.cancel })).not.toBeInTheDocument();
    await user.click(region.getByRole('button', { name: td.closeRemaining }));
    const dialog = within(await screen.findByRole('dialog', { name: t.closeDialog.title }));
    expect(
      dialog.getByText(t.closeDialog.line('SYN-IT-1 합성 동선', '160 KG', '100 KG', '60 KG')),
    ).toBeInTheDocument();

    await user.click(dialog.getByRole('button', { name: t.closeDialog.submit }));
    expect(dialog.getByText(t.closeDialog.reasonRequired)).toBeInTheDocument();
    expect(writesTo(writes, 'POST', ':close-remaining')).toHaveLength(0);

    await user.click(dialog.getByRole('combobox', { name: t.closeDialog.reason }));
    expect(await screen.findByRole('option', { name: '합성 고객 사유' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: '합성 지난 사유' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('option', { name: '합성 자재 창고 결품' }));
    await user.type(dialog.getByLabelText(t.closeDialog.remark), '합성 납기 지연');
    await user.click(dialog.getByRole('button', { name: t.closeDialog.submit }));

    await waitFor(() => expect(writesTo(writes, 'POST', ':close-remaining')).toHaveLength(1));
    expect(writesTo(writes, 'POST', ':close-remaining')[0]?.body).toEqual({
      versionNo: 4,
      reasonCode: 'STOCK_OUT',
      remark: '합성 납기 지연',
    });
  });

  it('R5-1 집고 출고하지 않은 양이 있으면 [잔량 마감]이 잠기고 「집은 N 을 먼저 출고하세요」를 잇는다', async () => {
    setupScreen({ route: `${BASE}?id=3` });
    const region = await detail();

    const button = region.getByRole('button', { name: td.closeRemaining });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(td.pickedLock('120 KG'));
    expect(region.getByText(td.pickedNotIssued('120 KG'))).toBeInTheDocument();
  });

  it('US3-4 마감한 요청은 「출고 N, 마감 M, 사유」와 메모 · 닫은 사람 · 시각을 보이고 버튼이 없다', async () => {
    setupScreen({
      route: `${BASE}?id=4`,
      history: [
        {
          occurredAt: '2026-11-05T03:00:00Z',
          actorName: '합성 관리자',
          eventCode: 'CLOSED',
          detail: { reason: 'REMAINDER_CLOSED' },
        },
      ],
    });
    const region = await detail();

    expect(
      await region.findByText(
        `${td.closed('100 KG', '60 KG', '합성 자재 창고 결품')} ${td.closedBy('11-05 10:00', '합성 관리자')}`,
      ),
    ).toBeInTheDocument();
    expect(region.getByText(td.closedRemark('합성 납기 지연'))).toBeInTheDocument();
    expect(region.queryByRole('button', { name: td.closeRemaining })).not.toBeInTheDocument();
    expect(region.queryByRole('button', { name: td.cancel })).not.toBeInTheDocument();
  });

  it('409 VERSION_CONFLICT 면 「다른 사람이 먼저 바꿨습니다」와 [다시 불러오기]', async () => {
    const { user } = setupScreen({
      route: `${BASE}?id=1`,
      respondWrite: () =>
        jsonResponse(
          { conflictCause: 'user', code: 'VERSION_CONFLICT', message: 'conflict' },
          { status: 409 },
        ),
    });
    const region = await detail();

    await user.click(region.getByRole('button', { name: td.cancel }));
    await user.click(
      within(
        await screen.findByRole('dialog', { name: t.cancelDialog.title('SYN-MIR-01') }),
      ).getByRole('button', { name: t.cancelDialog.submit }),
    );

    expect(await region.findByText(t.errors.versionConflict)).toBeInTheDocument();
    expect(region.getByRole('button', { name: t.common.reload })).toBeInTheDocument();
  });

  it('상세는 다시 고를 때와 [조회] 때 새로 받는다 — 다른 기기의 출고가 바로 보이게', async () => {
    const { user, gets } = setupScreen({ route: `${BASE}?id=2` });
    const detailGets = () =>
      gets.filter((url) => url.pathname === '/logistics/material-issue-requests/2').length;
    await detail();
    await waitFor(() => expect(detailGets()).toBe(1));

    const list = within(await screen.findByRole('table', { name: tp.listLabel }));
    await user.click(list.getByRole('button', { name: tp.pickLabel('SYN-MIR-02') }));
    expect(
      await within(screen.getByRole('region', { name: td.label })).findByText(td.pickTitle),
    ).toBeInTheDocument();
    await user.click(list.getByRole('button', { name: tp.pickLabel('SYN-MIR-02') }));
    await detail();
    await waitFor(() => expect(detailGets()).toBe(2));

    const before = detailGets();
    await user.click(screen.getByRole('button', { name: t.common.search }));
    await waitFor(() => expect(detailGets()).toBeGreaterThan(before));
  });

  it('자재를 쓸 W/O 를 받으면 요청 품목에 생산라인을, W/O 탭에 W/O 와 생산일 · 생산라인 · 품목을 보인다', async () => {
    setupScreen({
      route: `${BASE}?id=2`,
      demand: {
        request: [
          demandWorkOrder(1, 'SYN-L2'),
          demandWorkOrder(2, 'SYN-L1'),
          demandWorkOrder(3, null),
        ],
        line: [demandWorkOrder(1, 'SYN-L2'), demandWorkOrder(2, 'SYN-L1')],
      },
    });

    const region = await detail();
    const lines = within(region.getByRole('table', { name: td.lines.label }));
    expect(lines.getByRole('columnheader', { name: td.lines.productionLine })).toBeInTheDocument();
    expect(lines.getByText('SYN-L2, SYN-L1')).toBeInTheDocument();

    fireEvent.click(region.getByRole('tab', { name: td.tabs.workOrders(3) }));
    const table = within(await region.findByRole('table', { name: td.workOrders.label }));
    const [, first, , third] = table.getAllByRole('row').map((row) => within(row));
    expect(first!.getByText('SYN-WO-1')).toBeInTheDocument();
    expect(first!.getByText('11-06(금)')).toBeInTheDocument();
    expect(first!.getByText('SYN-L2 합성 SYN-L2')).toBeInTheDocument();
    expect(first!.getByText('SYN-FG-1')).toBeInTheDocument();
    expect(third!.getByText('SYN-WO-3')).toBeInTheDocument();
    expect(third!.getAllByText(t.common.none).length).toBeGreaterThan(0);
  });

  it('자재를 쓸 W/O 가 빈 목록이면 W/O 탭에 없다는 안내를 보인다', async () => {
    setupScreen({ route: `${BASE}?id=2`, demand: { request: [], line: [] } });

    const region = await detail();
    fireEvent.click(region.getByRole('tab', { name: td.tabs.workOrders(0) }));
    expect(await region.findByText(td.workOrders.empty)).toBeInTheDocument();
  });

  it('자재를 쓸 W/O 를 주지 않는 서버에서는 생산라인 열과 W/O 탭이 없다', async () => {
    setupScreen({ route: `${BASE}?id=2` });

    const region = await detail();
    const lines = within(region.getByRole('table', { name: td.lines.label }));
    expect(lines.queryByRole('columnheader', { name: td.lines.productionLine })).toBeNull();
    expect(region.queryByRole('tab', { name: /^W\/O/u })).toBeNull();
  });
});
