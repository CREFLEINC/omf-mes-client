import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useOutbox } from '../patterns/outbox';
import { useTaskDraft, useResumableTasks } from '../patterns/task-draft';
import { useUnsavedGuard } from '../patterns/unsaved-guard';
import { WorkWarehouseWatch } from '../patterns/warehouse-choice';
import { workWarehouse } from '../patterns/work-warehouse';
import { useWorkerSession } from '../patterns/worker-session';
import {
  createStubFetch,
  createTestQueryClient,
  jsonResponse,
  renderWithProviders,
} from '../test/api-harness';
import { AppLayout } from './layout';

const token = vi.hoisted(() => ({ value: null as string | null }));
vi.mock('../patterns/device-token', async (importOriginal) => {
  const original = await importOriginal<typeof import('../patterns/device-token')>();

  return { ...original, currentDeviceToken: () => token.value ?? original.currentDeviceToken() };
});

const store = vi.hoisted(() => new Map<string, string>());
vi.mock('../patterns/local-store', () => ({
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

const t = messages.common.shell.warehouseSwitch;

const WAREHOUSES = [
  { warehouseId: 31, warehouseCode: 'WH31', warehouseName: '원자재', warehouseTypeCode: 'RAW' },
  { warehouseId: 32, warehouseCode: 'WH32', warehouseName: '부자재', warehouseTypeCode: 'RAW' },
];

const page = { page: 1, size: 100, total: 2 };
let assigned: typeof WAREHOUSES | undefined;
let countRequests: Request[] = [];

const fetch = createStubFetch([
  {
    match: (request) => new URL(request.url).pathname === '/mdm/terminals/55',
    respond: () =>
      jsonResponse({
        terminalId: 55,
        terminalCode: 'SYN-MOB',
        plantId: 1,
        terminalTypeCode: 'MOBILE',
        statusCode: 'RUNNING',
        isActive: true,
        warehouseId: 32,
        warehouseName: '부자재',
        ...(assigned === undefined ? {} : { warehouses: assigned }),
      }),
  },
  {
    match: (request) => new URL(request.url).pathname === '/mdm/warehouses',
    respond: () =>
      jsonResponse({
        items: WAREHOUSES.map((each) => ({ ...each, plantId: 1, isActive: true })),
        page,
      }),
  },
  {
    match: (request) => new URL(request.url).pathname === '/app/terminal-work-counts',
    respond: (request) => {
      countRequests.push(request);
      return jsonResponse(
        request.headers.get('X-Warehouse-Id') === '31' ? { putaway: 5 } : { putaway: 2 },
      );
    },
  },
]);

const Screen = () => {
  const { pathname } = useLocation();
  const { signIn } = useWorkerSession();
  const { enqueue } = useOutbox();
  const [draft, setDraft] = useTaskDraft('t', '', {
    to: '/putaway',
    title: '적치',
    summarize: (value) => (value === '' ? null : value),
  });
  const guard = useUnsavedGuard(draft === 'GUARD', () => setDraft(''));

  return (
    <>
      <p>{`경로=${pathname}`}</p>
      <p>{`초안=${draft}`}</p>
      <p>{`이어서=${useResumableTasks()
        .map((task) => task.summary)
        .join(',')}`}</p>
      <button type="button" onClick={() => setDraft('L-1')}>
        스캔
      </button>
      <button type="button" onClick={() => setDraft('GUARD')}>
        저장 전 입력
      </button>
      <button
        type="button"
        onClick={() =>
          void enqueue({
            label: '위치 이동',
            idempotencyKey: 'k',
            method: 'POST',
            path: '/logistics/location-moves',
            body: {},
            occurredAt: '2026-12-25T00:00:00.000Z',
            confirmation: 'pending',
          })
        }
      >
        저장
      </button>
      {['100028', '100029'].map((workerNo) => (
        <button
          key={workerNo}
          type="button"
          onClick={() => signIn({ workerNo, workerName: workerNo })}
        >
          {`사번 ${workerNo}`}
        </button>
      ))}
      {guard}
    </>
  );
};

const AfterSignIn = ({ children }: { children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();
  useEffect(() => {
    signIn({ workerNo: '100028', workerName: '100028' });
  }, [signIn]);

  return worker === null ? null : children;
};

const mount = (path = '/putaway') => {
  const queryClient = createTestQueryClient();
  renderWithProviders(
    <MemoryRouter initialEntries={[path]}>
      <AfterSignIn>
        <AppLayout>
          <WorkWarehouseWatch />
          <Screen />
        </AppLayout>
      </AfterSignIn>
    </MemoryRouter>,
    { fetch, queryClient },
  );
  return queryClient;
};

const openSheet = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
  await user.click(await screen.findByRole('button', { name: t.open(code) }));
  return screen.findByRole('dialog', { name: t.title });
};

const switchTo = async (user: ReturnType<typeof userEvent.setup>, from: string, to: RegExp) => {
  const sheet = await openSheet(user, from);
  await user.click(within(sheet).getByRole('button', { name: to }));
};

beforeEach(() => {
  token.value = `x.${btoa(JSON.stringify({ sub: '55' })).replaceAll('=', '')}.y`;
  assigned = WAREHOUSES;
  countRequests = [];
  store.clear();
});

afterEach(() => {
  act(() => {
    workWarehouse.rememberDefault(null);
    workWarehouse.clear();
    workWarehouse.takeRevoked();
  });
  localStorage.clear();
});

describe('PDA 창고 전환', () => {
  it.each([
    ['창고가 한 곳인 기기', () => WAREHOUSES.slice(1)],
    ['창고 목록을 주지 않는 서버', () => undefined],
  ])('%s 는 지금처럼 창고 코드만 보인다', async (_name, list) => {
    assigned = list();
    mount();

    expect(await screen.findByLabelText('이 기기 창고 WH32')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.open('WH32') })).toBeNull();
  });

  it('창고마다 남은 작업 수를 보이고, 선택하면 그 창고의 작업 목록으로 간다', async () => {
    const user = userEvent.setup();
    mount();
    const sheet = await openSheet(user, 'WH32');

    await waitFor(() => {
      expect(within(sheet).getByRole('button', { name: /WH31/ })).toHaveTextContent('5');
    });
    expect(within(sheet).getByRole('button', { name: /WH32/ })).toHaveAttribute('aria-current');
    expect(countRequests.map((request) => request.headers.get('X-Warehouse-Id')).sort()).toEqual([
      '31',
      '32',
    ]);

    await user.click(within(sheet).getByRole('button', { name: /WH31/ }));

    expect(await screen.findByRole('button', { name: t.open('WH31') })).toBeInTheDocument();
    expect(screen.getByText('경로=/screens')).toBeInTheDocument();
    expect(workWarehouse.current()).toBe(31);
  });

  it('저장하지 않은 입력이 있으면 먼저 묻는다', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole('button', { name: '저장 전 입력' }));
    await switchTo(user, 'WH32', /WH31/);

    expect(await screen.findByText(messages.taskFlow.discard.title)).toBeInTheDocument();
    expect(workWarehouse.current()).toBeNull();
    await user.click(screen.getByRole('button', { name: messages.taskFlow.discard.proceed }));
    await waitFor(() => {
      expect(workWarehouse.current()).toBe(31);
    });
  });

  it('하던 작업은 그 창고로 돌아왔을 때만 이어서 할 수 있다', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole('button', { name: '스캔' }));
    expect(screen.getByText('이어서=L-1')).toBeInTheDocument();

    await switchTo(user, 'WH32', /WH31/);
    expect(await screen.findByText('이어서=')).toBeInTheDocument();
    expect(screen.getByText('초안=')).toBeInTheDocument();

    await switchTo(user, 'WH31', /WH32/);
    expect(await screen.findByText('이어서=L-1')).toBeInTheDocument();
  });

  it('저장한 작업에 작업한 창고를 함께 남긴다', async () => {
    const user = userEvent.setup();
    mount();
    await switchTo(user, 'WH32', /WH31/);
    await user.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(store.get('outbox') ?? '').toContain('"warehouseId":31');
    });
  });

  it('기본 창고에서 저장한 작업에도 그 창고를 함께 남긴다', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByRole('button', { name: t.open('WH32') });
    await user.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(store.get('outbox') ?? '').toContain('"warehouseId":32');
    });
  });

  it('창고가 한 곳인 기기의 작업에는 창고를 남기지 않는다', async () => {
    const user = userEvent.setup();
    assigned = WAREHOUSES.slice(1);
    mount();
    await screen.findByLabelText('이 기기 창고 WH32');
    await user.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => {
      expect(store.get('outbox') ?? '').not.toBe('');
    });
    expect(store.get('outbox')).not.toContain('warehouseId');
  });

  it('다른 사번이 작업하면 기본 창고에서 시작한다', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole('button', { name: '사번 100028' }));
    await switchTo(user, 'WH32', /WH31/);
    await user.click(screen.getByRole('button', { name: '사번 100028' }));
    expect(await screen.findByRole('button', { name: t.open('WH31') })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '사번 100029' }));
    expect(await screen.findByRole('button', { name: t.open('WH32') })).toBeInTheDocument();
    expect(screen.queryByText(t.returned)).toBeNull();
  });

  it('쓰던 창고가 지정에서 빠지면 기본 창고로 돌아와 알리고 작업 목록으로 간다', async () => {
    workWarehouse.choose(31, null);
    assigned = WAREHOUSES.slice(1);
    mount();

    expect(await screen.findByText(t.returned)).toBeInTheDocument();
    expect(await screen.findByLabelText('이 기기 창고 WH32')).toBeInTheDocument();
    expect(screen.getByText('경로=/screens')).toBeInTheDocument();
  });
});
