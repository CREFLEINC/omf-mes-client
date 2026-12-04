import { messages } from '@omf-mes/i18n';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { AdjustDialog } from './adjust-dialog';
import { balance } from './fixtures';

/* [재고 조정] 창 — 조정 사유 · 조정 수량을 채우기 전에는 [승인 없이 반영] · [조정 상신]이 잠긴다(omf-all-around#405). */
const t = messages.stockStatus.adjust;
const listBody = (items: unknown[]) => ({
  items,
  page: { page: 1, size: 200, total: items.length },
});

const routes = [
  {
    match: (request: Request) =>
      request.method === 'GET' && new URL(request.url).pathname === '/inventory/balances',
    respond: () =>
      jsonResponse(
        listBody([
          balance({
            groupBy: 'LOT',
            inventoryBalanceId: 9551,
            locationId: 9201,
            lotId: 9401,
            lotNo: 'SAMPLE-LOT-0001',
            onHandQty: 120,
          }),
        ]),
      ),
  },
  {
    match: (request: Request) => request.method === 'GET',
    respond: () => jsonResponse(listBody([])),
  },
];

const renderDialog = () =>
  renderWithProviders(
    <AdjustDialog
      target={{ kind: 'lot', warehouseId: 9101, lotId: 9401, label: 'SAMPLE-LOT-0001' }}
      filterQuery={{}}
      scope="material"
      onClose={vi.fn()}
      onDone={vi.fn()}
    />,
    { fetch: createStubFetch(routes) },
  );

describe('AdjustDialog — 필수 칸을 채우기 전에는 잠근다(omf-all-around#405)', () => {
  it('조정 사유 · 조정 수량이 비면 두 단추가 잠긴다 — 잠긴 까닭 문구는 따로 내지 않는다', async () => {
    renderDialog();

    await screen.findByRole('textbox', { name: /SAMPLE-LOT-0001/ });
    for (const name of [t.postWithoutApproval, t.submit]) {
      const button = screen.getByRole('button', { name });
      expect(button).toBeDisabled();
    }
    expect(screen.queryByText(t.errors.reasonRequired)).toBeNull();
  });

  it('조정 수량을 넣어도 사유가 없으면 잠긴 채다', async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.type(await screen.findByRole('textbox', { name: /SAMPLE-LOT-0001/ }), '1');

    const submit = screen.getByRole('button', { name: t.submit });
    expect(submit).toBeDisabled();
    expect(screen.queryByText(t.errors.reasonRequired)).toBeNull();
  });
});
