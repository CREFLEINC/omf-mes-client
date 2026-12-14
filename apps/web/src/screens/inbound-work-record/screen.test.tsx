import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';
import { FINAL, IQC_PENDING, PLANT, READY, RECEIVING, ROUTE, workRecordStub } from './fixtures';
import type { WorkRecordLot } from './forward-contract';
import { SessionProvider } from '../../patterns/session';
import { SYNTHETIC_SESSION } from '../../test/session-harness';
import { InboundWorkRecordScreen } from './screen';

const t = messages.inboundWorkRecord;

const setup = (route = ROUTE) => {
  const stub = workRecordStub();
  renderWithProviders(
    <SessionProvider>
      <InboundWorkRecordScreen />
    </SessionProvider>,
    {
      session: SYNTHETIC_SESSION,
      fetch: stub.fetch,
      route,
    },
  );
  return { ...stub, user: userEvent.setup() };
};

const listTable = () => screen.findByRole('table', { name: t.list.label });
const rowOf = async (inboundLotNo: string) => {
  const table = await listTable();
  const cell = await within(table).findByRole('button', { name: t.list.open(inboundLotNo) });
  return cell.closest('tr') as HTMLElement;
};
const drawer = async (inboundLotNo: string) => {
  const pane = await screen.findByRole('region', { name: t.detail.label });
  await within(pane).findByText(inboundLotNo);
  return pane;
};

describe('W-01-16 입하/입고 작업 기록 — 쪽 나눔(성능 점검 중-3)', () => {
  const many = Array.from({ length: 25 }, (_, index) => ({
    ...READY,
    inboundLotId: 9500 + index,
    inboundLotNo: `IL-MANY-${String(index).padStart(2, '0')}`,
  }));

  it('20줄씩 그리고 다음 쪽에서 나머지를 그린다', async () => {
    const stub = workRecordStub({ rows: many });
    renderWithProviders(
      <SessionProvider>
        <InboundWorkRecordScreen />
      </SessionProvider>,
      { session: SYNTHETIC_SESSION, fetch: stub.fetch, route: ROUTE },
    );
    const user = userEvent.setup();

    await rowOf('IL-MANY-00');
    const table = await listTable();
    expect(within(table).queryByRole('button', { name: t.list.open('IL-MANY-20') })).toBeNull();
    await user.click(screen.getByRole('button', { name: '다음' }));
    expect(await rowOf('IL-MANY-24')).toBeInTheDocument();
    expect(within(table).queryByRole('button', { name: t.list.open('IL-MANY-00') })).toBeNull();
  });

  it('다른 화면 링크로 연 입하 LOT 은 그 줄이 있는 쪽을 연다', async () => {
    const stub = workRecordStub({ rows: many });
    renderWithProviders(
      <SessionProvider>
        <InboundWorkRecordScreen />
      </SessionProvider>,
      { session: SYNTHETIC_SESSION, fetch: stub.fetch, route: `${ROUTE}&open=9522` },
    );

    expect(await rowOf('IL-MANY-22')).toBeInTheDocument();
  });
});

