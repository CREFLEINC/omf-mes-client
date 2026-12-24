import type { DashboardQualityLots } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { expectFooterCloseOnly } from './expect-footer-close';
import { FilterQueryContext } from './period';
import { QualityOverviewTab } from './quality-panels';
import { quality } from './quality.fixture';

const t = messages.dashboard.quality;

const isLotsRequest = (request: Request): boolean =>
  request.method === 'GET' && new URL(request.url).pathname === '/app/dashboard-quality-lots';

const lots = (overrides: Partial<DashboardQualityLots> = {}): DashboardQualityLots => ({
  status: 'RECEIPT_HOLD',
  asOf: '2026-10-19T01:00:00Z',
  totalCount: 2,
  items: [
    {
      key: 'HOLD-1',
      lotNo: 'LOT-A',
      itemCode: 'ITEM-1',
      itemName: '시험 품목 1',
      qty: 100,
      unitCode: 'EA',
      occurredAt: '2026-10-18T01:00:00Z',
      refNo: 'IR-1',
      inspectionType: null,
      counterpartName: '공급사 A',
      equipmentCode: null,
      detail: '수입검사 대기',
    },
    {
      key: 'HOLD-2',
      lotNo: null,
      itemCode: 'ITEM-2',
      itemName: '시험 품목 2',
      qty: null,
      unitCode: null,
      occurredAt: '2026-10-19T00:00:00Z',
      refNo: null,
      inspectionType: null,
      counterpartName: null,
      equipmentCode: null,
      detail: null,
    },
  ],
  ...overrides,
});

const renderTab = (respond: () => Response, data = quality()) => {
  const fetch = vi.fn(createStubFetch([{ match: isLotsRequest, respond }]));
  renderWithProviders(
    <FilterQueryContext.Provider
      value={{ dateFrom: '2026-10-01', dateTo: '2026-10-19', plantId: 17 }}
    >
      <QualityOverviewTab quality={data} />
    </FilterQueryContext.Provider>,
    { fetch },
  );

  return fetch;
};

describe('현재 현황 LOT 목록 창', () => {
  it('줄을 누르면 그 상태 · 같은 기간 · 공장으로 부르고, 머리에 상태 이름과 건수, 줄마다 LOT · 품목 · 상세 · 수량 · 시각', async () => {
    const user = userEvent.setup();
    const fetch = renderTab(() => jsonResponse(lots()));

    await user.click(screen.getByRole('button', { name: new RegExp(t.receiptHold) }));
    const dialog = await screen.findByRole('dialog');
    expectFooterCloseOnly(dialog);
    await waitFor(() => expect(within(dialog).getAllByRole('listitem')).toHaveLength(2));

    const url = new URL((fetch.mock.calls[0]![0] as Request).url);
    expect(url.searchParams.get('status')).toBe('RECEIPT_HOLD');
    expect(url.searchParams.get('plantId')).toBe('17');
    expect(url.searchParams.get('dateFrom')).toBe('2026-10-01');

    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent(t.receiptHold);
    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveTextContent(
      t.lots.countLots('2'),
    );
    const [first, second] = within(dialog).getAllByRole('listitem');
    expect(first).toHaveTextContent('LOT-A');
    expect(first).toHaveTextContent('ITEM-1 시험 품목 1');
    expect(first).toHaveTextContent('공급사 A · IR-1 · 수입검사 대기');
    expect(first).toHaveTextContent('100 EA');
    expect(second).toHaveTextContent(t.lots.noLot);
    expect(second).toHaveTextContent(t.rateNone);
  });
});
