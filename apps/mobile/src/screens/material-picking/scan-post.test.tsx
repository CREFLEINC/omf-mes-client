import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { runBackStep } from '../../patterns/back-step';
import { useWorkerSession } from '../../patterns/worker-session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import type { GoodsIssueLine } from './issue-cancel';
import { linesByItem, lotIdsOf, scanPostFailureOf } from './scan-post';
import { MaterialPickingScreen } from './screen';

const t = messages.materialPicking.scanPost;
const guard = messages.taskFlow.discard;

const store = vi.hoisted(() => new Map<string, string>());

vi.mock('../../patterns/local-store', () => ({
  readLocal: (key: string) => Promise.resolve(store.get(key) ?? null),
  writeLocal: (key: string, value: string) => {
    store.set(key, value);
    return Promise.resolve();
  },
  removeLocal: (key: string) => {
    store.delete(key);
    return Promise.resolve();
  },
}));

vi.mock('../../patterns/device-token', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/device-token')>()),
  currentDeviceToken: () => `x.${btoa(JSON.stringify({ sub: '9001' })).replaceAll('=', '')}.y`,
}));

const WAREHOUSE_ID = 11;
const RETURN_NO = 'GI-20261225-0101';
const DISPOSAL_NO = 'GI-20261225-0102';

type Answer = 'offline' | { status: number; body: unknown };

interface Options {
  warehouseId?: number | null;
  empty?: boolean;
  listFails?: boolean;
  noVersion?: boolean;
  answers?: Answer[];
  onRefused?: (server: Server) => void;
}

interface Server {
  versionNo: number;
  lines: ReturnType<typeof lineOf>[];
  listed: boolean;
}

const lineOf = (id: number, lotId: number, lotNo: string, itemId = 31) => ({
  goodsIssueLineId: id,
  goodsIssueId: 501,
  lineNo: id,
  itemId,
  lotId,
  lotNo,
  sourceLocationId: 21,
  issueQty: 1200,
  uomId: 9,
});

const refusal = (code: string, message: string, field?: string): Answer => ({
  status: 400,
  body: {
    errors: [
      field === undefined
        ? { scope: 'screen', code, message }
        : { scope: 'field', field, code, message },
    ],
  },
});

const conflict: Answer = {
  status: 409,
  body: { conflictCause: 'user', message: '다른 사람이 먼저 고쳤습니다.' },
};

const SignedIn = ({ children }: { children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();

  useEffect(() => {
    if (worker === null) signIn({ workerNo: '100027', workerName: '홍길동' });
  }, [signIn, worker]);

  return worker === null ? null : children;
};

const mount = (options: Options = {}) => {
  const posts: Request[] = [];
  const listQueries: URLSearchParams[] = [];
  const answers = [...(options.answers ?? [])];
  const server: Server = {
    versionNo: 3,
    lines: [lineOf(1, 4, 'LOT-4'), lineOf(2, 5, 'LOT-5'), lineOf(3, 6, 'LOT-6', 32)],
    listed: options.empty !== true,
  };
  const pageOf = (items: unknown[]) => ({
    items,
    page: { page: 1, size: 200, total: items.length },
  });
  const issueOf = (goodsIssueId: number, goodsIssueNo: string, more: object) => ({
    goodsIssueId,
    goodsIssueNo,
    issuedAt: '2026-12-25T02:00:00Z',
    statusCode: 'REGISTERED',
    destinationWarehouse: null,
    leadItem: { itemId: 31, itemCode: 'ABC-123', itemName: '커버' },
    itemCount: 2,
    lotCount: 3,
    ...(options.noVersion === true ? {} : { versionNo: server.versionNo }),
    ...more,
  });

  const respond = async (request: Request): Promise<Response> => {
    const { pathname, searchParams } = new URL(request.url);

    if (pathname === '/logistics/goods-issues/501:scan-post') {
      posts.push(request.clone());
      const answer = answers.shift();
      if (answer === 'offline') throw new TypeError('Failed to fetch');
      if (answer !== undefined) {
        options.onRefused?.(server);
        return jsonResponse(answer.body, { status: answer.status });
      }
      server.listed = false;
      return jsonResponse(issueOf(501, RETURN_NO, { statusCode: 'POSTED' }));
    }
    if (pathname === '/logistics/goods-issues' && searchParams.has('awaitingScanPostOnly')) {
      listQueries.push(searchParams);
      if (options.listFails === true) return jsonResponse({}, { status: 500 });
      return jsonResponse(
        pageOf(
          server.listed
            ? [
                issueOf(501, RETURN_NO, {
                  issueTypeCode: 'SUPPLIER_RETURN',
                  destinationPartnerName: '공급사 가',
                }),
                issueOf(502, DISPOSAL_NO, {
                  issueTypeCode: 'OTHER',
                  destinationPartnerName: null,
                }),
              ]
            : [],
        ),
      );
    }
    if (pathname === '/logistics/goods-issues/501/lines') return jsonResponse(pageOf(server.lines));
    if (pathname === '/mdm/items/31' || pathname === '/mdm/items/32') {
      const itemId = Number(pathname.slice(-2));
      return jsonResponse({
        item: { itemId, itemCode: itemId === 31 ? 'ABC-123' : 'DEF-456', itemName: '커버' },
      });
    }
    if (pathname === '/mdm/locations/21') {
      return jsonResponse({
        location: { locationId: 21, locationCode: 'R-01', locationName: '', aliasName: '반품 1' },
      });
    }
    if (pathname === '/mdm/terminals/9001') {
      return jsonResponse({
        terminalId: 9001,
        terminalCode: 'PDA-1',
        warehouseId: options.warehouseId === undefined ? WAREHOUSE_ID : options.warehouseId,
      });
    }
    return jsonResponse(pageOf([]));
  };

  renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <MaterialPickingScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch: createStubFetch([{ match: () => true, respond }]) },
  );

  return { posts, listQueries, server };
};

