import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DeviceExpiredNotice } from '../../patterns/device-expired-notice';
import { playErrorTone } from '../../patterns/error-tone';
import { forgetPlant, rememberPlant } from '../../patterns/plant';
import {
  createStubFetch,
  createTestQueryClient,
  jsonResponse,
  renderWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { WorkerSignInScreen } from './sign-in';

const store = vi.hoisted(() => new Map<string, string>());

const token = vi.hoisted(() => ({ cleared: 0, refuse: false, value: 't' as string | null }));

const steps = vi.hoisted(() => [] as string[]);

const refuse = vi.hoisted(() => ({ key: null as string | null, removeKey: null as string | null }));

vi.mock('../../patterns/device-token', () => ({
  readDeviceToken: () => Promise.resolve(token.value),
  writeDeviceToken: () => Promise.resolve(),
  currentDeviceToken: () => token.value,
  clearDeviceToken: () => {
    if (token.refuse) {
      return Promise.reject(new Error('보안 저장소가 거절했습니다'));
    }

    token.cleared += 1;
    token.value = null;
    steps.push('토큰 지움');
    return Promise.resolve();
  },
}));

const reads = vi.hoisted(() => ({ gate: null as Promise<void> | null }));

vi.mock('../../patterns/local-store', () => ({
  readLocal: async (key: string) => {
    if (reads.gate !== null && key === 'outbox') {
      await reads.gate;
    }

    return store.get(key) ?? null;
  },
  writeLocal: (key: string, value: string) => {
    if (key === refuse.key) {
      return Promise.reject(new Error('보관소가 거절했습니다'));
    }

    if (key === 'outbox' && value === '[]') {
      steps.push('큐 버림');
    }

    store.set(key, value);
    return Promise.resolve();
  },
  removeLocal: (key: string) => {
    if (key === refuse.removeKey) {
      return Promise.reject(new Error('보관소가 거절했습니다'));
    }

    store.delete(key);
    return Promise.resolve();
  },
}));

vi.mock('../../patterns/error-tone', () => ({ playErrorTone: vi.fn() }));

const DIRECTORY = [
  { workerNo: '900028', workerName: '작업자 1' },
  { workerNo: '900029', workerName: '작업자 2' },
];

const mount = (routes: StubRoute[] = []) =>
  renderWithProviders(
    <MemoryRouter>
      <WorkerSignInScreen />
    </MemoryRouter>,
    { fetch: createStubFetch(routes) },
  );

const mountGated = (routes: StubRoute[] = []) =>
  renderWithProviders(
    <MemoryRouter>
      <DeviceExpiredNotice />
      <WorkerSignInScreen />
    </MemoryRouter>,
    { fetch: createStubFetch(routes) },
  );

const probe = (respond: StubRoute['respond']): StubRoute => ({
  match: (request) => {
    const url = new URL(request.url);
    return url.pathname === '/mdm/workers' && url.searchParams.get('plantId') === '7';
  },
  respond,
});

const EXPIRED = '등록 정보가 만료됐습니다. 관리자에게 새 QR을 요청하세요.';
const denied = { errors: [{ scope: 'screen', code: 'PERMISSION_DENIED', message: '거절' }] };

const press = async (user: ReturnType<typeof userEvent.setup>, digits: string) => {
  for (const digit of digits) {
    await user.click(screen.getByRole('button', { name: digit }));
  }
};

const signedIn = async (user: ReturnType<typeof userEvent.setup>) => {
  await screen.findByRole('group', { name: '사번 입력' });
  await press(user, '900028');
  await screen.findByText('작업자 1 · 900028');
};

const mountWithHome = () =>
  renderWithProviders(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<WorkerSignInScreen />} />
        <Route path="/screens" element={<p>작업 목록 화면</p>} />
      </Routes>
    </MemoryRouter>,
    { fetch: createStubFetch([]) },
  );

beforeEach(async () => {
  vi.mocked(playErrorTone).mockClear();
  reads.gate = null;
  refuse.key = null;
  refuse.removeKey = null;
  steps.length = 0;
  token.cleared = 0;
  token.refuse = false;
  token.value = 't';
  store.clear();
  store.set('worker-directory', JSON.stringify(DIRECTORY));
  await forgetPlant();
});

