import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { DisposalPostAction } from './disposal-post-action';
import type { DisposalTabTarget } from './disposal-tab';

const t = messages.productDisposalRequest;
const ts = messages.stockStatus;
const page = { page: 1, size: 100, total: 0 };

const issue = (id: number) => ({
  goodsIssueId: id,
  goodsIssueNo: `GI-0000-00${String(id)}`,
  issueTypeCode: 'OTHER',
  sourceDocumentTypeCode: 'DISPOSITION_DECISION',
  sourceDocumentId: 7000 + id,
  sourceWarehouseId: 11,
  issuedAt: '2026-09-09T10:00:00+09:00',
  statusCode: 'REGISTERED',
  approvalRequestId: 5000 + id,
});

/** 고른 LOT 의 폐기 전표들 — 결재 상태 하나로 모두 답하고, 나간 전기 요청을 남긴다. */
const renderAction = (
  ids: number[],
  approval: string,
  posts: Request[],
  target: DisposalTabTarget = { kind: 'lot', lotId: 9001 },
  extra: Parameters<typeof createStubFetch>[0] = [],
) => {
  const stub = createStubFetch([
    ...extra,
    {
      match: (r) => r.url.includes('/app/approval-requests/'),
      respond: (r) => {
        const id = Number(new URL(r.url).pathname.split('/').pop());
        return jsonResponse({
          request: {
            approvalRequestId: id,
            approvalRequestNo: `AR-${String(id)}`,
            approvalTypeCode: 'GOODS_ISSUE_DISPOSAL',
            requestedBy: 1,
            requestedByName: '요청자',
            requestedAt: '2026-09-09T10:00:00+09:00',
            statusCode: approval,
            reason: '폐기',
            target: { targetTypeCode: 'GOODS_ISSUE', targetId: id - 5000 },
            currentStepNo: null,
            totalStepNo: 1,
            isMyTurn: false,
          },
          steps: [],
        });
      },
    },
    {
      match: (r) => r.method === 'POST' && r.url.includes(':post'),
      respond: (r) => {
        posts.push(r.clone());
        return jsonResponse(issue(51));
      },
    },
    {
      match: (r) => /\/logistics\/goods-issues\/\d+$/.test(new URL(r.url).pathname),
      respond: (r) => {
        const id = Number(new URL(r.url).pathname.split('/').pop());
        return jsonResponse(
          {
            goodsIssue: issue(id),
            lines: [
              {
                goodsIssueLineId: id,
                goodsIssueId: id,
                lineNo: 1,
                itemId: 501,
                lotId: 9001,
                lotNo: 'FG-0288',
                issueQty: 40,
                uomId: 3,
                sourceLocationId: 77,
              },
            ],
          },
          { headers: { ETag: 'W/"9"' } },
        );
      },
    },
    {
      match: (r) => new URL(r.url).pathname === '/logistics/goods-issues',
      respond: () => jsonResponse({ items: ids.map(issue), page: { ...page, total: ids.length } }),
    },
  ]);

  renderWithProviders(<DisposalPostAction target={target} scope="product" onChanged={() => {}} />, {
    fetch: stub,
  });
};

describe('DisposalPostAction — 정보 탭 [기타출고 처리](사용자 지시 2026-12-03)', () => {
  it('승인 끝난 전표가 없으면 단추를 세우지 않는다', async () => {
    renderAction([51], 'REJECTED', []);

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: t.issue.submit })).toBeNull();
    });
  });

  it('하나면 종전 확인 창을 거쳐 그 전표를 전기한다', async () => {
    const user = userEvent.setup();
    const posts: Request[] = [];
    renderAction([51], 'APPROVED', posts);

    await user.click(await screen.findByRole('button', { name: t.issue.submit }));
    const dialog = await screen.findByRole('dialog', { name: t.postConfirm.title });
    await within(dialog).findByText(/FG-0288 · 40/);
    await user.click(within(dialog).getByRole('button', { name: t.postConfirm.submit }));

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(new URL(posts[0]!.url).pathname).toBe('/logistics/goods-issues/51:post');
    expect(posts[0]?.headers.get('If-Match')).toBe('W/"9"');
  });

  it('여럿이면 고르는 창에서 체크한 전표만 한꺼번에 전기한다', async () => {
    const user = userEvent.setup();
    const posts: Request[] = [];
    renderAction([51, 52, 53], 'APPROVED', posts);

    await user.click(await screen.findByRole('button', { name: t.issue.submit }));
    const picker = await screen.findByRole('dialog', { name: ts.pick.postTitle });
    await user.click(within(picker).getByRole('checkbox', { name: 'GI-0000-0051' }));
    await user.click(within(picker).getByRole('checkbox', { name: 'GI-0000-0053' }));
    await user.click(within(picker).getByRole('button', { name: t.batchPost.submit(2) }));
    const confirm = await screen.findByRole('dialog', { name: t.batchPost.confirmTitle });
    await within(confirm).findAllByText(/FG-0288 · 40/);
    await user.click(within(confirm).getByRole('button', { name: t.postConfirm.submit }));

    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts.map((r) => new URL(r.url).pathname).sort()).toEqual([
      '/logistics/goods-issues/51:post',
      '/logistics/goods-issues/53:post',
    ]);
  });

  it('고른 줄은 그 창고의 출고 전 전표를 한 번 받아 그 품목 폐기 판정의 전표만 남긴다(성능 점검 상-3)', async () => {
    const issueQueries: URLSearchParams[] = [];
    renderAction(
      [51, 52],
      'APPROVED',
      [],
      { kind: 'row', warehouseId: 11, itemId: 501, isLocationView: false },
      [
        {
          match: (r) => new URL(r.url).pathname === '/quality/disposition-decisions',
          respond: () =>
            jsonResponse({
              items: [{ dispositionDecisionId: 7051, lotId: 9001 }],
              page: { ...page, total: 1 },
            }),
        },
        {
          match: (r) => {
            const url = new URL(r.url);
            if (url.pathname !== '/logistics/goods-issues') return false;
            issueQueries.push(url.searchParams);
            return false;
          },
          respond: () => jsonResponse({}),
        },
      ],
    );

    /* 전표 52 는 다른 품목의 판정(7052)에서 나왔다 — 하나만 남아 고르는 창 없이 확인 창으로 간다. */
    await userEvent.click(await screen.findByRole('button', { name: t.issue.submit }));
    expect(await screen.findByRole('dialog', { name: t.postConfirm.title })).toBeInTheDocument();
    expect(issueQueries).toHaveLength(1);
    expect(issueQueries[0]?.get('statusCode')).toBe('REGISTERED');
    expect(issueQueries[0]?.get('sourceWarehouseId')).toBe('11');
    expect(issueQueries[0]?.has('lotId')).toBe(false);
  });
});
