import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  createTestQueryClient,
  jsonResponse,
  renderWithProviders,
} from '../../test/api-harness';
import { OUTBOX_KEY, useOutbox, type OutboxEntry } from '../../patterns/outbox';
import { useWorkerSession, type Worker } from '../../patterns/worker-session';
import { PutawayHistoryScreen } from './screen';

const t = messages.putawayHistory;

const store = vi.hoisted(() => new Map<string, string>());

const token = vi.hoisted(() => ({ value: null as string | null }));
vi.mock('../../patterns/device-token', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../patterns/device-token')>()),
  currentDeviceToken: () => token.value,
}));

const tokenFor = (terminalId: number): string =>
  `x.${btoa(JSON.stringify({ sub: String(terminalId) })).replaceAll('=', '')}.y`;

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

const NOW = new Date('2026-11-18T14:44:00.000Z');

const KIM: Worker = { workerNo: '90901', workerName: 'V9 적치 작업자' };
const LEE: Worker = { workerNo: '90902', workerName: 'V9 오후 작업자' };

type Row = Record<string, unknown>;

const record = (overrides: Row = {}): Row => ({
  recordType: 'DIRECT',
  recordId: 6,
  putawayModeCode: 'UNDESIGNATED',
  sourceCode: 'PURCHASE',
  recordedAt: '2026-11-18T14:39:30.000Z',
  documentNo: 'GR-20261118-0002',
  lot: { lotId: 2, lotNo: 'V9-X|10|261118|V9-S1|0002' },
  item: { itemId: 1, itemCode: 'V9-X', itemName: 'V9 적치자재 X' },
  qty: '10',
  uomCode: 'EA',
  qualityStatusCode: 'NORMAL',
  warehouse: { warehouseId: 1, warehouseCode: 'V9-WHA', warehouseName: 'V9 창고 A' },
  location: { locationId: 4, locationCode: 'V9-R2', path: 'V9 창고 A › Z01 구역 › R2 랙' },
  worker: { workerNo: KIM.workerNo, workerName: KIM.workerName },
  terminalCode: 'V9-MOB1',
  receiptStatusCode: 'POSTED',
  ...overrides,
});

const OTHER_WORKER_ROW = record({
  recordId: 9,
  documentNo: 'GR-20261118-0006',
  lot: { lotId: 9, lotNo: 'V9-Z|10|261118|V9-S5|0001' },
  worker: { workerNo: LEE.workerNo, workerName: LEE.workerName },
  recordedAt: '2026-11-18T13:05:00.000Z',
});

interface Seen {
  scope: string | null;
  businessDate: string | null;
  page: string | null;
  workerNo: string | null;
}

interface BackendOptions {
  aliasName?: string | null;
  rows?: (seen: Seen) => Row[];
  total?: (seen: Seen) => number;
}