describe('사번 확인 화면', () => {
  it('받아 둔 목록에 있는 사번이면 현재 작업자가 된다', async () => {
    const user = userEvent.setup();
    mount();

    await screen.findByRole('group', { name: '사번 입력' });
    await press(user, '900028');

    expect(await screen.findByText('작업자 1 · 900028')).toBeInTheDocument();
    expect(screen.getByText('이 기기의 기록은 이 사번으로 남습니다.')).toBeInTheDocument();
  });

  it('사번을 끝까지 누르면 확인 없이 작업 목록으로 간다', async () => {
    const user = userEvent.setup();
    mountWithHome();

    await screen.findByRole('group', { name: '사번 입력' });
    expect(screen.queryByText(/끝까지 누르면/)).not.toBeInTheDocument();

    await press(user, '900028');

    expect(await screen.findByText('작업 목록 화면')).toBeInTheDocument();
  });

  it('더 쳐서 될 사번이 남아 있으면 기다렸다가 확인으로 들어간다', async () => {
    store.set(
      'worker-directory',
      JSON.stringify([...DIRECTORY, { workerNo: '9000', workerName: '짧은 사번' }]),
    );
    const user = userEvent.setup();
    mountWithHome();

    await screen.findByRole('group', { name: '사번 입력' });
    await press(user, '9000');

    expect(screen.queryByText('작업 목록 화면')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '확인' }));

    expect(await screen.findByText('작업 목록 화면')).toBeInTheDocument();
  });

  it('없는 사번은 그렇게 말하고 현재 작업자를 세우지 않는다', async () => {
    const user = userEvent.setup();
    mount();

    await screen.findByRole('group', { name: '사번 입력' });
    await press(user, '999999');
    await user.click(screen.getByRole('button', { name: '확인' }));

    expect(
      await screen.findByText('등록되지 않았거나 재직 중이 아닌 사번입니다'),
    ).toBeInTheDocument();
    expect(screen.queryByText('이 기기의 기록은 이 사번으로 남습니다.')).not.toBeInTheDocument();
  });

  it('없는 사번은 끝 자리에서 「확인」 없이 바로 알린다', async () => {
    const user = userEvent.setup();
    mount();

    await screen.findByRole('group', { name: '사번 입력' });
    await press(user, '99999');
    expect(screen.queryByText('등록되지 않았거나 재직 중이 아닌 사번입니다')).toBeNull();

    await press(user, '9');

    expect(
      await screen.findByText('등록되지 않았거나 재직 중이 아닌 사번입니다'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('사번')).toHaveValue('999999');
    expect(vi.mocked(playErrorTone)).toHaveBeenCalledTimes(1);
  });

  it('없는 사번이라고 알린 뒤에 누른 숫자는 새 사번의 첫 자리다', async () => {
    const user = userEvent.setup();
    mount();

    await screen.findByRole('group', { name: '사번 입력' });
    await press(user, '999999');
    await screen.findByText('등록되지 않았거나 재직 중이 아닌 사번입니다');

    await press(user, '9');

    expect(screen.getByLabelText('사번')).toHaveValue('9');
    expect(screen.queryByText('등록되지 않았거나 재직 중이 아닌 사번입니다')).toBeNull();

    await press(user, '00028');

    expect(await screen.findByText('작업자 1 · 900028')).toBeInTheDocument();
  });

  it('목록을 받지 못했으면 확인 자체를 막고 그 이유만 말한다', async () => {
    store.clear();
    const user = userEvent.setup();
    mount();

    expect(await screen.findByText('작업자 정보를 아직 불러오지 못했습니다')).toBeInTheDocument();

    await press(user, '900028');

    expect(screen.getByRole('button', { name: '확인' })).toBeDisabled();
    expect(screen.getAllByText('작업자 정보를 아직 불러오지 못했습니다')).toHaveLength(1);
    expect(
      screen.queryByText('등록되지 않았거나 재직 중이 아닌 사번입니다'),
    ).not.toBeInTheDocument();
  });

  it('사번 입력 화면에도 확인 뒤 화면에도 기기 등록 해제를 두지 않는다', async () => {
    const user = userEvent.setup();
    mount();

    await screen.findByRole('group', { name: '사번 입력' });
    expect(screen.queryByRole('button', { name: '기기 등록 해제' })).not.toBeInTheDocument();

    await signedIn(user);
    expect(screen.queryByRole('button', { name: '기기 등록 해제' })).not.toBeInTheDocument();
  });

  it('아무것도 안 눌렀으면 확인할 수 없다', async () => {
    mount();

    await screen.findByRole('group', { name: '사번 입력' });

    expect(screen.getByRole('button', { name: '확인' })).toBeDisabled();
  });

  it('「사용자 전환」을 누르면 다시 입력을 받는다', async () => {
    const user = userEvent.setup();
    mount();

    await screen.findByRole('group', { name: '사번 입력' });
    await press(user, '900028');
    await screen.findByText('작업자 1 · 900028');

    await user.click(screen.getByRole('button', { name: '사용자 전환' }));

    expect(await screen.findByRole('group', { name: '사번 입력' })).toBeInTheDocument();
    expect(screen.queryByText('작업자 1 · 900028')).not.toBeInTheDocument();
  });
  it('계약이 두는 길이까지 받는다', async () => {
    const user = userEvent.setup();
    const long = '1234567890'.repeat(3) + '12345';
    store.set(
      'worker-directory',
      JSON.stringify([...DIRECTORY, { workerNo: `${long}9`, workerName: '긴 사번' }]),
    );
    mount();

    await screen.findByRole('group', { name: '사번 입력' });

    await press(user, long);

    expect(screen.getByLabelText('사번')).toHaveValue(long);
  });
});

