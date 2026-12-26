import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { jsonResponse, renderWithProviders, type StubFetch } from '../../test/api-harness';
import { RejectedDisposalPanel } from './rejected-disposal-panel';

const t = messages.stockStatus.rejected.disposal;

const issue = (goodsIssueId: number, decisionId: number, approvalRequestId: number) => ({
  goodsIssueId,
  goodsIssueNo: `GI-SYN-${String(goodsIssueId)}`,
  issueTypeCode: 'OTHER',
  sourceDocumentTypeCode: 'DISPOSITION_DECISION',
  sourceDocumentId: decisionId,
  sourceWarehouseId: 11,
  issuedAt: '2026-12-03T10:00:00+09:00',
  statusCode: 'REGISTERED',
  approvalRequestId,
});

const ISSUES = [issue(1, 101, 501), issue(2, 102, 502), issue(3, 103, 503), issue(4, 101, 504)];
const APPROVAL: Record<string, string> = {
  '501': 'REJECTED',
  '502': 'REJECTED',
  '503': 'PENDING',
  '504': 'REJECTED',
};
const LINES = [{ lotId: 9001, lotNo: 'LOT-SYN-1', issueQty: 5, uomId: 1, sourceLocationId: 7 }];
const REQUESTED: Record<string, boolean> = { '101': false, '102': true, '103': false };

const sent: URL[] = [];
const fetchStub: StubFetch = async (request) => {
  const url = new URL(request.url);
  sent.push(url);
  const approval = /\/app\/approval-requests\/(\d+)$/.exec(url.pathname);
  if (approval?.[1] !== undefined) {
    return jsonResponse({
      request: {
        approvalRequestId: Number(approval[1]),
        approvalRequestNo: `AP-${approval[1]}`,
        statusCode: APPROVAL[approval[1]],
      },
      steps: [],
    });
  }
  const decision = /\/quality\/disposition-decisions\/(\d+)$/.exec(url.pathname);
  if (decision?.[1] !== undefined) {
    return jsonResponse({
      dispositionDecisionId: Number(decision[1]),
      disposalRequested: REQUESTED[decision[1]],
    });
  }
  const detail = /\/logistics\/goods-issues\/(\d+)$/.exec(url.pathname);
  if (detail?.[1] !== undefined) {
    return jsonResponse({
      goodsIssue: ISSUES.find((one) => String(one.goodsIssueId) === detail[1]),
      lines: LINES,
    });
  }
  if (url.pathname === '/logistics/goods-issues') {
    return jsonResponse({
      items: ISSUES.map((one) => ({
        ...one,
        approvalStatusCode: APPROVAL[String(one.approvalRequestId)],
        lines: LINES,
      })),
      page: { page: 1, size: 200, total: ISSUES.length },
    });
  }
  return jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } });
};

describe('[반려 건 재상신] 「폐기」 탭(omf-all-around#400)', () => {
  it('메뉴 범위의 출고 전 전표 중 반려되고 아직 다시 요청하지 않은 것만 보인다', async () => {
    renderWithProviders(<RejectedDisposalPanel scope="product" onChanged={() => undefined} />, {
      fetch: fetchStub,
    });

    const table = await screen.findByRole('table', { name: t.listLabel });
    expect(await within(table).findByText('GI-SYN-4')).toBeInTheDocument();
    expect(within(table).queryByText('GI-SYN-1')).toBeNull();
    expect(within(table).queryByText('GI-SYN-2')).toBeNull();
    expect(within(table).queryByText('GI-SYN-3')).toBeNull();
    expect(await within(table).findByText('LOT-SYN-1')).toBeInTheDocument();

    const list = sent.find((url) => url.pathname === '/logistics/goods-issues');
    expect(list?.searchParams.get('statusCode')).toBe('REGISTERED');
    expect(list?.searchParams.get('sourceDocumentTypeCode')).toBe('DISPOSITION_DECISION');
    expect(list?.searchParams.getAll('itemTypeCode').join(',')).toBe('FINISHED,MERCHANDISE');
  });

  it('[폐기 요청]은 그 전표의 판정으로 폐기 요청 창을 연다', async () => {
    const user = userEvent.setup();
    renderWithProviders(<RejectedDisposalPanel scope="product" onChanged={() => undefined} />, {
      fetch: fetchStub,
    });

    const table = await screen.findByRole('table', { name: t.listLabel });
    await within(table).findByText('LOT-SYN-1');
    await user.click(within(table).getByRole('button', { name: t.request }));

    expect(
      await screen.findByRole('dialog', { name: messages.productDisposalRequest.panes.request }),
    ).toBeInTheDocument();
  });
});
