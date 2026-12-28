import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { DisposalTab } from './disposal-tab';

const line = (goodsIssueLineId: number, lotId: number, lotNo: string) => ({
  goodsIssueLineId,
  goodsIssueId: 401,
  lotId,
  lotNo,
  itemId: 501,
  issueQty: 10,
  uomId: 1,
  sourceLocationId: 7,
});

const fetchStub: StubFetch = async (request) => {
  const { pathname } = new URL(request.url);
  const page = { page: 1, size: 100, total: 1 };
  if (pathname === '/quality/disposition-decisions') {
    return jsonResponse({ items: [{ dispositionDecisionId: 101, nonconformanceId: 301 }], page });
  }
  if (pathname === '/quality/nonconformances/301') {
    return jsonResponse({ nonconformanceId: 301, lots: [{ lotId: 9001 }, { lotId: 9002 }] });
  }
  if (pathname.includes('goods-issues')) {
    return jsonResponse({
      items: [
        {
          goodsIssueId: 401,
          goodsIssueNo: 'GI-SYN-1',
          sourceDocumentTypeCode: 'DISPOSITION_DECISION',
          sourceDocumentId: 101,
          issuedAt: '2026-12-28T10:00:00+07:00',
          statusCode: 'POSTED',
          lines: [line(1, 9001, 'LOT-SYN-1'), line(2, 9002, 'LOT-SYN-2')],
        },
      ],
      page,
    });
  }
  return jsonResponse({ items: [], page: { ...page, total: 0 } });
};

describe('[폐기 이력] 탭 — LOT 이 여럿인 판정(omf-all-around#530)', () => {
  it('품목별 보기에서도 전표를 보이고 LOT 수량을 더해 보인다', async () => {
    renderWithProviders(
      <DisposalTab
        target={{ kind: 'row', warehouseId: 35, itemId: 501, isLocationView: false }}
        scope="material"
        locationNameOf={String}
        onChanged={() => undefined}
      />,
      { fetch: fetchStub },
    );

    const table = await screen.findByRole('table', {
      name: messages.stockStatus.detailTabs.disposal,
    });
    expect(await within(table).findByText('GI-SYN-1')).toBeInTheDocument();
    expect(within(table).getByText('LOT-SYN-1, LOT-SYN-2')).toBeInTheDocument();
    expect(within(table).getByText(/^20 /)).toBeInTheDocument();
  });
});
