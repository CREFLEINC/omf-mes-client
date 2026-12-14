import { messages } from '@omf-mes/i18n';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { fakeUpdater, installCancelled, sampleRelease } from '../../test/app-updater-fake';
import { plantToday } from '../plant-time';
import { UpdateBanner } from './update-banner';
import { AppUpdateContext, useAppUpdate } from './use-app-update';

const t = messages.appUpdate;

const store = vi.hoisted(() => new Map<string, string>());

vi.mock('../local-store', () => ({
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

const keystore = vi.hoisted(() => ({ token: 'tok-1' as string | null }));

vi.mock('../device-token', () => ({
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
  store.clear();
});

const RELEASE_PATH = '/app/mobile-releases/latest';

const UpdateHost = ({ children }: { children: ReactNode }) => (
  <AppUpdateContext value={useAppUpdate()}>{children}</AppUpdateContext>
);

const renderHome = (respond: () => Response) => {
  let asked = 0;

  renderWithProviders(
    <MemoryRouter initialEntries={['/screens']}>
      <UpdateHost>
        <UpdateBanner />
        <p>홈 메뉴</p>
      </UpdateHost>
    </MemoryRouter>,
    {
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname === RELEASE_PATH,
          respond: () => {
            asked += 1;
            return respond();
          },
        },
      ]),
      updater: fakeUpdater(),
    },
  );

  return { asked: () => asked };
};

describe('갱신 안내 띠', () => {
  it('404 면 안내 띠가 없다', async () => {
    const home = renderHome(() =>
      jsonResponse(
        { errors: [{ scope: 'screen', code: 'MOBILE_RELEASE_NOT_FOUND', message: '없음' }] },
        { status: 404 },
      ),
    );

    await screen.findByText('홈 메뉴');
    await waitFor(() => expect(home.asked()).toBeGreaterThan(0));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.queryByText(t.available)).not.toBeInTheDocument();
  });

  it('optional 이면 안내 띠를 보이고, 「나중에」를 누르면 사라지고 오늘 날짜를 저장한다', async () => {
    renderHome(() => jsonResponse(sampleRelease()));

    expect(await screen.findByText(t.available)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: t.update })).toBeEnabled());

    fireEvent.click(screen.getByRole('button', { name: t.later }));

    await waitFor(() => expect(screen.queryByText(t.available)).not.toBeInTheDocument());
    expect(store.get('app-update-snoozed-on')).toBe(plantToday());
    expect(screen.getByText('홈 메뉴')).toBeInTheDocument();
  });

  it('「업데이트」를 누르면 받아서 설치 화면을 연다', async () => {
    renderHome(() => jsonResponse(sampleRelease()));

    const update = await screen.findByRole('button', { name: t.update });
    await waitFor(() => expect(update).toBeEnabled());
    fireEvent.click(update);

    expect(await screen.findByText(t.installing)).toBeInTheDocument();
  });

  it('서버 500 이면 안내 띠가 없다', async () => {
    const home = renderHome(() => jsonResponse({}, { status: 500 }));

    await waitFor(() => expect(home.asked()).toBeGreaterThan(0));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.queryByText(t.available)).not.toBeInTheDocument();
    expect(screen.getByText('홈 메뉴')).toBeInTheDocument();
  });

  it('선택 갱신은 홈을 떠나면 설치를 열지 않는다', async () => {
    let finish: (value: { path: string }) => void = () => undefined;
    const updater = fakeUpdater({
      download: vi.fn(
        () =>
          new Promise<{ path: string }>((resolve) => {
            finish = resolve;
          }),
      ),
    });

    renderWithProviders(
      <MemoryRouter initialEntries={['/screens']}>
        <UpdateHost>
          <Routes>
            <Route
              path="/screens"
              element={
                <>
                  <UpdateBanner />
                  <Link to="/putaway">작업으로</Link>
                </>
              }
            />
            <Route path="/putaway" element={<p>작업 화면</p>} />
          </Routes>
        </UpdateHost>
      </MemoryRouter>,
      {
        fetch: createStubFetch([
          {
            match: (request) => new URL(request.url).pathname === RELEASE_PATH,
            respond: () => jsonResponse(sampleRelease()),
          },
        ]),
        updater,
      },
    );

    const update = await screen.findByRole('button', { name: t.update });
    await waitFor(() => expect(update).toBeEnabled());
    fireEvent.click(update);
    await waitFor(() => expect(updater.download).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('link', { name: '작업으로' }));
    await screen.findByText('작업 화면');
    await act(async () => {
      finish({ path: '/cache/update.apk' });
      await new Promise((resolve) => setTimeout(resolve, 30));
    });

    expect(updater.canInstall).not.toHaveBeenCalled();
    expect(updater.install).not.toHaveBeenCalled();
  });

  it('설치 직전에 홈을 떠나면 선택 갱신을 설치하지 않는다', async () => {
    let register: () => void = () => undefined;
    const native = vi.fn();
    const updater = fakeUpdater({
      install: vi.fn(async (_path: string, _onStatus: unknown, proceed?: () => boolean) => {
        await new Promise<void>((resolve) => {
          register = resolve;
        });
        if (proceed !== undefined && !proceed()) throw installCancelled();
        native();
      }),
    });

    renderWithProviders(
      <MemoryRouter initialEntries={['/screens']}>
        <UpdateHost>
          <Routes>
            <Route
              path="/screens"
              element={
                <>
                  <UpdateBanner />
                  <Link to="/putaway">작업으로</Link>
                </>
              }
            />
            <Route path="/putaway" element={<p>작업 화면</p>} />
          </Routes>
        </UpdateHost>
      </MemoryRouter>,
      {
        fetch: createStubFetch([
          {
            match: (request) => new URL(request.url).pathname === RELEASE_PATH,
            respond: () => jsonResponse(sampleRelease()),
          },
        ]),
        updater,
      },
    );

    const update = await screen.findByRole('button', { name: t.update });
    await waitFor(() => expect(update).toBeEnabled());
    fireEvent.click(update);
    await waitFor(() => expect(updater.install).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('link', { name: '작업으로' }));
    await screen.findByText('작업 화면');
    await act(async () => {
      register();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });

    expect(native).not.toHaveBeenCalled();
  });
});
