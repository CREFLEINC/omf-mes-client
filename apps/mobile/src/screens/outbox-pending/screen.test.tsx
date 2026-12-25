import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { OUTBOX_KEY, type OutboxEntry } from '../../patterns/outbox';
import { OutboxPendingScreen } from './screen';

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

const entry = (overrides: Partial<OutboxEntry> = {}): OutboxEntry => ({
  id: 'e-1',
  label: '설비 고장 보고',
  idempotencyKey: 'key-1',
  method: 'POST',
  path: '/maintenance/breakdowns',
  body: {},
  occurredAt: '2026-09-01T02:30:00.000Z',
  confirmation: 'immediate',
  workerNo: '100027',
  ...overrides,
});

const seed = (entries: OutboxEntry[]) => {
  store.set(OUTBOX_KEY, JSON.stringify(entries));
};

const backend = () => {
  const state = { reachable: false, sent: 0 };
  const fetch = createStubFetch([
    {
      match: (request) => new URL(request.url).pathname === '/maintenance/breakdowns',
      respond: () => {
        if (!state.reachable) {
          throw new TypeError('Failed to fetch');
        }

        state.sent += 1;
        return jsonResponse({}, { status: 201 });
      },
    },
  ]);

  return { state, fetch };
};

const render = (fetch: ReturnType<typeof backend>['fetch']) =>
  renderWithProviders(
    <MemoryRouter>
      <OutboxPendingScreen />
    </MemoryRouter>,
    { fetch },
  );

beforeEach(() => {
  store.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('전송 대기 기록 화면', () => {
  it('무엇이 언제 누구 사번으로 묶여 있는지 보인다', async () => {
    seed([entry(), entry({ id: 'e-2', idempotencyKey: 'key-2', label: '입하 등록' })]);

    render(backend().fetch);

    expect(await screen.findByText('설비 고장 보고')).toBeInTheDocument();
    expect(screen.getByText('입하 등록')).toBeInTheDocument();
    expect(screen.getAllByText(/^09-01 /)).toHaveLength(2);
    expect(screen.getAllByText('100027')).toHaveLength(2);
  });

  it('기록마다 무엇의 기록인지 한 줄을 보인다', async () => {
    seed([entry({ label: '재고 이동 반출', summary: 'MLOT-2026-0001 외 1건 → 합성 생산창고' })]);

    render(backend().fetch);

    expect(await screen.findByText('MLOT-2026-0001 외 1건 → 합성 생산창고')).toBeInTheDocument();
  });

  it('「지금 보내기」로 묶인 것을 보내고 몇 건이 갔는지 말한다', async () => {
    seed([entry(), entry({ id: 'e-2', idempotencyKey: 'key-2', label: '입하 등록' })]);
    const { state, fetch } = backend();
    const user = userEvent.setup();

    render(fetch);
    await screen.findByText('설비 고장 보고');

    state.reachable = true;
    await user.click(screen.getByRole('button', { name: '지금 전송' }));

    expect(await screen.findByRole('status')).toHaveTextContent('2건을 전송했습니다');
    expect(state.sent).toBe(2);
    await waitFor(() => {
      expect(screen.getByText('전송 대기 중인 기록이 없습니다.')).toBeInTheDocument();
    });
  });

  it('보내지 못하면 그렇다고 말하고 목록을 남긴다', async () => {
    seed([entry()]);
    const user = userEvent.setup();

    render(backend().fetch);
    await screen.findByText('설비 고장 보고');

    await user.click(screen.getByRole('button', { name: '지금 전송' }));

    expect(await screen.findByRole('status')).toHaveTextContent('전송하지 못했습니다');
    expect(screen.getByText('설비 고장 보고')).toBeInTheDocument();
  });

  it('망에 붙어 있지 않으면 보내기를 잠그고 이유를 말한다', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    seed([entry()]);

    render(backend().fetch);
    await screen.findByText('설비 고장 보고');

    const button = screen.getByRole('button', { name: '지금 전송' });

    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('연결되면 전송할 수 있습니다');
  });

  it('묶인 것이 없으면 없다고 말하고 보내기 단추를 두지 않는다', async () => {
    render(backend().fetch);

    expect(await screen.findByText('전송 대기 중인 기록이 없습니다.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '지금 전송' })).toBeNull();
  });
});
