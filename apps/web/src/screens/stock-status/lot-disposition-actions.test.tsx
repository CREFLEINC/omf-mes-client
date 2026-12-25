import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import {
  LotDispositionActions,
  supplierReturnPathOf,
  type DispositionTarget,
} from './lot-disposition-actions';

const t = messages.stockStatus;

vi.mock('../stock-reinstatement/reinstatement-dialog', () => ({
  ReinstatementDialog: ({ onDone }: { onDone: () => void }) => (
    <button type="button" onClick={onDone}>
      합성 재등록 저장
    </button>
  ),
}));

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
    returnMethodCode?: string;
  }[],
  target: DispositionTarget = { lotId: 6101 },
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
    expect(query.get('itemTypeCode')).toBe('FINISHED,MERCHANDISE');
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

    expect(screen.queryByRole('dialog', { name: t.pick.reinstateTitle })).toBeNull();
    expect(screen.getByRole('button', { name: '합성 재등록 저장' })).toBeInTheDocument();
    const balanceReads = sent.filter((request) => request.url.includes('/inventory/balances'));
    expect(balanceReads).toHaveLength(1);
    const query = new URL(balanceReads[0]?.url ?? 'http://api.test').searchParams;
    expect(query.get('itemId')).toBe('2401');
    expect(query.has('lotId')).toBe(false);
  });

  it('공급사 반품 판정이 있으면 그 LOT 의 최근 입고 전표를 LOT 번호로 찾는다', async () => {
    const user = userEvent.setup();
    const sent = renderActions([
      { dispositionDecisionId: 3201, dispositionTypeCode: 'RETURN', lotId: 6101, lotNo: 'LOT-R' },
    ]);

    await user.click(await screen.findByRole('button', { name: t.actions.supplierReturn }));

    await waitFor(() => {
      expect(sent.some((request) => request.url.includes('/logistics/goods-receipt-lines'))).toBe(
        true,
      );
    });
    const lookup = sent.find((request) => request.url.includes('/logistics/goods-receipt-lines'));
    const query = new URL(lookup?.url ?? 'http://api.test').searchParams;
    expect(query.get('lotNo')).toBe('LOT-R');
    expect(query.get('size')).toBe('1');
  });

  it('공장간 반송 판정은 공급사 반품이 아니라 반송 단추를 낸다', async () => {
    renderActions([
      {
        dispositionDecisionId: 3202,
        dispositionTypeCode: 'RETURN',
        lotId: 6101,
        returnMethodCode: 'INTERPLANT_RETURN',
      },
    ]);

    expect(await screen.findByRole('button', { name: t.actions.interplantReturn })).toBeEnabled();
    expect(screen.queryByRole('button', { name: t.actions.supplierReturn })).toBeNull();
  });

  it('찾은 입고 전표를 고른 채로 공급사 반품 화면을 연다', () => {
    expect(supplierReturnPathOf(9001)).toBe('/logistics/supplier-return?gr=9001');
    expect(supplierReturnPathOf(null)).toBe('/logistics/supplier-return');
  });
});