type User = ReturnType<typeof userEvent.setup>;

const entry = () => screen.findByRole('button', { name: new RegExp(`^${t.open}`) });

const openIssue = async (user: User, issueNo = RETURN_NO) => {
  await user.click(await entry());
  await user.click(await screen.findByRole('button', { name: t.choose(issueNo) }));
};

const scan = async (user: User, lotNo: string) => {
  await user.type(await screen.findByRole('textbox'), `${lotNo}{Enter}`);
};

const scanAll = async (user: User) => {
  for (const lotNo of ['LOT-4', 'LOT-5', 'LOT-6']) await scan(user, lotNo);
};

const submitButton = () => screen.getByRole('button', { name: t.submit });

const submit = async (user: User) => {
  await waitFor(() => expect(submitButton()).toBeEnabled());
  await user.click(submitButton());
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: t.submit }));
};

const seeUnknown = () => waitFor(() => expect(document.body).toHaveTextContent(t.unknown));

const goBack = () => {
  act(() => {
    runBackStep();
  });
};

beforeEach(() => {
  store.clear();
});

describe('반품과 폐기 출고 확정', () => {
  it('확정을 기다리는 출고만 묻고 건수와 거래처를 보인다', async () => {
    const user = userEvent.setup();
    const { listQueries } = mount();

    expect(await entry()).toHaveTextContent(t.count(2));
    expect(listQueries[0]?.get('awaitingScanPostOnly')).toBe('true');

    await user.click(await entry());
    const [returned, disposal] = (await screen.findAllByRole('row')).slice(1);
    expect(returned).toHaveTextContent(t.kinds.supplierReturn);
    expect(returned).toHaveTextContent('공급사 가');
    expect(disposal).toHaveTextContent(t.kinds.disposal);
    expect(disposal).toHaveTextContent(t.selfDisposal);
  });

  it('출고할 것이 없으면 입구를 보이지 않는다', async () => {
    const { listQueries } = mount({ empty: true });
    await waitFor(() => expect(listQueries).toHaveLength(1));
    await screen.findByText(messages.materialPicking.orders.none);

    expect(screen.queryByRole('button', { name: new RegExp(`^${t.open}`) })).toBeNull();
  });

  it('창고가 지정되지 않은 기기는 목록을 묻지 않는다', async () => {
    const { listQueries } = mount({ warehouseId: null });
    await screen.findByText(messages.materialPicking.orders.none);

    expect(screen.queryByRole('button', { name: new RegExp(`^${t.open}`) })).toBeNull();
    expect(listQueries).toHaveLength(0);
  });

  it('목록을 못 불러오면 입구를 숨기지 않고 안에서 알린다', async () => {
    const user = userEvent.setup();
    mount({ listFails: true });

    await user.click(await entry());
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(t.none)).toBeNull();
  });

  it('LOT을 모두 스캔하고 확인해야 스캔한 LOT과 버전을 사번과 함께 보낸다', async () => {
    const user = userEvent.setup();
    const { posts } = mount();
    await openIssue(user);

    await scan(user, 'LOT-4');
    await scan(user, 'LOT-5');
    expect(screen.getByText(t.progress(2, 3))).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
    expect(screen.getByText(t.remaining(1))).toBeInTheDocument();

    await scan(user, 'LOT-6');
    expect(await screen.findByText(t.confirmed('DEF-456', '1,200'))).toBeInTheDocument();
    await user.click(submitButton());
    expect(posts).toHaveLength(0);
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: t.submit }),
    );

    await screen.findByText(t.done);
    expect(posts).toHaveLength(1);
    expect(posts[0]?.headers.get('X-Worker-No')).toBe('100027');
    expect(posts[0]?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(await posts[0]?.json()).toEqual({
      versionNo: 3,
      lotIds: [4, 5, 6],
      businessDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      occurredAt: expect.stringMatching(/T.*Z$/),
    });

    await user.click(screen.getByRole('button', { name: t.toList }));
    expect(await screen.findByText(t.none)).toBeInTheDocument();
  });

  it('이 출고에 없는 LOT은 막고, 이미 확인한 LOT은 다시 세지 않는다', async () => {
    const user = userEvent.setup();
    mount();
    await openIssue(user);

    await scan(user, 'LOT-9');
    expect(await screen.findByText(t.notInIssue)).toBeInTheDocument();
    expect(screen.getByText('LOT-9')).toBeInTheDocument();
    expect(screen.getByText(t.progress(0, 3))).toBeInTheDocument();

    await scan(user, 'LOT-4');
    await scan(user, 'LOT-4');
    expect(await screen.findByText(t.again('ABC-123'))).toBeInTheDocument();
    expect(screen.getByText(t.progress(1, 3))).toBeInTheDocument();
  });

  it('답을 못 받으면 확정됐다고 하지 않고, 다시 누르면 같은 요청을 그대로 보낸다', async () => {
    const user = userEvent.setup();
    const { posts } = mount({ answers: ['offline'] });
    await openIssue(user);
    await scanAll(user);
    await submit(user);

    await seeUnknown();
    expect(screen.queryByText(t.done)).toBeNull();
    expect([...store.keys()].some((key) => key.includes('outbox'))).toBe(false);
    await submit(user);

    await screen.findByText(t.done);
    const [first, second] = posts;
    expect(second?.headers.get('Idempotency-Key')).toBe(first?.headers.get('Idempotency-Key'));
    expect(await second?.json()).toEqual(await first?.json());
  });

  it('답을 못 받은 사이 목록에서 빠져도 다시 눌러 확인할 수 있다', async () => {
    const user = userEvent.setup();
    const { posts, server, listQueries } = mount({ answers: ['offline'] });
    await openIssue(user);
    await scanAll(user);
    server.listed = false;
    const before = listQueries.length;
    await submit(user);

    await seeUnknown();
    await waitFor(() => expect(listQueries.length).toBeGreaterThan(before));
    await submit(user);
    await screen.findByText(t.done);
    expect(posts).toHaveLength(2);
  });

  it('출고 내용이 바뀌었으면 다시 읽고, 늘어난 LOT까지 스캔해야 새 버전으로 보낸다', async () => {
    const user = userEvent.setup();
    const { posts } = mount({
      answers: [conflict],
      onRefused: (server) => {
        server.versionNo = 4;
        server.lines = [...server.lines, lineOf(4, 7, 'LOT-7')];
      },
    });
    await openIssue(user);
    await scanAll(user);
    await submit(user);

    await screen.findByText(t.changed);
    expect(await screen.findByText(t.progress(3, 4))).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
    await scan(user, 'LOT-7');
    await submit(user);

    await screen.findByText(t.done);
    expect(await posts[1]?.json()).toMatchObject({ versionNo: 4, lotIds: [4, 5, 6, 7] });
    expect(posts[1]?.headers.get('Idempotency-Key')).not.toBe(
      posts[0]?.headers.get('Idempotency-Key'),
    );
  });

  it('막힌 이유를 LOT 번호와 함께 보이고, 다시 보낼 때는 새 요청으로 보낸다', async () => {
    const user = userEvent.setup();
    const { posts } = mount({
      answers: [refusal('NEGATIVE_BALANCE', '재고가 없습니다.', 'lines[1].lotId')],
    });
    await openIssue(user);
    await scanAll(user);
    await submit(user);

    expect(await screen.findByText('LOT-5: 재고가 없습니다.')).toBeInTheDocument();
    await submit(user);
    await screen.findByText(t.done);
    expect(posts[1]?.headers.get('Idempotency-Key')).not.toBe(
      posts[0]?.headers.get('Idempotency-Key'),
    );
  });

  it('다른 사람이 먼저 처리한 출고는 더 보내지 못한다', async () => {
    const user = userEvent.setup();
    const { posts } = mount({
      answers: [refusal('STATE_LOCKED', '이미 확정한 출고입니다.')],
      onRefused: (server) => {
        server.listed = false;
      },
    });
    await openIssue(user);
    await scanAll(user);
    await submit(user);

    expect(await screen.findByText('이미 확정한 출고입니다.')).toBeInTheDocument();
    expect(await screen.findByText(t.gone)).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
    expect(posts).toHaveLength(1);
  });

  it('버전 번호를 받지 못한 출고는 확정하지 못한다', async () => {
    const user = userEvent.setup();
    mount({ noVersion: true });
    await openIssue(user);
    await scanAll(user);

    expect(await screen.findByText(t.noVersion)).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });

  it('스캔한 것이 있으면 나가기 전에 묻고, 없으면 바로 목록으로 간다', async () => {
    const user = userEvent.setup();
    mount();
    await openIssue(user);
    await screen.findByText(t.progress(0, 3));
    goBack();
    await screen.findByRole('button', { name: t.choose(RETURN_NO) });

    await user.click(screen.getByRole('button', { name: t.choose(RETURN_NO) }));
    await scan(user, 'LOT-4');
    goBack();
    const dialog = await screen.findByRole('dialog', { name: guard.title });
    await user.click(within(dialog).getByRole('button', { name: guard.proceed }));
    expect(await screen.findByRole('button', { name: t.choose(RETURN_NO) })).toBeInTheDocument();

    goBack();
    expect(await entry()).toBeInTheDocument();
  });
});

