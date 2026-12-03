import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { LotDispositionActions, type DispositionTarget } from './lot-disposition-actions';

const t = messages.stockStatus;

/* 입력 창 안쪽은 각 화면이 시험한다 — 여기서는 저장이 끝났을 때(onDone) 무엇을 다시 부르는지만 본다. */
vi.mock('../stock-reinstatement/reinstatement-dialog', () => ({
  ReinstatementDialog: ({ onDone }: { onDone: () => void }) => (
    <button type="button" onClick={onDone}>
      합성 재등록 저장
    </button>
  ),
}));

/** 그 LOT 의 처리 대기 판정만 주고, 무엇을 물었는지 남긴다. */
const DEFECT_WAREHOUSE = 91;
const FG_WAREHOUSE = 92;

interface StockRow {
  lotId: number;
  warehouseId: number;
  onHandQty?: number;
}

const renderActions = (
  decisions: {
    dispositionDecisionId: number;
    dispositionTypeCode: string;
    lotId?: number;
    lotNo?: string;
    decisionQty?: number;
  }[],
  target: DispositionTarget = { lotId: 6101 },
  /** LOT 잔액(창고별) — 재등록은 불량창고 재고만 되돌린다(omf-all-around#397). `'error'` 면 500. */
  stock: StockRow[] | 'error' | 'truncated' = [{ lotId: 6101, warehouseId: DEFECT_WAREHOUSE }],
) => {
  const sent: Request[] = [];
  const stub = createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === '/quality/disposition-decisions',
      respond: () =>
        jsonResponse({ items: decisions, page: { page: 1, size: 50, total: decisions.length } }),
    },
    {
      match: (request) => new URL(request.url).pathname === '/mdm/warehouses',
      respond: () =>
        jsonResponse({
          items: [{ warehouseId: DEFECT_WAREHOUSE, warehouseCode: 'WH-DEF', isDefect: true }],
          page: { page: 1, size: 200, total: 1 },
        }),
    },
    {
      match: (request) => new URL(request.url).pathname === '/inventory/balances',
      respond: (request) => {
        if (stock === 'error') return jsonResponse({ errors: [] }, { status: 500 });
        if (stock === 'truncated') {
          /* 총계보다 덜 오고 다음 쪽이 엉뚱하면 다 받지 못한 것이다(fetchAllPages truncated). */
          return jsonResponse({
            summary: {},
            items: [{ lotId: 6101, warehouseId: 92, onHandQty: 10 }],
            page: { page: 1, size: 200, total: 999 },
          });
        }
        const query = new URL(request.url).searchParams;
        const lotId = query.get('lotId');
        const rows = stock
          .filter((row) => lotId === null || String(row.lotId) === lotId)
          .map((row) => ({ ...row, onHandQty: row.onHandQty ?? 10 }));
        return jsonResponse({
          summary: {},
          items: rows,
          page: { page: 1, size: 200, total: rows.length },
        });
      },
    },
  ]);
  const { queryClient } = renderWithProviders(
    <LotDispositionActions target={target} scope="product" />,
    {
      fetch: async (request) => {
        sent.push(request.clone());
        return stub(request);
      },
    },
  );

  return Object.assign(sent, { queryClient });
};

