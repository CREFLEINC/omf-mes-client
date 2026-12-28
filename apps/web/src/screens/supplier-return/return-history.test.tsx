// @vitest-environment jsdom

import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { plantToday } from '../../patterns/plant-time';
import { SessionProvider } from '../../patterns/session';
import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { goodsIssue, goodsIssueLineFixtures } from './fixtures';
import { SupplierReturnScreen } from './screen';

const t = messages.supplierReturn.history;

const ISSUES_PATH = '/logistics/goods-issues';
const DETAIL_PATH = `${ISSUES_PATH}/9951`;
const CONFIRM_PATH = `${DETAIL_PATH}:post`;
const CANCEL_PATH = `${DETAIL_PATH}:cancel-registered`;

interface Sent {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Headers;
  body: unknown;
}

const emptyList = () => jsonResponse({ items: [], page: { page: 1, size: 50, total: 0 } });

const setup = (
  options: {
    statusCode?: string;
    search?: string;
    write?: (server: { statusCode: string }) => Response;
  } = {},
) => {
  const server = { statusCode: options.statusCode ?? 'REGISTERED' };
  const sent: Sent[] = [];
  const issue = () =>
    goodsIssue({
      issueTypeCode: 'SUPPLIER_RETURN',
      statusCode: server.statusCode,
      destinationPartnerName: '합성부품',
      versionNo: 3,
    });
  const routes: StubRoute[] = [
    {
      match: (request) => request.method === 'POST',
      respond: () => {
        if (options.write !== undefined) return options.write(server);
        server.statusCode = 'CANCELLED';
        return jsonResponse(issue());
      },
    },
    {
      match: (request) => new URL(request.url).pathname === ISSUES_PATH,
      respond: () => jsonResponse({ items: [issue()], page: { page: 1, size: 100, total: 1 } }),
    },
    {
      match: (request) => new URL(request.url).pathname === DETAIL_PATH,
      respond: () =>
        jsonResponse(
          { goodsIssue: issue(), lines: goodsIssueLineFixtures },
          { headers: { ETag: '7' } },
        ),
    },
    {
      match: (request) => new URL(request.url).pathname.startsWith('/mdm/items/'),
      respond: () => jsonResponse({ message: '' }, { status: 404 }),
    },
    { match: () => true, respond: emptyList },
  ];
  const stub = createStubFetch(routes);
  const fetch: StubFetch = async (request) => {
    const url = new URL(request.url);

    sent.push({
      method: request.method,
      path: url.pathname,
      query: url.searchParams,
      headers: new Headers(request.headers),
      body: request.method === 'GET' ? null : await request.clone().json(),
    });

    return stub(request);
  };

  renderWithProviders(
    <SessionProvider>
      <SupplierReturnScreen />
    </SessionProvider>,
    {
      fetch,
      route: `/logistics/supplier-return?tab=history${options.search ?? '&gi=9951'}`,
      session: null,
    },
  );

  return {
    sent,
    user: userEvent.setup(),
    writes: () => sent.filter((request) => request.method === 'POST'),
    reads: (path: string) =>
      sent.filter((request) => request.method === 'GET' && request.path === path),
  };
};

const actionButton = (name: string) => screen.findByRole('button', { name });
const dialogButton = (name: string) =>
  within(screen.getByRole('dialog')).getByRole('button', { name });
const reasonBox = () => within(screen.getByRole('dialog')).getByRole('textbox');

const lostResponse = (): Response => {
  throw new TypeError('Failed to fetch');
};

describe('반품 내역 조회', () => {
  it('공급사 반품만 조건과 함께 조회하고 입고 전표는 부르지 않는다', async () => {
    const { reads } = setup({ search: '&ist=REGISTERED&isup=9901&ifrom=2026-08-01' });

    await screen.findByText('GI-2026-950001');

    expect(Object.fromEntries(reads(ISSUES_PATH)[0]?.query ?? [])).toEqual({
      issueTypeCode: 'SUPPLIER_RETURN',
      statusCode: 'REGISTERED',
      supplierId: '9901',
      issuedAtFrom: '2026-08-01',
      size: '100',
    });
    expect(reads('/logistics/goods-receipts')).toHaveLength(0);
  });

  it('확정했거나 취소한 반품에는 확정과 취소 버튼이 없다', async () => {
    for (const statusCode of ['POSTED', 'CANCELLED', 'CANCEL_REQUESTED']) {
      const { reads } = setup({ statusCode });

      await waitFor(() => {
        expect(reads(DETAIL_PATH).length).toBeGreaterThan(0);
      });
      await screen.findAllByText('SYN-LOT-9601');

      expect(screen.queryByRole('button', { name: t.actions.confirm })).toBeNull();
      expect(screen.queryByRole('button', { name: t.actions.cancel })).toBeNull();
    }
  });
});

