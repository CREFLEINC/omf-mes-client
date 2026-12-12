import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { useWorkerSession } from '../../patterns/worker-session';
import { RecycleEntryScreen } from './screen';

const store = vi.hoisted(() => new Map<string, string>());
const held = vi.hoisted(() => ({ failWrite: null as string | null }));

vi.mock('../../patterns/local-store', () => ({
  readLocal: (key: string) => Promise.resolve(store.get(key) ?? null),
  writeLocal: (key: string, value: string) => {
    if (held.failWrite === key) {
      return Promise.reject(new Error('보관소가 가득 찼습니다'));
    }

    store.set(key, value);
    return Promise.resolve();
  },
  removeLocal: (key: string) => {
    store.delete(key);
    return Promise.resolve();
  },
}));

const page = { page: 0, size: 20, totalElements: 0, totalPages: 1 };

const CODE = 'ABC-123';

const itemRow = (overrides: Record<string, unknown> = {}) => ({
  itemId: 31,
  itemCode: CODE,
  itemName: '원자재',
  fifoPolicyCode: 'FIFO',
  baseUomId: 9,
  isActive: true,
  ...overrides,
});

interface Options {
  items?: unknown[];
  warehouses?: unknown[];
  locations?: unknown[];
}

const routes = (options: Options = {}): StubRoute[] => [
  {
    match: (req) => new URL(req.url).pathname === '/mdm/items',
    respond: () =>
      jsonResponse({
        items: options.items ?? [itemRow({ itemId: 30, itemCode: 'ABC-1234' }), itemRow()],
        page,
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/warehouses',
    respond: () =>
      jsonResponse({
        items: options.warehouses ?? [{ warehouseId: 2, warehouseName: '합성 자재창고' }],
        page,
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/locations',
    respond: () =>
      jsonResponse({
        items: options.locations ?? [
          { locationId: 5, warehouseId: 2, locationCode: 'A-01-03', locationName: '자재 A열' },
        ],
        page,
      }),
  },
  {
    match: (req) => new URL(req.url).pathname === '/mdm/uoms',
    respond: () => jsonResponse({ items: [{ uomId: 9, uomCode: 'EA' }], page }),
  },
];

const SignedIn = ({ children }: { children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();

  useEffect(() => {
    if (worker === null) {
      signIn({ workerNo: '900028', workerName: '김철수' });
    }
  }, [signIn, worker]);

  return worker === null ? null : children;
};

const mount = (extra: StubRoute[] = [], options: Options = {}) =>
  renderWithProviders(
    <MemoryRouter>
      <SignedIn>
        <RecycleEntryScreen />
      </SignedIn>
    </MemoryRouter>,
    { fetch: createStubFetch([...extra, ...routes(options)]) },
  );

const entryRoute = (seen: Request[], lotNo = '0001234500000012002607310001230007'): StubRoute => ({
  match: (req) =>
    new URL(req.url).pathname === '/logistics/recycle-entries' && req.method === 'POST',
  respond: (req) => {
    seen.push(req.clone());

    return jsonResponse(
      { recycleEntryId: 1, lotId: 4, lotNo, itemId: 31, quantity: 12.5 },
      {
        status: 201,
      },
    );
  },
});

const findItem = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: '직접 입력' }));
  await user.type(await screen.findByLabelText('품목코드'), CODE);
  await user.click(screen.getByRole('button', { name: '찾기' }));
};

const fill = async (user: ReturnType<typeof userEvent.setup>, qty: string) => {
  await user.click(await screen.findByRole('combobox', { name: '창고' }));
  await user.click(await screen.findByRole('option', { name: /합성 자재창고/ }));
  await user.click(await screen.findByRole('combobox', { name: '위치' }));
  await user.click(await screen.findByRole('option', { name: /A-01-03/ }));
  await user.type(await screen.findByLabelText('수량'), qty);
};

beforeEach(() => {
  store.clear();
  localStorage.clear();
  held.failWrite = null;
});

const OTHER_CODE = 'XYZ-999';
const SECOND_CODE = 'XYZ-777';

const scan = (code: string) => {
  const field = screen.getByLabelText('품목코드') as HTMLInputElement;
  field.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, code);
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
};