describe('등록이 서버에서 끊긴 기기', () => {
  it('토큰이 거절되면 사번 확인을 막고 새 QR 을 받으라고 한다', async () => {
    await rememberPlant(7);
    mountGated([probe(() => jsonResponse(denied, { status: 401 }))]);

    expect(await screen.findByText(EXPIRED)).toBeInTheDocument();
    expect(screen.getAllByText(EXPIRED)).toHaveLength(1);

    expect(screen.queryByRole('group', { name: '사번 입력' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '확인' })).not.toBeInTheDocument();
    expect(screen.queryByText('작업자 1 · 900028')).not.toBeInTheDocument();
  });

  it('만료된 기기의 기기 등록 해제는 확인 창을 거쳐 등록을 푼다', async () => {
    await rememberPlant(7);
    const user = userEvent.setup();
    mountGated([probe(() => jsonResponse(denied, { status: 401 }))]);

    await screen.findByText(EXPIRED);
    await user.click(screen.getByRole('button', { name: '기기 등록 해제' }));

    const dialog = within(await screen.findByRole('dialog'));
    expect(token.cleared).toBe(0);

    await user.click(await dialog.findByRole('button', { name: '등록 해제' }));

    await waitFor(() => {
      expect(token.cleared).toBe(1);
    });
  });

  it('들어온 뒤에 끊겼으면 교대로 사번을 바꿀 때 막는다', async () => {
    await rememberPlant(7);
    let dead = false;
    const user = userEvent.setup();
    mountGated([
      probe(() =>
        dead
          ? jsonResponse(denied, { status: 401 })
          : jsonResponse({ items: [], page: { page: 1, size: 1, total: 0 } }),
      ),
    ]);

    await signedIn(user);
    dead = true;
    await user.click(screen.getByRole('button', { name: '사용자 전환' }));

    expect(await screen.findByText(EXPIRED)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '확인' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '기기 등록 해제' })).toBeInTheDocument();
  });

  it('토큰이 살아 있으면 지금처럼 들어간다', async () => {
    await rememberPlant(7);
    const user = userEvent.setup();
    mountGated([probe(() => jsonResponse({ items: [], page: { page: 1, size: 1, total: 0 } }))]);

    await signedIn(user);

    expect(screen.queryByText(EXPIRED)).not.toBeInTheDocument();
  });

  it('다시 섰으면 앞서 보낸 확인의 답으로 막지 않는다', async () => {
    await rememberPlant(7);
    const queryClient = createTestQueryClient();
    const answers: ((response: Response) => void)[] = [];
    const fetch = createStubFetch([
      probe(
        () =>
          new Promise<Response>((resolve) => {
            answers.push(resolve);
          }),
      ),
    ]);
    const screenOf = () => (
      <MemoryRouter>
        <DeviceExpiredNotice />
        <WorkerSignInScreen />
      </MemoryRouter>
    );

    const first = renderWithProviders(screenOf(), { fetch, queryClient });
    await waitFor(() => {
      expect(answers).toHaveLength(1);
    });
    first.unmount();

    renderWithProviders(screenOf(), { fetch, queryClient });
    await waitFor(() => {
      expect(answers).toHaveLength(2);
    });

    answers[0]?.(jsonResponse(denied, { status: 401 }));
    answers[1]?.(jsonResponse({ items: [], page: { page: 1, size: 1, total: 0 } }));

    await screen.findByRole('group', { name: '사번 입력' });
    await waitFor(() => {
      expect(queryClient.getQueryData(['device-token-state'])).toBe('alive');
    });
    expect(screen.queryByText(EXPIRED)).not.toBeInTheDocument();
  });

  it('서버에 닿지 못하면 막지 않는다', async () => {
    await rememberPlant(7);
    const user = userEvent.setup();
    mountGated([probe(() => Promise.reject(new TypeError('Failed to fetch')))]);

    await signedIn(user);

    expect(screen.queryByText(EXPIRED)).not.toBeInTheDocument();
  });
});