const backend = (options: BackendOptions = {}) => {
  const state = { down: false, sendable: false, seen: [] as Seen[] };
  const fetch = createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === '/logistics/putaway-records',
      respond: (request) => {
        if (state.down) {
          throw new TypeError('Failed to fetch');
        }

        const query = new URL(request.url).searchParams;
        const seen: Seen = {
          scope: query.get('scope'),
          businessDate: query.get('businessDate'),
          page: query.get('page'),
          workerNo: request.headers.get('X-Worker-No'),
        };
        state.seen.push(seen);

        const rows =
          options.rows?.(seen) ??
          (seen.scope === 'TERMINAL' ? [record(), OTHER_WORKER_ROW] : [record()]);

        return jsonResponse({
          items: rows,
          page: {
            page: Number(seen.page ?? '1'),
            size: 50,
            total: options.total?.(seen) ?? rows.length,
          },
        });
      },
    },
    {
      match: (request) => new URL(request.url).pathname === '/mdm/terminals/9001',
      respond: () =>
        jsonResponse({
          terminalId: 9001,
          terminalCode: 'V11-MOB1',
          plantId: 1,
          terminalTypeCode: 'MOBILE',
          statusCode: 'RUNNING',
          isActive: true,
          versionNo: 1,
        }),
    },
    {
      match: (request) => new URL(request.url).pathname === '/mdm/locations/3',
      respond: () =>
        jsonResponse({
          location: {
            locationId: 3,
            warehouseId: 1,
            parentLocationId: null,
            locationCode: 'V9-Z01',
            locationName: 'V9-Z01',
            aliasName: '원자재 구역',
          },
        }),
    },
    {
      match: (request) => new URL(request.url).pathname === '/mdm/locations/4',
      respond: () => {
        if (options.aliasName === undefined) {
          return jsonResponse({ message: '' }, { status: 404 });
        }

        return jsonResponse({
          location: {
            locationId: 4,
            warehouseId: 1,
            parentLocationId: 3,
            locationCode: 'V9-R2',
            locationName: 'R2 랙',
            isActive: true,
            aliasName: options.aliasName,
            locationLevelCode: 'RACK',
            isLeaf: true,
            systemRoleCode: null,
            hasItemRestriction: false,
            itemRestricted: false,
          },
        });
      },
    },
    {
      match: (request) => new URL(request.url).pathname.startsWith('/logistics/putaway-tasks/'),
      respond: () => {
        if (!state.sendable) {
          throw new TypeError('Failed to fetch');
        }

        return jsonResponse({}, { status: 200 });
      },
    },
  ]);

  return { state, fetch };
};