describe('LotDispositionActions — 현황 관리 LOT 상세의 재등록 · 폐기 요청(omf-all-around#375)', () => {
  it('그 LOT 의 처리 대기 판정을 메뉴 범위의 품목유형으로 묻는다', async () => {
    const sent = renderActions([]);

    await waitFor(() => expect(sent).toHaveLength(1));
    const query = new URL(sent[0]?.url ?? 'http://api.test').searchParams;
    expect(query.get('lotId')).toBe('6101');
    expect(query.get('actionPending')).toBe('true');
    /* 계약이 `explode: false` 라 쉼표로 이어 한 값으로 싣는다. */
    expect(query.get('itemTypeCode')).toBe('FINISHED,MERCHANDISE');
  });

  /* 할 수 없는 일의 단추는 세우지 않고 안내만 낸다(사용자 지시 2026-12-02). */
  it('처리 대기 판정이 없으면 두 단추 대신 안내를 낸다', async () => {
    renderActions([]);

    expect(await screen.findByText(t.actions.noDisposition)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.actions.reinstate })).toBeNull();
    expect(screen.queryByRole('button', { name: t.actions.requestDisposal })).toBeNull();
  });

  it('정상 · 특채 판정이면 [재등록]만 보인다', async () => {
    renderActions([{ dispositionDecisionId: 3101, dispositionTypeCode: 'CONCESSION' }]);

    expect(await screen.findByRole('button', { name: t.actions.reinstate })).toBeEnabled();
    expect(screen.queryByRole('button', { name: t.actions.requestDisposal })).toBeNull();
    expect(screen.queryByText(t.actions.noDisposition)).toBeNull();
  });

  it('폐기 판정이면 [폐기 요청]만 보인다', async () => {
    renderActions([{ dispositionDecisionId: 3102, dispositionTypeCode: 'SCRAP' }]);

    expect(await screen.findByRole('button', { name: t.actions.requestDisposal })).toBeEnabled();
    expect(screen.queryByRole('button', { name: t.actions.reinstate })).toBeNull();
  });

  it('고른 줄(창고 · 품목)이면 그 창고 · 품목의 판정을 묻는다', async () => {
    const sent = renderActions([], { warehouseId: 13, itemId: 2401 });

    await waitFor(() => expect(sent).toHaveLength(1));
    const query = new URL(sent[0]?.url ?? 'http://api.test').searchParams;
    expect(query.get('warehouseId')).toBe('13');
    expect(query.get('itemId')).toBe('2401');
    expect(query.has('lotId')).toBe(false);
  });

  it('고른 줄이 없으면 묻지 않고 단추도 안내도 내지 않는다', async () => {
    const sent = renderActions([], null);

    expect(screen.queryByRole('button', { name: t.actions.reinstate })).toBeNull();
    expect(screen.queryByRole('button', { name: t.actions.requestDisposal })).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(sent).toHaveLength(0);
  });

  it('폐기 판정이 여럿이면 어느 LOT 인지 먼저 고르게 한다', async () => {
    const user = userEvent.setup();
    renderActions(
      [
        {
          dispositionDecisionId: 3102,
          dispositionTypeCode: 'SCRAP',
          lotNo: 'LOT-A',
          decisionQty: 10,
        },
        {
          dispositionDecisionId: 3103,
          dispositionTypeCode: 'SCRAP',
          lotNo: 'LOT-B',
          decisionQty: 20,
        },
      ],
      { warehouseId: 13, itemId: 2401 },
    );

    const button = await screen.findByRole('button', { name: t.actions.requestDisposal });
    await user.click(button);

    const dialog = await screen.findByRole('dialog', { name: t.pick.disposalTitle });
    expect(within(dialog).getByRole('radio', { name: /LOT-A/ })).toBeChecked();
    expect(within(dialog).getByRole('radio', { name: /LOT-B/ })).toBeInTheDocument();
  });

  /* 재등록은 불량창고 재고만 되돌린다 — 못 하는 단추는 세우지 않고 안내만(사용자 지시 2026-12-03 · omf-all-around#397). */
  it('판정 LOT 재고가 불량창고에 있으면 [재등록]을 세운다', async () => {
    renderActions([{ dispositionDecisionId: 3101, dispositionTypeCode: 'NORMAL', lotId: 6101 }]);

    expect(await screen.findByRole('button', { name: t.actions.reinstate })).toBeEnabled();
    expect(screen.queryByText(t.actions.notInDefectWarehouse)).toBeNull();
  });

  it('판정 LOT 재고가 불량창고에 없으면 [재등록] 대신 안내만 낸다', async () => {
    renderActions(
      [{ dispositionDecisionId: 3101, dispositionTypeCode: 'NORMAL', lotId: 6101 }],
      { lotId: 6101 },
      [{ lotId: 6101, warehouseId: FG_WAREHOUSE }],
    );

    expect(await screen.findByText(t.actions.notInDefectWarehouse)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.actions.reinstate })).toBeNull();
    expect(screen.queryByText(t.actions.noDisposition)).toBeNull();
  });

  it('잔액을 못 읽으면 가르지 않고 [재등록]을 세운다(판정은 서버에 맡긴다)', async () => {
    renderActions(
      [{ dispositionDecisionId: 3101, dispositionTypeCode: 'NORMAL', lotId: 6101 }],
      { lotId: 6101 },
      'error',
    );

    expect(await screen.findByRole('button', { name: t.actions.reinstate })).toBeEnabled();
    expect(screen.queryByText(t.actions.notInDefectWarehouse)).toBeNull();
  });

  it('잔액이 잘려 다 못 받으면 가르지 않고 [재등록]을 세운다', async () => {
    renderActions(
      [{ dispositionDecisionId: 3101, dispositionTypeCode: 'NORMAL', lotId: 6101 }],
      { lotId: 6101 },
      'truncated',
    );

    expect(await screen.findByRole('button', { name: t.actions.reinstate })).toBeEnabled();
    expect(screen.queryByText(t.actions.notInDefectWarehouse)).toBeNull();
  });

  it('불량창고는 isDefect 로 따로 묻는다', async () => {
    const sent = renderActions([
      { dispositionDecisionId: 3101, dispositionTypeCode: 'NORMAL', lotId: 6101 },
    ]);

    await screen.findByRole('button', { name: t.actions.reinstate });
    const read = sent.find((request) => new URL(request.url).pathname === '/mdm/warehouses');
    expect(new URL(read?.url ?? 'http://api.test').searchParams.get('isDefect')).toBe('true');
  });

  it('LOT 이 없는 판정은 잔액을 묻지 않고 [재등록]을 세운다', async () => {
    const sent = renderActions([{ dispositionDecisionId: 3101, dispositionTypeCode: 'NORMAL' }]);

    expect(await screen.findByRole('button', { name: t.actions.reinstate })).toBeEnabled();
    expect(sent.some((request) => request.url.includes('/inventory/balances'))).toBe(false);
  });

  it('불량창고 재고가 없어도 폐기 판정의 [폐기 요청]은 그대로 두고 안내를 함께 낸다', async () => {
    renderActions(
      [
        { dispositionDecisionId: 3101, dispositionTypeCode: 'NORMAL', lotId: 6101 },
        { dispositionDecisionId: 3102, dispositionTypeCode: 'SCRAP', lotId: 6101 },
      ],
      { lotId: 6101 },
      [{ lotId: 6101, warehouseId: FG_WAREHOUSE }],
    );

    expect(await screen.findByText(t.actions.notInDefectWarehouse)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.actions.requestDisposal })).toBeEnabled();
  });

  it('고른 줄(창고 · 품목)이면 품목 잔액을 한 번 읽고, 불량창고 재고가 있는 LOT 의 판정만 고른다', async () => {
    const user = userEvent.setup();
    const sent = renderActions(
      [
        { dispositionDecisionId: 3101, dispositionTypeCode: 'NORMAL', lotId: 6101, lotNo: 'LOT-A' },
        { dispositionDecisionId: 3103, dispositionTypeCode: 'NORMAL', lotId: 6102, lotNo: 'LOT-B' },
      ],
      { warehouseId: 13, itemId: 2401 },
      [
        { lotId: 6101, warehouseId: DEFECT_WAREHOUSE },
        { lotId: 6102, warehouseId: FG_WAREHOUSE },
      ],
    );

    await user.click(await screen.findByRole('button', { name: t.actions.reinstate }));

    /* 고를 판정이 LOT-A 하나뿐이라 고르는 창 없이 바로 연다. */
    expect(screen.queryByRole('dialog', { name: t.pick.reinstateTitle })).toBeNull();
    expect(screen.getByRole('button', { name: '합성 재등록 저장' })).toBeInTheDocument();
    const balanceReads = sent.filter((request) => request.url.includes('/inventory/balances'));
    expect(balanceReads).toHaveLength(1);
    const query = new URL(balanceReads[0]?.url ?? 'http://api.test').searchParams;
    expect(query.get('itemId')).toBe('2401');
    expect(query.has('lotId')).toBe(false);
  });

  /* 재등록은 수불을 남긴다 — 수불 이력이 새로고침 전까지 낡아 있지 않게 한다(omf-all-around#388). */
  it('재등록을 저장하면 수불 이력 목록도 다시 부른다', async () => {
    const user = userEvent.setup();
    const { queryClient } = renderActions([
      { dispositionDecisionId: 3101, dispositionTypeCode: 'CONCESSION' },
    ]);
    const historyKey = ['stock-status-transactions', 'list', { lotId: 6101 }];
    queryClient.setQueryData(historyKey, { items: [], page: { page: 1, size: 50, total: 0 } });

    await user.click(await screen.findByRole('button', { name: t.actions.reinstate }));
    await user.click(screen.getByRole('button', { name: '합성 재등록 저장' }));

    expect(queryClient.getQueryState(historyKey)?.isInvalidated).toBe(true);
  });
});