describe('W-01-16 입하/입고 작업 기록 — 목록', () => {
  it('US8-1 보기 선택칸에 마감 승인 대기가 서고, 마감 승인 대기 행에 자동 마감 · 입하/입고 수량이 나타나고 P/O 매칭 열은 없다', async () => {
    setup();

    const row = await rowOf(READY.inboundLotNo);
    expect(screen.getByRole('combobox', { name: t.views.label })).toHaveTextContent(t.views.ready);

    expect(screen.queryByRole('columnheader', { name: 'P/O 매칭' })).toBeNull();
    expect(within(row).queryByText('0031/10: 300')).toBeNull();
    expect(within(row).getByText(t.list.readyChip)).toBeVisible();
    expect(within(row).getByText(t.list.autoClosed)).toBeVisible();
    expect(within(row).getAllByText('2,050')).toHaveLength(2);
    expect(screen.getByRole('columnheader', { name: t.list.columns.status })).toBeVisible();
  });

  it('US8-1 새 흐름(ON_FINALIZE) 입하 LOT 만 묻는다 — 이전 데이터는 나오지 않는다', async () => {
    const { recorded } = setup();

    await rowOf(READY.inboundLotNo);
    const lists = recorded.filter((call) => call.url.pathname === '/logistics/inbound-lots');
    expect(lists).toHaveLength(1);
    for (const call of lists) {
      expect(call.url.searchParams.get('erpSendModeCode')).toBe('ON_FINALIZE');
      expect(call.url.searchParams.get('plantId')).toBe('8401');
      expect(call.url.searchParams.get('receivingDateFrom')).toBe('2026-11-01');
      expect(call.url.searchParams.get('receivingDateTo')).toBe('2026-11-12');
    }
  });

  it('US8-2 마감 승인 대기는 finalizable 로만 묻고, IQC 가 남은 입하 LOT 은 진행 중에 이유와 함께 선다', async () => {
    const { recorded, user } = setup();

    await rowOf(READY.inboundLotNo);
    const ready = await listTable();
    expect(within(ready).queryByText(IQC_PENDING.inboundLotNo)).toBeNull();
    const readyCall = recorded.find(
      (call) =>
        call.url.pathname === '/logistics/inbound-lots' &&
        call.url.searchParams.get('finalizable') === 'true',
    );
    expect(readyCall).toBeDefined();

    await user.click(screen.getByRole('combobox', { name: t.views.label }));
    await user.click(screen.getByRole('option', { name: t.views.prog }));

    const row = await rowOf(IQC_PENDING.inboundLotNo);
    expect(within(row).getByText(t.blockers.IQC_IN_PROGRESS(2))).toBeVisible();
    const receiving = await rowOf(RECEIVING.inboundLotNo);
    expect(within(receiving).getByText(t.list.receiving)).toBeVisible();
    expect(screen.getByRole('columnheader', { name: t.list.columns.reason })).toBeVisible();
  });

  it('US8-1 보기에 입하 LOT 이 없으면 빈 상태 문구', async () => {
    const stub = workRecordStub({ rows: [IQC_PENDING] });
    renderWithProviders(
      <SessionProvider>
        <InboundWorkRecordScreen />
      </SessionProvider>,
      {
        session: SYNTHETIC_SESSION,
        fetch: stub.fetch,
        route: ROUTE,
      },
    );

    expect(await screen.findByText(t.list.empty(t.views.ready))).toBeVisible();
  });
});

