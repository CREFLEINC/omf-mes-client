import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const WORKER = { workerNo: '900028', workerName: 'Trương Mạnh Cường' };

const loadSession = async () => {
  vi.resetModules();

  return import('./worker-session');
};

const mountWith = (session: Awaited<ReturnType<typeof loadSession>>) => {
  const captured: { current: ReturnType<typeof session.useWorkerSession> | null } = {
    current: null,
  };
  const Probe = () => {
    captured.current = session.useWorkerSession();

    return <p>{captured.current.worker?.workerNo ?? '없음'}</p>;
  };

  const view = render(
    <session.WorkerSessionProvider>
      <Probe />
    </session.WorkerSessionProvider>,
  );

  return { captured, view };
};

afterEach(() => {
  sessionStorage.clear();
});

describe('worker-session 다시 읽기 너머 사번 넘기기', () => {
  it('넘겨 둔 사번은 다시 읽은 뒤 한 번 되살리고 지운다', async () => {
    const before = await loadSession();
    const { captured, view } = mountWith(before);
    act(() => {
      captured.current?.signIn(WORKER);
    });
    before.keepWorkerThroughReload();
    view.unmount();

    const after = await loadSession();
    mountWith(after);

    expect(screen.getByText('900028')).toBeTruthy();
    expect(after.takeWorkerFromReload()).toBeNull();
  });

  it('넘기지 않고 다시 읽으면 사번이 없다', async () => {
    const before = await loadSession();
    const { captured, view } = mountWith(before);
    act(() => {
      captured.current?.signIn(WORKER);
    });
    view.unmount();

    mountWith(await loadSession());

    expect(screen.getByText('없음')).toBeTruthy();
  });

  it('로그아웃한 뒤 넘기면 아무것도 되살리지 않는다', async () => {
    const before = await loadSession();
    const { captured, view } = mountWith(before);
    act(() => {
      captured.current?.signIn(WORKER);
    });
    before.keepWorkerThroughReload();
    act(() => {
      captured.current?.signOut();
    });
    before.keepWorkerThroughReload();
    view.unmount();

    mountWith(await loadSession());

    expect(screen.getByText('없음')).toBeTruthy();
  });

  it('깨진 값은 버린다', async () => {
    sessionStorage.setItem('omf-mes:worker-through-reload', '{"workerNo":1}');

    mountWith(await loadSession());

    expect(screen.getByText('없음')).toBeTruthy();
    expect(sessionStorage.getItem('omf-mes:worker-through-reload')).toBeNull();
  });
});
