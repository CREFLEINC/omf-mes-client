import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { DisposalPostAction } from './disposal-post-action';
import type { DisposalTabTarget } from './disposal-tab';

afterEach(() => {
  vi.useRealTimers();
});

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

const lineOf = (id: number) => ({
  goodsIssueLineId: id,
  goodsIssueId: id,
  lineNo: 1,
  itemId: 501,
  lotId: 9001,
  lotNo: 'FG-0288',
  issueQty: 40,
  uomId: 3,
  sourceLocationId: 77,
});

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
            lines: [lineOf(id)],
          },
          { headers: { ETag: 'W/"9"' } },
        );
      },
    },
    {
      match: (r) => new URL(r.url).pathname === '/logistics/goods-issues',
      respond: () =>
        jsonResponse({
          items: ids.map((id) => ({
            ...issue(id),
            approvalStatusCode: approval,
            lines: [lineOf(id)],
          })),
          page: { ...page, total: ids.length },
        }),
    },
  ]);

  renderWithProviders(<DisposalPostAction target={target} scope="product" onChanged={() => {}} />, {
    fetch: stub,
  });
};

describe('DisposalPostAction — 정보 탭 [기타출고 처리](사용자 지시 2026-12-03)', () => {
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

  it('결과를 모르면 창을 닫고 다시 전기해도 처음 보낸 키와 본문으로 보낸다', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T01:00:00Z') });
    const user = userEvent.setup();
    const posts: Request[] = [];
    renderAction([51], 'APPROVED', [], undefined, [
      {
        match: (r) => r.method === 'POST' && r.url.includes(':post'),
        respond: (r) => {
          posts.push(r.clone());
          return jsonResponse({ message: 'x' }, { status: 503 });
        },
      },
    ]);

    for (let count = 1; count <= 2; count += 1) {
      vi.setSystemTime(new Date(`2026-12-31T0${String(count)}:00:00Z`));
      await user.click(await screen.findByRole('button', { name: t.issue.submit }));
      const dialog = await screen.findByRole('dialog', { name: t.postConfirm.title });
      await within(dialog).findByText(/FG-0288 · 40/);
      await user.click(within(dialog).getByRole('button', { name: t.postConfirm.submit }));
      await waitFor(() => expect(posts).toHaveLength(count));
      if (count === 1) {
        await user.click(await screen.findByRole('button', { name: messages.common.close }));
      }
    }

    const [first, second] = await Promise.all(
      posts.map(async (post) => [post.headers.get('Idempotency-Key'), await post.json()]),
    );
    expect(second).toEqual(first);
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
});