const byCode: StubRoute = {
  match: (req) => new URL(req.url).pathname === '/mdm/items',
  respond: (req) => {
    const asked = new URL(req.url).searchParams.get('q');
    const rows =
      asked === CODE
        ? [itemRow()]
        : asked === SECOND_CODE
          ? [itemRow({ itemId: 41, itemCode: SECOND_CODE })]
          : [];

    return jsonResponse({ items: rows, page });
  },
};

describe('재생재 등록 화면', () => {
  it('찾은 행 중 코드가 같은 품목을 고른다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([entryRoute(seen)]);
    await findItem(user);

    expect(await screen.findByText('ABC-123 원자재')).toBeTruthy();

    await fill(user, '12.5');
    await user.click(screen.getByRole('button', { name: '재생재 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });

    const body = (await seen[0]!.json()) as { itemId: number };

    expect(body.itemId).toBe(31);
  });

  it('코드가 같은 품목이 없으면 등록할 수 없다고 말한다', async () => {
    const user = userEvent.setup();
    mount([], { items: [itemRow({ itemId: 30, itemCode: 'ABC-1234' })] });
    await findItem(user);

    expect(await screen.findByText(/등록되지 않은 품목입니다 — 읽은 값 /)).toBeTruthy();
    expect(screen.getByText('품목코드를 다시 확인하세요.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '재생재 등록' })).toBeNull();
  });

  it('저장 전에는 번호가 아직 없다고 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await findItem(user);
    await screen.findByText('ABC-123 원자재');

    expect(screen.getByText('자재 LOT 번호는 등록한 뒤에 정해집니다')).toBeTruthy();
  });

  it('품목의 기본 단위를 읽기 전용으로 보이고 싣지 않는다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([entryRoute(seen)]);
    await findItem(user);

    expect(await screen.findByText('단위 EA')).toBeTruthy();

    await fill(user, '12.5');
    await user.click(screen.getByRole('button', { name: '재생재 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    expect(await seen[0]!.json()).not.toHaveProperty('uomId');
  });

  it('저장 후에 서버가 매긴 번호를 보인다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([entryRoute(seen, 'SYN-LOT-0001')]);
    await findItem(user);
    await screen.findByText('ABC-123 원자재');
    await fill(user, '12.5');

    await user.click(screen.getByRole('button', { name: '재생재 등록' }));

    expect(await screen.findByText('재생재를 등록했습니다')).toBeTruthy();
    expect(screen.getByText('자재 LOT SYN-LOT-0001')).toBeTruthy();
  });

  it('오프라인이면 미뤄진다는 것과 번호가 나중에 정해진다는 것을 말한다', async () => {
    const user = userEvent.setup();
    mount([
      {
        match: (req) =>
          new URL(req.url).pathname === '/logistics/recycle-entries' && req.method === 'POST',
        respond: () => {
          throw new TypeError('Failed to fetch');
        },
      },
    ]);
    await findItem(user);
    await screen.findByText('ABC-123 원자재');
    await fill(user, '12.5');

    await user.click(screen.getByRole('button', { name: '재생재 등록' }));

    expect(await screen.findByText('재생재 등록을 전송 대기에 넣었습니다')).toBeTruthy();
    expect(screen.getByText('연결되면 보냅니다. 번호는 보낸 뒤에 정해집니다.')).toBeTruthy();
    expect(screen.getByText('라벨은 번호가 정해진 뒤에 인쇄할 수 있습니다')).toBeTruthy();
  });

  it('수량이 0 이하면 등록을 막고 이유를 말한다', async () => {
    const user = userEvent.setup();
    mount();
    await findItem(user);
    await screen.findByText('ABC-123 원자재');
    await fill(user, '0');

    expect(await screen.findByText('수량은 0보다 커야 합니다')).toBeTruthy();
    expect(screen.getByRole('button', { name: '재생재 등록' })).toBeDisabled();
  });

  it('위치를 고르지 않으면 등록을 막는다', async () => {
    const user = userEvent.setup();
    mount();
    await findItem(user);
    await screen.findByText('ABC-123 원자재');

    await user.click(await screen.findByRole('combobox', { name: '창고' }));
    await user.click(await screen.findByRole('option', { name: /합성 자재창고/ }));
    await user.type(await screen.findByLabelText('수량'), '12.5');

    expect(screen.getByRole('button', { name: '재생재 등록' })).toBeDisabled();
  });

  it('같은 틱에 등록을 세 번 눌러도 한 건만 나간다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([entryRoute(seen)]);
    await findItem(user);
    await screen.findByText('ABC-123 원자재');
    await fill(user, '12.5');

    const button = screen.getByRole('button', { name: '재생재 등록' });

    button.click();
    button.click();
    button.click();

    await screen.findByText('재생재를 등록했습니다');
    expect(seen).toHaveLength(1);
  });

  it('담아 두지 못하면 등록되지 않았다고 말한다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([entryRoute(seen)]);
    await findItem(user);
    await screen.findByText('ABC-123 원자재');
    await fill(user, '12.5');

    held.failWrite = 'outbox';
    await user.click(screen.getByRole('button', { name: '재생재 등록' }));

    expect(await screen.findByText('재생재 등록을 저장하지 못했습니다')).toBeTruthy();
    expect(screen.queryByText('재생재를 등록했습니다')).toBeNull();
    expect(seen).toHaveLength(0);
  });

  it('등록은 사번과 멱등키를 실어 보낸다', async () => {
    const user = userEvent.setup();
    const seen: Request[] = [];
    mount([entryRoute(seen)]);
    await findItem(user);
    await screen.findByText('ABC-123 원자재');
    await fill(user, '12.5');

    await user.click(screen.getByRole('button', { name: '재생재 등록' }));

    await waitFor(() => {
      expect(seen).toHaveLength(1);
    });
    expect(seen[0]?.headers.get('X-Worker-No')).toBe('900028');
    expect(seen[0]?.headers.get('Idempotency-Key')).toBeTruthy();
  });
  it('이미 읽은 뒤 다른 값을 읽으면 되묻는다', async () => {
    mount([byCode]);
    await screen.findByLabelText('품목코드');
    scan(CODE);
    await screen.findByText('ABC-123 원자재');

    scan(OTHER_CODE);

    expect(await screen.findByRole('button', { name: '그대로 두기' })).toBeTruthy();
    expect(
      screen.queryByText(`등록되지 않은 품목입니다 — 읽은 값 ${OTHER_CODE}`),
    ).toBeNull();
  });

  it('되물은 창에서 새 값을 받으면 그때 대상이 바뀐다', async () => {
    const user = userEvent.setup();
    mount([byCode]);
    await screen.findByLabelText('품목코드');
    scan(CODE);
    await screen.findByText('ABC-123 원자재');
    scan(OTHER_CODE);

    await user.click(await screen.findByRole('button', { name: '새로 읽은 값으로' }));

    expect(
      await screen.findByText(`등록되지 않은 품목입니다 — 읽은 값 ${OTHER_CODE}`),
    ).toBeTruthy();
  });

  it('새 품목을 받으면 적어 둔 것이 비워진다', async () => {
    const user = userEvent.setup();
    mount([byCode]);
    await screen.findByLabelText('품목코드');
    scan(CODE);
    await screen.findByText('ABC-123 원자재');
    await fill(user, '12.5');
    expect(screen.getByLabelText('수량')).toHaveValue('12.5');

    scan(SECOND_CODE);
    await user.click(await screen.findByRole('button', { name: '새로 읽은 값으로' }));

    await screen.findByText('XYZ-777 원자재');
    expect(screen.getByLabelText('수량')).toHaveValue('');
    expect(screen.queryByRole('combobox', { name: '위치' })).toBeNull();
  });
});