describe('W-01-16 입하/입고 작업 기록 — 상세', () => {
  it('US8-1 상세에 마감 점검 줄 · P/O 라인 발주량 · 이전 받은 양 · 이번 매칭, P/O 없음, 자재 관리 LOT 가 서고 허용치 · 남은 한도 · 합계는 [매칭 수정] 중에만', async () => {
    const { user } = setup();

    await user.click(within(await rowOf(READY.inboundLotNo)).getByRole('button'));

    const dialog = await drawer(READY.inboundLotNo);
    const check = within(dialog).getByRole('group', { name: t.detail.check.label });
    expect(check).toHaveAttribute('data-state', 'mismatch');
    expect(within(check).getByText('1,875')).toBeVisible();
    expect(within(check).getByText(t.detail.check.unallocated('175'))).toBeVisible();
    expect(within(check).getByRole('button', { name: t.detail.finalize })).toBeEnabled();

    const match = await within(dialog).findByRole('table', { name: t.detail.matchLabel });
    const { tolerance, remaining, ...shown } = t.detail.matchColumns;
    for (const name of Object.values(shown))
      expect(within(match).getByRole('columnheader', { name })).toBeVisible();
    for (const name of [tolerance, remaining])
      expect(within(match).queryByRole('columnheader', { name })).toBeNull();
    const over = within(match).getByText('PO-SYN-0012 · 10').closest('tr') as HTMLElement;
    expect(within(over).getByText('1,500')).toBeVisible();
    expect(within(over).getByText('0')).toBeVisible();
    expect(within(over).getByText(t.detail.excessChip('75'))).toBeVisible();
    const late = within(match).getByText('PO-SYN-0077 · 10').closest('tr') as HTMLElement;
    expect(within(late).getByText(t.detail.openedAfterClose)).toBeVisible();
    expect(within(match).getByText('175')).toBeVisible();
    expect(within(match).queryByText(t.detail.totalLabel)).toBeNull();

    const lots = within(dialog).getByRole('table', { name: t.detail.lotsLabel });
    expect(within(lots).getAllByText(t.detail.lotStatus.received)).toHaveLength(3);

    await user.click(within(dialog).getByRole('button', { name: t.detail.editMatch }));
    for (const name of [tolerance, remaining])
      expect(within(match).getByRole('columnheader', { name })).toBeVisible();
    expect(within(over).getByText('+100')).toBeVisible();
    expect(within(over).getByText('25')).toBeVisible();
    expect(within(match).getByText(t.detail.total('2,050', '2,050', 'EA'))).toBeVisible();
  });

  it('US8-2 진행 중 상세는 finalizeBlockers 문구로 최종 마감할 수 없는 이유를 말하고 [최종 마감]이 꺼져 있다', async () => {
    const { user } = setup(`${ROUTE}&view=prog&open=${String(IQC_PENDING.inboundLotId)}`);

    const dialog = await drawer(IQC_PENDING.inboundLotNo);
    expect(
      await within(dialog).findByText(t.detail.blocked(t.blockers.IQC_IN_PROGRESS(2))),
    ).toBeVisible();
    expect(within(dialog).getAllByText(t.detail.lotStatus.iqcInProgress)).toHaveLength(2);
    expect(within(dialog).getByRole('button', { name: t.detail.finalize })).toBeDisabled();
    expect(await within(dialog).findByRole('button', { name: t.detail.editMatch })).toBeVisible();
    await user.click(within(await rowOf(IQC_PENDING.inboundLotNo)).getByRole('button'));
    expect(await within(dialog).findByText(t.detail.pickTitle)).toBeVisible();
  });

  it('G2 L4 다른 화면이 ?open= 만 넘기면 그 입하 LOT 의 보기(진행 중)로 목록을 맞춘다', async () => {
    setup(`/logistics/inbound-work-record?open=${String(IQC_PENDING.inboundLotId)}`);

    expect(await drawer(IQC_PENDING.inboundLotNo)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: t.views.label })).toHaveTextContent(t.views.prog),
    );
  });

  it('US8-2 입하 중 상세는 매칭 표 대신 「아직 입하 중」 안내', async () => {
    setup(`${ROUTE}&view=prog&open=${String(RECEIVING.inboundLotId)}`);

    const dialog = await drawer(RECEIVING.inboundLotNo);
    expect(await within(dialog).findByText(t.detail.noMatchYet)).toBeVisible();
    expect(within(dialog).queryByRole('button', { name: t.detail.editMatch })).toBeNull();
    expect(within(dialog).getAllByText(t.detail.lotStatus.received).length).toBeGreaterThan(0);
  });

  it('US8-4 최종 마감 보기 · 상세는 읽기 전용 — 시각 · 사람과 불변 안내, [매칭 수정] · [최종 마감] 없음', async () => {
    const { user } = setup(`${ROUTE}&view=final`);

    const row = await rowOf(FINAL.inboundLotNo);
    expect(screen.getByRole('columnheader', { name: t.list.columns.finalized })).toBeVisible();
    expect(within(row).getByText('11-11 09:20')).toBeVisible();

    await user.click(within(row).getByRole('button'));
    const dialog = await drawer(FINAL.inboundLotNo);
    expect(
      await within(dialog).findByText(t.detail.finalized('11-11 09:20', '합성 관리자 나')),
    ).toBeVisible();
    await within(dialog).findByRole('table', { name: t.detail.matchLabel });
    expect(within(dialog).queryByRole('button', { name: t.detail.editMatch })).toBeNull();
    expect(within(dialog).queryByRole('button', { name: t.detail.finalize })).toBeNull();
  });

  it('US8-4 「ERP 송신 상태」 칸 · [ERP 반영] 단추가 없다(#265)', async () => {
    const { user } = setup(`${ROUTE}&view=final`);

    await user.click(within(await rowOf(FINAL.inboundLotNo)).getByRole('button'));
    const dialog = await drawer(FINAL.inboundLotNo);
    await within(dialog).findByRole('table', { name: t.detail.matchLabel });

    expect(screen.queryByText(/ERP 송신/)).toBeNull();
    expect(screen.queryByRole('button', { name: /ERP/ })).toBeNull();
  });
});

