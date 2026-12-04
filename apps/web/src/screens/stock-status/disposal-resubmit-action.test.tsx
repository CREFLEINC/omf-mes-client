import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { IssuePanel } from '../product-disposal-request/issue-panel';
import { DisposalResubmitAction } from './disposal-resubmit-action';

const t = messages.productDisposalRequest;
const ts = messages.stockStatus;
const page = { page: 1, size: 100, total: 0 };

/** 결재를 올리지 못한 전표(결재 번호 없음)면 「상신 안 됨」, 있으면 결재 상태를 따른다. */
const issue = (id: number, approvalRequestId: number | null = null) => ({
  goodsIssueId: id,
  goodsIssueNo: `GI-0000-00${String(id)}`,
  issueTypeCode: 'OTHER',
  sourceDocumentTypeCode: 'DISPOSITION_DECISION' as const,
  sourceDocumentId: 7000 + id,
  sourceWarehouseId: 11,
  issuedAt: '2026-09-09T10:00:00+09:00',
  statusCode: 'REGISTERED',
  reasonCode: null,
  approvalRequestId,
});

const stubOf = (rows: ReturnType<typeof issue>[], sent: Request[]) =>
  createStubFetch([
    {
      match: (r) => r.method === 'POST' && r.url.includes(':request-approval'),
      respond: (r) => {
        sent.push(r.clone());
        return jsonResponse(issue(51, 5051));
      },
    },
    {
      match: (r) => /\/logistics\/goods-issues\/\d+$/.test(new URL(r.url).pathname),
      respond: (r) => {
        const id = Number(new URL(r.url).pathname.split('/').pop());
        return jsonResponse({ goodsIssue: issue(id), lines: [] }, { headers: { ETag: 'W/"7"' } });
      },
    },
    {
      match: (r) => new URL(r.url).pathname === '/logistics/goods-issues',
      respond: () => jsonResponse({ items: rows, page: { ...page, total: rows.length } }),
    },
    { match: (r) => r.method === 'GET', respond: () => jsonResponse({ items: [], page }) },
  ]);

const renderAction = (rows: ReturnType<typeof issue>[], sent: Request[] = []) => {
  renderWithProviders(
    <DisposalResubmitAction
      target={{ kind: 'lot', lotId: 9001 }}
      scope="product"
      onChanged={() => {}}
    />,
    { fetch: stubOf(rows, sent) },
  );
};

describe('DisposalResubmitAction — 정보 탭 [재상신](omf-all-around#405)', () => {
  it('결재를 올리지 못한 전표가 없으면 단추를 세우지 않는다', async () => {
    renderAction([issue(51, 5051)]);

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: t.resubmit.open })).toBeNull();
    });
  });

  it('하나면 종전 사유 창을 거쳐 그 전표로 결재를 다시 올린다', async () => {
    const user = userEvent.setup();
    const sent: Request[] = [];
    renderAction([issue(51)], sent);

    await user.click(await screen.findByRole('button', { name: t.resubmit.open }));
    const dialog = await screen.findByRole('dialog', { name: t.resubmit.title });
    await user.type(
      within(dialog).getByRole('textbox', { name: new RegExp(t.resubmit.reasonLabel) }),
      '다시 올림',
    );
    const submit = within(dialog).getByRole('button', { name: t.resubmit.submit });
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(new URL(sent[0]!.url).pathname).toBe('/logistics/goods-issues/51:request-approval');
    expect(sent[0]?.headers.get('If-Match')).toBe('W/"7"');
  });

  it('전표 상세(잠금 토큰)를 못 읽으면 종전 안내를 보이고 [상신]을 잠근다', async () => {
    const user = userEvent.setup();
    const failingDetail = createStubFetch([
      {
        match: (r) => /\/logistics\/goods-issues\/\d+$/.test(new URL(r.url).pathname),
        respond: () => jsonResponse({ message: '' }, { status: 500 }),
      },
      {
        match: (r) => new URL(r.url).pathname === '/logistics/goods-issues',
        respond: () => jsonResponse({ items: [issue(51)], page: { ...page, total: 1 } }),
      },
      { match: (r) => r.method === 'GET', respond: () => jsonResponse({ items: [], page }) },
    ]);
    renderWithProviders(
      <DisposalResubmitAction
        target={{ kind: 'lot', lotId: 9001 }}
        scope="product"
        onChanged={() => {}}
      />,
      { fetch: failingDetail },
    );

    await user.click(await screen.findByRole('button', { name: t.resubmit.open }));
    const dialog = await screen.findByRole('dialog', { name: t.resubmit.title });
    expect(await within(dialog).findByText(t.issue.tokenFailed)).toBeInTheDocument();
    await user.type(
      within(dialog).getByRole('textbox', { name: new RegExp(t.resubmit.reasonLabel) }),
      '다시 올림',
    );
    expect(within(dialog).getByRole('button', { name: t.resubmit.submit })).toBeDisabled();
  });

  it('여럿이면 고르는 창에서 고른 전표의 사유 창을 연다', async () => {
    const user = userEvent.setup();
    renderAction([issue(51), issue(52)]);

    await user.click(await screen.findByRole('button', { name: t.resubmit.open }));
    const picker = await screen.findByRole('dialog', { name: ts.pick.resubmitTitle });
    await user.click(within(picker).getByRole('radio', { name: 'GI-0000-0052' }));
    await user.click(within(picker).getByRole('button', { name: ts.pick.next }));

    const dialog = await screen.findByRole('dialog', { name: t.resubmit.title });
    expect(within(dialog).getByText('GI-0000-0052')).toBeInTheDocument();
  });
});

describe('IssuePanel — 「폐기 이력」은 조회만(omf-all-around#405)', () => {
  it('canResubmit 을 끄면 상신 안 된 전표에도 [재상신]을 세우지 않는다', async () => {
    renderWithProviders(
      <IssuePanel issue={issue(51)} onChanged={() => {}} canPost={false} canResubmit={false} />,
      {
        fetch: stubOf([], []),
      },
    );

    expect(await screen.findByText(t.state.notSubmitted)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.resubmit.open })).toBeNull();
  });
});