describe('반출 확정 규칙', () => {
  const rows = [
    lineOf(1, 4, 'B', 31),
    lineOf(2, 5, 'A', 32),
    lineOf(3, 6, 'A', 31),
    { ...lineOf(4, 4, 'B', 31), sourceLocationId: 20 },
  ] as unknown as GoodsIssueLine[];

  it('품목별로 묶고 위치와 LOT 순서로 늘어놓는다', () => {
    const groups = linesByItem(rows, (id) => (id === 20 ? '가' : '나'));

    expect(groups.map((group) => group.itemId)).toEqual([31, 32]);
    expect(groups[0]?.lines.map((line) => line.goodsIssueLineId)).toEqual([4, 3, 1]);
  });

  it('여러 위치에 나뉜 LOT은 한 번만 센다', () => {
    expect(lotIdsOf(rows)).toEqual([4, 5, 6]);
  });

  it.each([
    [{ kind: 'network' }, 'unknown'],
    [{ kind: 'http', status: 503 }, 'unknown'],
    [{ kind: 'conflict', status: 409, cause: 'user', message: '' }, 'changed'],
    [{ kind: 'http', status: 401, message: '다른 창고입니다.' }, 'refused'],
  ] as const)('%o 은 %s 로 다룬다', (error, kind) => {
    expect(scanPostFailureOf(error as Parameters<typeof scanPostFailureOf>[0], rows).kind).toBe(
      kind,
    );
  });
});
