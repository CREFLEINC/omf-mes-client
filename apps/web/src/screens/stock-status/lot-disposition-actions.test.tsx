import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { LotDispositionActions, type DispositionTarget } from './lot-disposition-actions';

const t = messages.stockStatus;

/** 그 LOT 의 처리 대기 판정만 주고, 무엇을 물었는지 남긴다. */
const renderActions = (
  decisions: {
    dispositionDecisionId: number;
    dispositionTypeCode: string;
    lotNo?: string;
    decisionQty?: number;
  }[],
  target: DispositionTarget = { lotId: 6101 },
) => {
  const sent: Request[] = [];
  const stub = createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === '/quality/disposition-decisions',
      respond: () =>
        jsonResponse({ items: decisions, page: { page: 1, size: 50, total: decisions.length } }),
    },
  ]);
  renderWithProviders(<LotDispositionActions target={target} scope="product" />, {
    fetch: async (request) => {
      sent.push(request.clone());
      return stub(request);
    },
  });

  return sent;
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
});
