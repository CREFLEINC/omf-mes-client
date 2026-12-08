import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse } from '../../test/api-harness';
import { setupScreen, writesTo } from './test-fixtures';

const t = messages.productionWarehouseReplenishment;
const ta = t.arrival;
const tr = t.receiveDialog;

const ARRIVAL = '/production/warehouse-replenishment?view=arrival';

const listTable = async () => within(await screen.findByRole('table', { name: ta.listLabel }));
const rowOf = async (no: string) => {
  const found = (await listTable()).getByText(no).closest('tr');
  if (found === null) throw new Error(`${no} 줄이 없다`);
  return within(found);
};

/** 하나씩 받기 창 — 출고 수량 그대로 적고 예외 확인을 체크한 뒤 [수령](#472). */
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

describe('W-02-12 생산 창고 보충 — 도착 대기 보기', () => {
  it('US2-3 창고 보충 출고마다 출고번호 · 요청번호 · 구분 · 생산 창고 · 도착 위치 · 품목/LOT · 출고 수량 · 출고 시각 · 경과를 보이고, 여러 줄은 펼친다', async () => {
    const { user, gets } = setupScreen({ route: ARRIVAL });

    const one = await rowOf('SYN-GI-91');
    expect(one.getByText('SYN-MIR-02')).toBeInTheDocument();
    expect(one.getByText(t.origin.DIRECT)).toBeInTheDocument();
    expect(one.getByText('SYN-PW-A 합성 생산창고 A')).toBeInTheDocument();
    /* 서버가 둔 위치는 코드(SYS-STAGING) 대신 역할 이름(G2 확인 2). */
    expect(await one.findByText('적치 대기')).toBeInTheDocument();
    expect(one.queryByText('SYS-STAGING')).toBeNull();
    expect(one.getByText('합성 동선, SYN-L-910')).toBeInTheDocument();
    expect(one.getByText('30 KG')).toBeInTheDocument();
    /* UTC 로 와도 공장 현지 시각(UTC+7). */
    expect(one.getByText('11-05 08:10')).toBeInTheDocument();
    expect(one.getByText(ta.elapsed(0))).not.toHaveClass('replenishment-late');

    /* 경과 3일 이상은 노랑(표시만). */
    expect((await rowOf('SYN-GI-92')).getByText(ta.elapsed(4))).toHaveClass('replenishment-late');

    /* 같은 품목 LOT 두 줄은 1품목 — 「품목, LOT 2개」와 수량 합(G2 확인 3). */
    const lots = await rowOf('SYN-GI-92');
    expect(lots.getByText(ta.lotCount('SYN-IT-1 합성 동선', 2))).toBeInTheDocument();
    expect(lots.getByText('30 KG')).toBeInTheDocument();

    const multi = await rowOf('SYN-GI-93');
    expect(multi.getByText(ta.itemCount(2))).toBeInTheDocument();
    expect(await multi.findByText('SYN-A-01 · 합성 A열 1칸')).toBeInTheDocument();
    await user.click(multi.getByRole('button', { name: ta.expand('SYN-GI-93') }));
    expect(multi.getByText('SYN-IT-2 합성 라벨지, SYN-L-932, 50 EA')).toBeInTheDocument();

    const query = gets.find((url) => url.pathname === '/logistics/replenishment-requests/arrivals');
    expect(query?.searchParams.get('plantId')).toBe('8401');
  });

  it('#472 관리웹에는 일괄 수령이 없고, 수령은 현장 PDA 가 원칙이라고 안내한다', async () => {
    const { writes } = setupScreen({ route: ARRIVAL });
    await listTable();

    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /수령\(차이 없음\)/ })).toBeNull();
    /* 어떤 출고가 오는지 · PDA 원칙과 수령이 무엇을 기록하는지는 ⓘ 의 설명으로 읽힌다. */
    expect(screen.getByRole('button', { name: ta.lead })).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: (name) =>
          name.replace(/\s+/g, ' ') === `${ta.pdaNote} ${ta.footNote}`.replace(/\s+/g, ' '),
      }),
    ).toBeInTheDocument();
    expect(writesTo(writes, 'POST', '/shopfloor-receipts:bulk')).toHaveLength(0);
  });

  it('#472 하나씩 받기는 받은 수량이 비어 있고, 예외 확인을 체크해야 수령이 켜진다', async () => {
    const { user, writes } = setupScreen({ route: ARRIVAL });

    await user.click((await rowOf('SYN-GI-91')).getByRole('button', { name: ta.receiveOne }));
    const dialog = within(await screen.findByRole('dialog', { name: `${tr.title} SYN-GI-91` }));
    expect(dialog.getByText(tr.exceptionWarning)).toBeInTheDocument();
    const qty = dialog.getByRole('textbox', { name: tr.receivedLabel('SYN-IT-1 합성 동선') });
    expect(qty).toHaveValue('');
    /* 아직 적지 않았을 뿐이라 빨간 안내는 없다 — [수령]만 잠긴다. */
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

  it('#472 출고일시 머리를 누르면 최신순 → 오래된순 → 정렬 없음으로 서버에 정렬을 보낸다', async () => {
    const { user, gets } = setupScreen({ route: ARRIVAL });
    await listTable();
    const lastSort = (): string | null =>
      gets
        .filter((url) => url.pathname.endsWith('/arrivals'))
        .at(-1)
        ?.searchParams.get('sort') ?? null;
    expect(lastSort()).toBeNull();

    await user.click(screen.getByRole('button', { name: ta.sort.toDesc }));
    await waitFor(() => expect(lastSort()).toBe('issuedAt,desc'));
    await user.click(screen.getByRole('button', { name: ta.sort.toAsc }));
    await waitFor(() => expect(lastSort()).toBe('issuedAt,asc'));
    await user.click(screen.getByRole('button', { name: ta.sort.toNone }));
    await waitFor(() => expect(lastSort()).toBeNull());
  });

  it('US2-5 [수령 처리]로 연 창 — 받은 수량을 바꾸면 차이 안내와 사유 필수, 모든 줄을 …:receive 로 보낸다', async () => {
    const { user, writes } = setupScreen({ route: ARRIVAL });

    /* 행의 다른 칸을 눌러서는 열리지 않는다 — 단추로만 연다(#472). */
    await user.click((await rowOf('SYN-GI-91')).getByText('SYN-PW-A 합성 생산창고 A'));
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click((await rowOf('SYN-GI-91')).getByRole('button', { name: ta.receiveOne }));
    const dialog = within(await screen.findByRole('dialog', { name: `${tr.title} SYN-GI-91` }));
    const qty = dialog.getByRole('textbox', { name: tr.receivedLabel('SYN-IT-1 합성 동선') });
    await user.click(dialog.getByRole('checkbox', { name: tr.exceptionConfirm }));
    const reason = dialog.getByRole('combobox', { name: tr.reasonLabel('SYN-IT-1 합성 동선') });
    expect(reason).not.toHaveAttribute('aria-required', 'true');
    await user.type(qty, '28');
    /* 시안(#472) — 수량 칸 아래 「2 KG 부족」, 표 아래 수량 차이 안내, 사유는 필수(머리 빨간 * · 빈 칸 빨간 바탕). */
    expect(dialog.getByText(tr.shortage('2 KG'))).toBeInTheDocument();
    expect(dialog.getByText(tr.diffNotice)).toBeInTheDocument();
    expect(
      dialog.getByRole('columnheader', { name: tr.columns.reason }).querySelector('.required-mark'),
    ).not.toBeNull();
    expect(reason).toHaveAttribute('aria-required', 'true');
    expect(reason.closest('td')).toHaveClass('replenishment-required-empty');
    /* 차이 사유 안내 문장은 두지 않는다 — [수령 확정] 설명으로만 읽힌다. */
    expect(dialog.queryByRole('alert')).toBeNull();
    const submit = dialog.getByRole('button', { name: tr.submit });
    expect(submit).toBeDisabled();
    expect(submit).toHaveAccessibleDescription(tr.reasonRequired('SYN-IT-1 합성 동선'));

    await user.click(dialog.getByRole('combobox', { name: tr.reasonLabel('SYN-IT-1 합성 동선') }));
    await user.click(await screen.findByRole('option', { name: '합성 덜 옴' }));
    expect(reason.closest('td')).not.toHaveClass('replenishment-required-empty');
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
    expect(body).toHaveProperty('receivedAt');
    expect(body).toHaveProperty('occurredAt');
    expect(body).not.toHaveProperty('destinationLocationId');
    expect(body).not.toHaveProperty('workOrderId');
  });

  it('US6-2 구역을 나눈 생산 창고로 받으면 「적치 지시 N건이 생겼습니다」를 알린다', async () => {
    const { user } = setupScreen({
      route: ARRIVAL,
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

    await user.click((await rowOf('SYN-GI-91')).getByRole('button', { name: ta.receiveOne }));
    await fillAndConfirm(
      within(await screen.findByRole('dialog', { name: `${tr.title} SYN-GI-91` })),
      user,
    );

    expect(await screen.findByText(t.receiveToast.putaway('SYN-GI-91', 2))).toBeInTheDocument();
  });

  it('US2-7 그사이 이미 받은 출고(409 ALREADY_RECEIVED)는 안내하고 목록을 다시 받게 한다', async () => {
    const { user, gets } = setupScreen({
      route: ARRIVAL,
      respondWrite: () =>
        jsonResponse(
          { conflictCause: 'user', code: 'ALREADY_RECEIVED', message: 'already' },
          { status: 409 },
        ),
    });

    await user.click((await rowOf('SYN-GI-91')).getByRole('button', { name: ta.receiveOne }));
    const dialog = within(await screen.findByRole('dialog', { name: `${tr.title} SYN-GI-91` }));
    await fillAndConfirm(dialog, user);
    expect(await dialog.findByText(tr.already)).toBeInTheDocument();

    const before = gets.filter((url) => url.pathname.endsWith('/arrivals')).length;
    await user.click(dialog.getByRole('button', { name: t.common.reload }));
    await waitFor(() =>
      expect(gets.filter((url) => url.pathname.endsWith('/arrivals')).length).toBeGreaterThan(
        before,
      ),
    );
  });
});
