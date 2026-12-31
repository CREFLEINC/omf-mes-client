import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useWorkerSession } from '../patterns/worker-session';
import { createStubFetch, renderWithProviders } from '../test/api-harness';
import { appRoutes } from './index';

const keystore = vi.hoisted(() => ({ token: 'tok-1' as string | null }));

vi.mock('../patterns/device-token', () => ({
  readDeviceToken: () => Promise.resolve(keystore.token),
  writeDeviceToken: (value: string) => {
    keystore.token = value;
    return Promise.resolve();
  },
  clearDeviceToken: () => {
    keystore.token = null;
    return Promise.resolve();
  },
  currentDeviceToken: () => keystore.token,
}));

afterEach(() => {
  keystore.token = 'tok-1';
});

const AfterSignIn = ({ children }: { children: ReactNode }) => {
  const { worker, signIn } = useWorkerSession();
  useEffect(() => {
    signIn({ workerNo: '900001', workerName: '작업자 1' });
  }, [signIn]);

  return worker === null ? null : children;
};

const renderAt = (path: string, { signedIn = true } = {}) => {
  const routes = (
    <RouterProvider router={createMemoryRouter(appRoutes, { initialEntries: [path] })} />
  );

  return renderWithProviders(signedIn ? <AfterSignIn>{routes}</AfterSignIn> : routes, {
    fetch: createStubFetch([]),
  });
};

describe('모바일 라우트', () => {
  it('등록된 단말은 사번 확인으로 들어온다', async () => {
    renderAt('/', { signedIn: false });

    expect(await screen.findByRole('heading', { name: '사번 확인' })).toBeInTheDocument();
  });

  it('홈에서 바로 재고 조회로 갈 수 있다', async () => {
    const user = userEvent.setup();
    renderAt('/screens');

    await user.click(await screen.findByRole('link', { name: '재고 조회' }));

    expect(screen.getByRole('heading', { name: '재고 조회' })).toBeInTheDocument();
  });

  it('US2-8 · Q16 /wip-handover 주소는 홈으로 넘긴다', async () => {
    renderAt('/wip-handover');

    expect(await screen.findByRole('link', { name: '자재 입하' })).toBeInTheDocument();
  });

  it('전송 실패한 기록 화면이 선다', async () => {
    renderAt('/rejections');

    expect(await screen.findByText('전송 실패한 기록이 없습니다.')).toBeInTheDocument();
  });

  it('홈에 긴급 IQC 생략 요청 · 입하 오류 등록 · 재생재 등록이 없다', async () => {
    renderAt('/screens');

    expect(await screen.findByRole('link', { name: '자재 입하' })).toBeInTheDocument();
    for (const name of ['긴급 IQC 생략 요청', '입하 오류 등록', '재생재 등록']) {
      expect(screen.queryByRole('link', { name })).not.toBeInTheDocument();
    }
  });

  it('경로로 바로 들어와도 화면이 선다', async () => {
    renderAt('/stock-inquiry');

    expect(await screen.findByRole('heading', { name: '재고 조회' })).toBeInTheDocument();
  });

  it('등록되지 않은 단말은 어떤 화면에도 닿지 못한다', async () => {
    keystore.token = null;

    renderAt('/stock-inquiry');

    expect(await screen.findByText('이 기기는 아직 등록되지 않았습니다')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '재고 조회' })).not.toBeInTheDocument();
  });
});
