import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { PopIdentityProvider, UNKNOWN_POP_IDENTITY } from '../../patterns/pop-identity';
import { jsonResponse, renderWithProviders } from '../../test/api-harness';
import { blockedCompletion, completion, completionResult, requestRow } from './fixtures';
import type { Completion } from './model';
import { PopShipmentCompleteScreen } from './screen';

const t = messages.popShipmentComplete;
const stock = messages.popStockInquiry;
const NO = 'SR-261118-001';
const CODE = `SHPREQ:${NO}`;

const setup = ({
  lookups = [completion()],
  complete = [],
  workerNo = '100027',
  total = 1,
}: {
  lookups?: Completion[];
  complete?: Response[];
  workerNo?: string | null;
  total?: number;
} = {}) => {
  const listCalls: (string | null)[][] = [];
  const lookupCodes: (string | null)[] = [];
  const posts: Request[] = [];
  let latest = lookups[0];

  renderWithProviders(
    <PopIdentityProvider value={{ ...UNKNOWN_POP_IDENTITY, workerNo, warehouseId: 32 }}>
      <PopShipmentCompleteScreen />
    </PopIdentityProvider>,
    {
      route: '/pop/shipment-complete',
      fetch: async (request) => {
        const url = new URL(request.url);
        const path = decodeURIComponent(url.pathname);

        if (path === '/logistics/shipment-requests:lookup') {
          lookupCodes.push(url.searchParams.get('code'));
          latest = lookups.shift() ?? latest;
          return jsonResponse(latest);
        }
        if (path.endsWith(':complete')) {
          posts.push(request.clone());
          return complete.shift() ?? jsonResponse(completionResult());
        }
        if (path === '/logistics/shipment-requests') {
          listCalls.push([url.searchParams.get('page'), url.searchParams.get('size')]);
          return jsonResponse({ items: [requestRow()], page: { page: 1, size: 20, total } });
        }
        return jsonResponse({ items: [], page: { page: 1, size: 200, total: 0 } });
      },
    },
  );

  return { listCalls, lookupCodes, posts, user: userEvent.setup() };
};

const completeButton = () => screen.getByRole('button', { name: new RegExp(t.bar.complete, 'u') });

const pickRow = async (user: ReturnType<typeof userEvent.setup>) => {
  const list = screen.getByRole('table', { name: t.search.caption });
  await user.click(await within(list).findByText(NO));
};

describe('PcShipmentComplete', () => {
  it('목록에서 고른 요청서를 F9로 완료하고, 받은 버전과 사번을 보낸다', async () => {
    const { user, posts, lookupCodes } = setup();

    await pickRow(user);
    await waitFor(() => expect(completeButton()).toBeEnabled());
    expect(lookupCodes).toEqual([CODE]);
    await user.keyboard('{F9}');

    expect(await screen.findByText(t.result.title)).toBeInTheDocument();
    expect(posts).toHaveLength(1);
    expect(posts[0]?.headers.get('If-Match')).toBe('"3"');
    expect(posts[0]?.headers.get('X-Worker-No')).toBe('100027');
    expect(completeButton()).toBeDisabled();
    await user.keyboard('{F9}');
    expect(posts).toHaveLength(1);
  });

  it('출하할 수 없는 요청서는 F9를 눌러도 보내지 않는다', async () => {
    const blocked = setup({ lookups: [blockedCompletion()] });

    await pickRow(blocked.user);
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
    await blocked.user.keyboard('{F9}');
    expect(blocked.posts).toHaveLength(0);
  });

  it('검색 칸에 요청서 QR을 스캔하면 그 요청서를 연다', async () => {
    const { user, lookupCodes } = setup();
    const field = screen.getByRole('textbox', { name: stock.search.label });

    await user.type(field, `${CODE}{Enter}`);

    await waitFor(() => expect(completeButton()).toBeEnabled());
    expect(lookupCodes).toEqual([CODE]);
    expect(field).toHaveValue('');
  });

  it('응답을 못 받으면 같은 멱등 키로 다시 보낸다', async () => {
    const { user, posts } = setup({
      complete: [jsonResponse({ message: 'down' }, { status: 503 })],
    });

    await pickRow(user);
    await waitFor(() => expect(completeButton()).toBeEnabled());
    await user.click(completeButton());
    await screen.findByText(t.failure.withMessage(t.failure.other, 'down'));
    await user.click(completeButton());

    await screen.findByText(t.result.title);
    expect(posts).toHaveLength(2);
    expect(posts[1]?.headers.get('Idempotency-Key')).toBe(posts[0]?.headers.get('Idempotency-Key'));
  });

  it('쪽을 넘기면 고른 요청서를 풀어 F9로 완료되지 않게 한다', async () => {
    const { user, posts, listCalls } = setup({ total: 101 });

    await pickRow(user);
    await waitFor(() => expect(completeButton()).toBeEnabled());
    await user.click(screen.getByRole('button', { name: messages.screenPatterns.pageNav.next }));
    await waitFor(() => {
      expect(listCalls).toEqual([
        ['1', '100'],
        ['2', '100'],
      ]);
    });
    expect(completeButton()).toBeDisabled();
    await user.keyboard('{F9}');
    expect(posts).toHaveLength(0);
  });
});