describe('W-01-16 입하/입고 작업 기록 — 외자 통관번호 확인', () => {
  const CUSTOMS_READY: WorkRecordLot = {
    ...READY,
    customsMissing: [
      {
        purchaseOrderLineId: 505,
        erpPurchaseOrderNo: 'PO-SYN-0031',
        lineNo: 5,
        itemCode: 'SYN-ITEM-05',
        itemName: '합성 품목 마',
      },
    ],
  };

  it('통관번호가 빈 외자 줄이 있으면 목록에 「통관번호 확인」, 상세에 줄과 안내를 보이고 [최종 마감]은 막지 않는다', async () => {
    const stub = workRecordStub({ rows: [CUSTOMS_READY] });
    renderWithProviders(
      <SessionProvider>
        <InboundWorkRecordScreen />
      </SessionProvider>,
      {
        session: SYNTHETIC_SESSION,
        fetch: stub.fetch,
        route: `${ROUTE}&open=${String(CUSTOMS_READY.inboundLotId)}`,
      },
    );

    const row = await rowOf(CUSTOMS_READY.inboundLotNo);
    expect(within(row).getByText(t.list.customsChip)).toBeVisible();
    const pane = await drawer(CUSTOMS_READY.inboundLotNo);
    expect(within(pane).getByText(t.detail.customsTitle)).toBeVisible();
    expect(
      within(pane).getByText(t.detail.customsLine('PO-SYN-0031', 5, 'SYN-ITEM-05', '합성 품목 마')),
    ).toBeVisible();
    expect(within(pane).getByRole('button', { name: t.detail.finalize })).toBeEnabled();
  });

  it('빈 줄이 없으면 알림이 없다', async () => {
    setup(`${ROUTE}&open=${String(READY.inboundLotId)}`);

    const pane = await drawer(READY.inboundLotNo);
    expect(within(pane).queryByText(t.detail.customsTitle)).toBeNull();
    expect(screen.queryByText(t.list.customsChip)).toBeNull();
  });
});

describe('W-01-16 입하/입고 작업 기록 — 조회 조건', () => {
  const PLANT_2 = { ...PLANT, plantId: 8402, plantCode: 'G2', plantName: '합성 2공장' };
  const setupPlants = (route = ROUTE) => {
    const stub = workRecordStub({ plants: [PLANT, PLANT_2] });
    renderWithProviders(
      <SessionProvider>
        <InboundWorkRecordScreen />
      </SessionProvider>,
      {
        session: SYNTHETIC_SESSION,
        fetch: stub.fetch,
        route,
      },
    );
    return { ...stub, user: userEvent.setup() };
  };

  it('공장이 여럿이어도 공장 칸 · 「조건 더보기」가 없고 첫 공장으로 조회한다', async () => {
    const { recorded } = setupPlants();

    await rowOf(READY.inboundLotNo);
    expect(screen.queryByRole('combobox', { name: '공장' })).toBeNull();
    expect(screen.queryByRole('button', { name: messages.common.filterMore.open })).toBeNull();
    expect(
      recorded
        .filter((call) => call.url.pathname === '/logistics/inbound-lots')
        .every((call) => call.url.searchParams.get('plantId') === '8401'),
    ).toBe(true);
  });

  it('찾기 칸에 친 값은 [조회]를 눌러야 목록에 걸린다', async () => {
    const { user } = setup();

    await rowOf(READY.inboundLotNo);
    await user.type(screen.getByRole('searchbox', { name: t.filters.query }), 'zzz-없는-값');
    expect(await rowOf(READY.inboundLotNo)).toBeVisible();

    await user.click(screen.getByRole('button', { name: messages.common.search }));

    await waitFor(() => {
      expect(
        within(screen.getByRole('table', { name: t.list.label })).queryByRole('button', {
          name: t.list.open(READY.inboundLotNo),
        }),
      ).toBeNull();
    });
  });
});