const SignedIn = ({ as = KIM, children }: { as?: Worker; children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();

  useEffect(() => {
    if (worker === null) {
      signIn(as);
    }
  }, [as, signIn, worker]);

  return worker === null ? null : children;
};

const SwitchWorker = ({ to }: { to: Worker }) => {
  const { signIn } = useWorkerSession();

  return (
    <button type="button" onClick={() => signIn(to)}>
      교대
    </button>
  );
};

const SendNow = () => {
  const { flush } = useOutbox();

  return (
    <button type="button" onClick={() => void flush()}>
      지금 보내기
    </button>
  );
};

const Where = () => {
  const routed = useLocation();

  return <p data-testid="where">{routed.pathname}</p>;
};

const render = (
  fetch: ReturnType<typeof backend>['fetch'],
  queryClient = createTestQueryClient(),
) =>
  renderWithProviders(
    <MemoryRouter initialEntries={['/putaway-history']}>
      <SignedIn>
        <SwitchWorker to={LEE} />
        <SendNow />
        <Routes>
          <Route path="/putaway-history" element={<PutawayHistoryScreen />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </SignedIn>
    </MemoryRouter>,
    { fetch, queryClient },
  );

const listOf = () => screen.getByRole('table', { name: t.listLabel });

const bodyRows = () => within(listOf()).getAllByRole('row').slice(1);

const openSheet = async (
  user: ReturnType<typeof userEvent.setup>,
  itemCode: string,
  location: string,
) => {
  await user.click(await screen.findByRole('button', { name: t.open(itemCode, location) }));
  return screen.findByRole('dialog', { name: t.sheet.title });
};

beforeEach(() => {
  store.clear();
  token.value = null;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('적치 기록 화면', () => {
  it('US1-1 기본은 「내 기록」 오늘이고 한 줄 표에 No · 시각 · 품목코드 · 위치 · 수량, 누르면 시트에 나머지가 보인다', async () => {
    const { state, fetch } = backend();
    const user = userEvent.setup();
    render(fetch);

    await screen.findByRole('table', { name: t.listLabel });
    const [row] = bodyRows();
    const cells = within(row as HTMLElement).getAllByRole('cell');
    expect(cells.map((cell) => cell.textContent?.replaceAll('\u2011', '-'))).toEqual([
      '1',
      '21:39',
      'V9-X',
      'R2',
      '10EA',
    ]);
    expect(
      within(listOf())
        .getAllByRole('columnheader')
        .map((each) => each.textContent),
    ).toEqual([t.columns.no, t.columns.time, t.columns.item, t.columns.location, t.columns.qty]);
    expect(row).not.toHaveTextContent('V9-X|10|261118|V9-S1|0002');
    expect(row).not.toHaveTextContent('GR-20261118-0002');

    const sheet = within(await openSheet(user, 'V9-X', 'R2'));
    expect(sheet.getByText('V9 적치자재 X')).toBeInTheDocument();
    expect(sheet.getByText('V9-X|10|261118|V9-S1|0002')).toBeInTheDocument();
    expect(sheet.getByText('V9 창고 A › Z01 구역 › R2 랙')).toBeInTheDocument();
    expect(sheet.getByText(t.mode.UNDESIGNATED)).toBeInTheDocument();
    expect(sheet.getByText('GR-20261118-0002')).toBeInTheDocument();
    expect(sheet.getByText('90901 V9 적치 작업자')).toBeInTheDocument();

    expect(state.seen[0]).toEqual({
      scope: 'WORKER',
      businessDate: '2026-11-18',
      page: '1',
      workerNo: KIM.workerNo,
    });
    expect(screen.getByRole('tab', { name: t.tabs.mine })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('11월 18일 (수) 오늘')).toBeInTheDocument();
    expect(screen.getByText(t.count(1))).toBeInTheDocument();
  });

  it('상세의 위치 경로는 중간 단계도 별칭으로 보인다', async () => {
    const user = userEvent.setup();
    const { fetch } = backend({ aliasName: '자재 랙 2' });
    render(fetch);

    await screen.findByRole('table', { name: t.listLabel });
    const sheet = within(await openSheet(user, 'V9-X', '자재 랙 2'));

    expect(sheet.getByText('자재 랙 2')).toBeInTheDocument();
    expect(sheet.queryByText('V9-R2')).toBeNull();
    expect(await sheet.findByText('V9 창고 A › 원자재 구역 › 자재 랙 2')).toBeInTheDocument();
  });

  it('위치 칸은 맨 아래 위치 하나 — 별칭이 있으면 별칭만(사용자 지시 2026-12-02)', async () => {
    const { fetch } = backend({ aliasName: '자재 랙 2' });
    render(fetch);

    await screen.findByRole('table', { name: t.listLabel });
    const [row] = bodyRows();
    const place = within(row as HTMLElement).getAllByRole('cell')[3];
    await waitFor(() => {
      expect(place).toHaveTextContent('자재 랙 2');
    });
    expect(place).not.toHaveTextContent('R2');
  });

  it('US1-3 「이 단말」 탭은 scope=TERMINAL 로 다시 불러 다른 작업자의 적치도 보인다', async () => {
    const { state, fetch } = backend();
    const user = userEvent.setup();
    render(fetch);
    await screen.findByRole('table', { name: t.listLabel });

    await user.click(screen.getByRole('tab', { name: t.tabs.terminal }));

    expect(await screen.findByText(t.count(2))).toBeInTheDocument();
    expect(bodyRows()).toHaveLength(2);
    const terminal = state.seen.find((each) => each.scope === 'TERMINAL');
    expect(terminal).toMatchObject({ businessDate: '2026-11-18', workerNo: null });
  });

  it('US1-4 기록이 없는 날은 빈 상태 문구와 날짜가 보인다', async () => {
    const { fetch } = backend({ rows: () => [] });
    render(fetch);

    expect(await screen.findByText(t.empty.title)).toBeInTheDocument();
    expect(screen.getByText('11월 18일 (수) 오늘')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('FR-006 ‹ 로 6일 전까지 가고 거기서 막히며, › 는 오늘에서 막힌다', async () => {
    const { state, fetch } = backend();
    const user = userEvent.setup();
    render(fetch);
    await screen.findByRole('table', { name: t.listLabel });

    const prev = screen.getByRole('button', { name: t.prevDay });
    const next = screen.getByRole('button', { name: t.nextDay });
    expect(next).toBeDisabled();

    for (let day = 0; day < 6; day += 1) {
      await user.click(prev);
    }

    await waitFor(() => {
      expect(state.seen.at(-1)?.businessDate).toBe('2026-11-12');
    });
    expect(prev).toBeDisabled();
    expect(next).toBeEnabled();
    expect(screen.getByText('11월 12일 (목)')).toBeInTheDocument();
    expect(state.seen.some((each) => each.businessDate === '2026-11-11')).toBe(false);

    await user.click(next);
    await waitFor(() => {
      expect(state.seen.at(-1)?.businessDate).toBe('2026-11-13');
    });
  });

  it('FR-012 50건이 넘으면 「더 보기」로 다음 쪽을 이어 붙인다', async () => {
    const pageOf = (seen: Seen) =>
      Array.from({ length: seen.page === '2' ? 10 : 50 }, (_, index) =>
        record({
          recordId: (seen.page === '2' ? 50 : 0) + index + 1,
          documentNo: `GR-20261118-${String((seen.page === '2' ? 50 : 0) + index + 1).padStart(4, '0')}`,
        }),
      );
    const { state, fetch } = backend({ rows: pageOf, total: () => 60 });
    const user = userEvent.setup();
    render(fetch);

    await screen.findByText(t.count(60));
    expect(bodyRows()).toHaveLength(50);

    await user.click(screen.getByRole('button', { name: t.more(50, 60) }));

    await waitFor(() => {
      expect(bodyRows()).toHaveLength(60);
    });
    expect(state.seen.at(-1)).toMatchObject({ page: '2', scope: 'WORKER' });
    expect(screen.queryByRole('button', { name: /더 보기/ })).toBeNull();
  });

  it('Edge 불러온 뒤 연결이 끊기면 그때 불러온 목록을 시각과 함께 보인다', async () => {
    const { state, fetch } = backend();
    const queryClient = createTestQueryClient();
    const first = render(fetch, queryClient);
    await screen.findByRole('table', { name: t.listLabel });
    first.unmount();

    state.down = true;
    render(fetch, queryClient);

    expect(await screen.findByText(t.offline.title)).toBeInTheDocument();
    expect(screen.getByText(t.offline.loadedAt('21:44'))).toBeInTheDocument();
    expect(bodyRows()).toHaveLength(1);
  });

  it('Edge 처음부터 연결이 끊겨 있으면 「연결되면 불러옵니다」', async () => {
    const { state, fetch } = backend();
    state.down = true;
    render(fetch);

    expect(await screen.findByText(t.offline.title)).toBeInTheDocument();
    expect(screen.getByText(t.offline.none)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.title)).toBeNull();
  });

  it('Edge 사번을 바꾸면 「내 기록」은 새 작업자로 다시 불리고 앞 작업자 목록이 남지 않는다', async () => {
    const { state, fetch } = backend({
      rows: (seen) =>
        seen.workerNo === LEE.workerNo
          ? [OTHER_WORKER_ROW]
          : seen.scope === 'WORKER'
            ? [record()]
            : [],
    });
    const user = userEvent.setup();
    render(fetch);
    await screen.findByRole('table', { name: t.listLabel });

    await user.click(screen.getByRole('button', { name: '교대' }));

    await waitFor(() => {
      expect(within(bodyRows()[0] as HTMLElement).getAllByRole('cell')[1]).toHaveTextContent(
        '20:05',
      );
    });
    expect(bodyRows()).toHaveLength(1);
    expect(state.seen.at(-1)).toMatchObject({ scope: 'WORKER', workerNo: LEE.workerNo });
  });

  it('Edge 사번을 바꿔도 「이 단말」은 그대로다', async () => {
    const { state, fetch } = backend();
    const user = userEvent.setup();
    render(fetch);
    await screen.findByRole('table', { name: t.listLabel });
    await user.click(screen.getByRole('tab', { name: t.tabs.terminal }));
    await screen.findByText(t.count(2));
    const asked = state.seen.length;

    await user.click(screen.getByRole('button', { name: '교대' }));

    expect(bodyRows()).toHaveLength(2);
    expect(state.seen.slice(asked).filter((each) => each.scope === 'TERMINAL')).toHaveLength(0);
  });

  it('FR-016 줄은 고칠 길이 없다 — 누르면 시트만 열리고 다른 화면으로 가지 않는다', async () => {
    const { fetch } = backend();
    const user = userEvent.setup();
    render(fetch);
    await screen.findByRole('table', { name: t.listLabel });
    const row = bodyRows()[0] as HTMLElement;

    expect(within(row).getAllByRole('button')).toHaveLength(1);
    expect(within(row).queryAllByRole('link')).toHaveLength(0);

    await user.click(within(row).getAllByRole('cell')[3] as HTMLElement);
    expect(await screen.findByRole('dialog', { name: t.sheet.title })).toBeInTheDocument();
    expect(screen.queryByTestId('where')).toBeNull();
  });

  it('US3-1 · US2-4 방식 칩 5가지와 지시 적치의 출처(반납 입고 포함)를 가른다', async () => {
    const { fetch } = backend({
      rows: () => [
        record({ recordId: 1, documentNo: 'D-1', putawayModeCode: 'DESIGNATED' }),
        record({ recordId: 2, documentNo: 'D-2', putawayModeCode: 'UNDESIGNATED' }),
        record({ recordId: 3, documentNo: 'D-3', putawayModeCode: 'TEMPORARY' }),
        record({
          recordType: 'TASK',
          recordId: 4,
          documentNo: 'PT-4',
          putawayModeCode: 'TASK',
          sourceCode: 'REPLENISHMENT',
          receiptStatusCode: null,
        }),
        record({
          recordType: 'TASK',
          recordId: 5,
          documentNo: 'PT-5',
          putawayModeCode: 'TASK',
          sourceCode: 'PRODUCT',
        }),
        record({
          recordType: 'TASK',
          recordId: 6,
          documentNo: 'PT-6',
          putawayModeCode: 'TASK_TEMPORARY',
          sourceCode: 'PURCHASE',
        }),
        record({
          recordType: 'TASK',
          recordId: 7,
          documentNo: 'PT-7',
          putawayModeCode: 'TASK',
          sourceCode: 'MATERIAL_RETURN',
        }),
      ],
    });
    render(fetch);

    const user = userEvent.setup();
    await screen.findByRole('table', { name: t.listLabel });
    const chipOf = async (documentNo: string, chip: string) => {
      const index = Number(documentNo.split('-').at(-1)) - 1;
      const row = bodyRows()[index] as HTMLElement;
      await user.click(within(row).getByRole('button'));
      const sheet = within(await screen.findByRole('dialog', { name: t.sheet.title }));
      expect(sheet.getByText(documentNo)).toBeInTheDocument();
      expect(sheet.getByText(chip)).toBeInTheDocument();
      await user.click(
        within(screen.getByRole('dialog', { name: t.sheet.title })).getByRole('button', {
          name: messages.common.close,
        }),
      );
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
    };

    await chipOf('D-1', t.mode.DESIGNATED);
    await chipOf('D-2', t.mode.UNDESIGNATED);
    await chipOf('D-3', t.mode.TEMPORARY);
    await chipOf('PT-4', t.mode.TASK(t.source.REPLENISHMENT));
    await chipOf('PT-5', t.mode.TASK(t.source.PRODUCT));
    await chipOf('PT-6', t.mode.TASK_TEMPORARY(t.source.PURCHASE));
    await chipOf('PT-7', t.mode.TASK(t.source.MATERIAL_RETURN));
    expect(t.mode.TASK(t.source.MATERIAL_RETURN)).toBe('요청 적치(반납)');
  });

  it('US3-2 · US3-3 입고 취소된 줄은 흐리게, 취소 요청 중 · 불량은 경고 바탕 — 시트에 그 칩이 보인다', async () => {
    const { fetch } = backend({
      rows: () => [
        record({ recordId: 1, documentNo: 'GR-C', receiptStatusCode: 'CANCELLED' }),
        record({ recordId: 2, documentNo: 'GR-R', receiptStatusCode: 'CANCEL_REQUESTED' }),
        record({ recordId: 3, documentNo: 'GR-D', qualityStatusCode: 'DEFECTIVE' }),
        record({ recordId: 4, documentNo: 'GR-N', qualityStatusCode: null }),
      ],
    });
    const user = userEvent.setup();
    render(fetch);
    await screen.findByRole('table', { name: t.listLabel });

    const [cancelled, requested, defective, plain] = bodyRows() as HTMLElement[];
    expect(cancelled).toHaveAttribute('data-state', 'cancelled');
    expect(requested).toHaveAttribute('data-state', 'requested');
    expect(defective).toHaveAttribute('data-state', 'defective');
    expect(plain).not.toHaveAttribute('data-state');

    await user.click(within(cancelled as HTMLElement).getByRole('button'));
    const sheet = within(await screen.findByRole('dialog', { name: t.sheet.title }));
    expect(sheet.getByText(t.cancelled)).toBeInTheDocument();
    expect(sheet.queryByText(t.defective)).toBeNull();
  });

  it('FR-014 · H12 전송 대기 적치가 있으면 건수와 전송 대기 화면 입구를 보인다', async () => {
    const entry = (id: string, label: string): OutboxEntry => ({
      id,
      label,
      idempotencyKey: `key-${id}`,
      method: 'POST',
      path: '/logistics/putaway-tasks/90:complete',
      body: {},
      occurredAt: '2026-11-18T14:40:00.000Z',
      confirmation: 'immediate',
      workerNo: KIM.workerNo,
    });
    store.set(
      OUTBOX_KEY,
      JSON.stringify([
        entry('a', messages.putaway.record),
        entry('b', messages.temporaryPutaway.record),
        entry('c', '설비 고장 보고'),
      ]),
    );
    const { fetch } = backend();
    const user = userEvent.setup();
    render(fetch);

    expect(await screen.findByText(t.queued.title(2))).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: t.queued.action }));
    expect(screen.getByTestId('where')).toHaveTextContent('/outbox');
  });

  it('FR-014·H12 전송 대기가 보내지면 목록을 다시 불러온다', async () => {
    store.set(
      OUTBOX_KEY,
      JSON.stringify([
        {
          id: 'a',
          label: messages.putaway.record,
          idempotencyKey: 'key-a',
          method: 'POST',
          path: '/logistics/putaway-tasks/90:complete',
          body: {},
          occurredAt: '2026-11-18T14:40:00.000Z',
          confirmation: 'immediate',
          workerNo: KIM.workerNo,
        } satisfies OutboxEntry,
      ]),
    );
    const { state, fetch } = backend({
      rows: () =>
        state.sendable
          ? [record({ recordType: 'TASK', recordId: 90, documentNo: 'PT-90' }), record()]
          : [record()],
    });
    const user = userEvent.setup();
    render(fetch);
    expect(await screen.findByText(t.queued.title(1))).toBeInTheDocument();
    await screen.findByRole('table', { name: t.listLabel });

    state.sendable = true;
    await user.click(screen.getByRole('button', { name: '지금 보내기' }));

    await waitFor(() => {
      expect(screen.queryByText(t.queued.title(1))).toBeNull();
    });
    await waitFor(() => {
      expect(bodyRows()).toHaveLength(2);
    });
  });

  it('Edge-연결 끊김 불러온 적 없으면 건수를 보이지 않는다', async () => {
    const { state, fetch } = backend();
    state.down = true;
    render(fetch);

    expect(await screen.findByText(t.offline.none)).toBeInTheDocument();
    expect(screen.queryByText(/0건/)).toBeNull();
  });

  it('FR-014 전송 대기가 없으면 안내를 세우지 않는다', async () => {
    const { fetch } = backend();
    render(fetch);
    await screen.findByRole('table', { name: t.listLabel });

    expect(screen.queryByText(/전송 대기/)).toBeNull();
  });

  it('US2-4 아래 단추로 적치 화면으로 간다', async () => {
    const { fetch } = backend();
    const user = userEvent.setup();
    render(fetch);
    await screen.findByRole('table', { name: t.listLabel });

    await user.click(screen.getByRole('button', { name: t.back(messages.putaway.title) }));

    expect(screen.getByTestId('where')).toHaveTextContent('/putaway');
  });
});