describe('출고 확정', () => {
  it('확인 창을 거쳐 오늘 날짜와 버전으로 한 번 보낸다', async () => {
    const { writes, user } = setup();

    await user.click(await actionButton(t.actions.confirm));
    expect(writes()).toHaveLength(0);

    await user.click(dialogButton(t.actions.confirm));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    const [request] = writes();

    expect(writes()).toHaveLength(1);
    expect(request?.path).toBe(CONFIRM_PATH);
    expect(request?.headers.get('If-Match')).toBe('7');
    expect(request?.body).toEqual({
      businessDate: plantToday(),
      occurredAt: expect.any(String) as string,
    });
  });

  it('답을 받지 못하고 다시 누르면 같은 요청을 보낸다', async () => {
    const { writes, user } = setup({ write: lostResponse });

    await user.click(await actionButton(t.actions.confirm));
    await user.click(dialogButton(t.actions.confirm));
    await screen.findByText(t.confirmDialog.unknown);
    await user.click(dialogButton(t.actions.confirm));
    await waitFor(() => {
      expect(writes()).toHaveLength(2);
    });

    const [first, second] = writes();

    expect(second?.headers.get('Idempotency-Key')).toBe(first?.headers.get('Idempotency-Key'));
    expect(second?.body).toEqual(first?.body);
  });

  it('그사이 PDA에서 확정했으면 서버 이유를 보이고 다시 보낼 수 없게 한다', async () => {
    const { writes, reads, user } = setup({
      write: (server) => {
        server.statusCode = 'POSTED';

        return jsonResponse(
          {
            errors: [{ scope: 'screen', code: 'STATE_LOCKED', message: '이미 확정한 출고입니다.' }],
          },
          { status: 400 },
        );
      },
    });

    await user.click(await actionButton(t.actions.confirm));
    const before = reads(DETAIL_PATH).length;

    await user.click(dialogButton(t.actions.confirm));

    expect(await screen.findByText('이미 확정한 출고입니다.')).toBeInTheDocument();
    await waitFor(() => {
      expect(reads(DETAIL_PATH).length).toBeGreaterThan(before);
    });
    await waitFor(() => {
      expect(dialogButton(t.actions.confirm)).toBeDisabled();
    });
    expect(writes()).toHaveLength(1);
  });
});

describe('반품 취소', () => {
  it('사유가 비면 보내지 않고, 적으면 버전과 사유를 보낸다', async () => {
    const { writes, user } = setup();

    await user.click(await actionButton(t.actions.cancel));
    await user.type(reasonBox(), '   ');
    await user.click(dialogButton(t.actions.cancel));
    expect(writes()).toHaveLength(0);

    await user.type(reasonBox(), '다른 LOT을 등록함 ');
    await user.click(dialogButton(t.actions.cancel));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    expect(writes().map(({ path, body }) => [path, body])).toEqual([
      [CANCEL_PATH, { versionNo: 3, cancelReason: '다른 LOT을 등록함' }],
    ]);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: t.actions.cancel })).toBeNull();
    });
  });

  it('답을 받지 못하고 다시 누르면 같은 요청을 보낸다', async () => {
    const { writes, user } = setup({ write: lostResponse });

    await user.click(await actionButton(t.actions.cancel));
    await user.type(reasonBox(), '잘못 등록');
    await user.click(dialogButton(t.actions.cancel));
    await screen.findByText(t.cancelDialog.unknown);
    await user.click(dialogButton(t.actions.cancel));
    await waitFor(() => {
      expect(writes()).toHaveLength(2);
    });

    const [first, second] = writes();

    expect(second?.headers.get('Idempotency-Key')).toBe(first?.headers.get('Idempotency-Key'));
  });
});
