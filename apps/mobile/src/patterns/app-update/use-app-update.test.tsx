import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  createTestQueryClient,
  jsonResponse,
  renderWithProviders,
} from '../../test/api-harness';
import { fakeUpdater, sampleRelease } from '../../test/app-updater-fake';
import { deviceTokenKey } from '../load-failure';
import { plantToday } from '../plant-time';
import { useAppUpdate } from './use-app-update';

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

const keystore = vi.hoisted(() => ({ token: null as string | null }));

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
  keystore.token = null;
  store.clear();
});

const RELEASE_PATH = '/app/mobile-releases/latest';

const Probe = () => {
  const { decision, snooze, recheck } = useAppUpdate();

  return (
    <>
      <p data-testid="decision">
        {decision.kind}
        {decision.kind === 'optional' && decision.snoozed ? ' snoozed' : ''}
      </p>
      <button type="button" onClick={() => void snooze()}>
        미루기
      </button>
      <button type="button" onClick={() => void recheck()}>
        다시 확인
      </button>
      <Link to="/screens">홈</Link>
      <Link to="/putaway">작업</Link>
    </>
  );
};

const releaseRoute = (respond: () => Response | Promise<Response>, calls: string[]) => ({
  match: (request: Request) => new URL(request.url).pathname === RELEASE_PATH,
  respond: () => {
    calls.push(RELEASE_PATH);
    return respond();
  },
});

const renderProbe = (
  respond: () => Response | Promise<Response>,
  options: { path?: string; updater?: ReturnType<typeof fakeUpdater>; expired?: boolean } = {},
) => {
  const calls: string[] = [];
  const queryClient = createTestQueryClient();
  if (options.expired === true) queryClient.setQueryData(deviceTokenKey, 'dead');

  renderWithProviders(
    <MemoryRouter initialEntries={[options.path ?? '/screens']}>
      <Routes>
        <Route path="*" element={<Probe />} />
      </Routes>
    </MemoryRouter>,
    {
      fetch: createStubFetch([releaseRoute(respond, calls)]),
      queryClient,
      updater: options.updater ?? fakeUpdater(),
    },
  );

  return { calls };
};

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

describe('무선 갱신 확인', () => {
  it('미등록 · 만료 · 웹이면 서버에 묻지 않는다', async () => {
    const found = () => jsonResponse(sampleRelease());

    const unregistered = renderProbe(found);
    await settle();
    expect(unregistered.calls).toEqual([]);

    keystore.token = 'tok-1';
    const expired = renderProbe(found, { expired: true });
    await settle();
    expect(expired.calls).toEqual([]);

    const web = renderProbe(found, {
      updater: fakeUpdater({ currentVersionCode: () => Promise.resolve(null) }),
    });
    await settle();
    expect(web.calls).toEqual([]);
    for (const each of screen.getAllByTestId('decision')) expect(each).toHaveTextContent('none');
  });

  it('등록된 네이티브 기기면 묻고, 새 버전이면 optional 이다', async () => {
    keystore.token = 'tok-1';
    const { calls } = renderProbe(() => jsonResponse(sampleRelease()));

    await waitFor(() => expect(screen.getByTestId('decision')).toHaveTextContent('optional'));
    expect(calls.length).toBeGreaterThan(0);
  });

  it('404 면 none, 그 밖의 오류면 check-failed 다', async () => {
    keystore.token = 'tok-1';
    renderProbe(() =>
      jsonResponse(
        { errors: [{ scope: 'screen', code: 'MOBILE_RELEASE_NOT_FOUND', message: '없음' }] },
        { status: 404 },
      ),
    );
    await settle();
    expect(screen.getByTestId('decision')).toHaveTextContent('none');
  });

  it('서버가 500 이거나 닿지 않으면 check-failed 다', async () => {
    keystore.token = 'tok-1';
    renderProbe(() => jsonResponse({}, { status: 500 }));
    await waitFor(() => expect(screen.getByTestId('decision')).toHaveTextContent('check-failed'));
  });

  it('연결이 끊겨도 check-failed 다', async () => {
    keystore.token = 'tok-1';
    renderProbe(() => Promise.reject(new TypeError('Failed to fetch')));
    await waitFor(() => expect(screen.getByTestId('decision')).toHaveTextContent('check-failed'));
  });

  it('서버가 이상한 본문을 주면 확인 실패로 본다', async () => {
    keystore.token = 'tok-1';
    renderProbe(() => jsonResponse(null));
    await waitFor(() => expect(screen.getByTestId('decision')).toHaveTextContent('check-failed'));
  });

  it('versionCode 가 없는 본문도 확인 실패로 본다', async () => {
    keystore.token = 'tok-1';
    renderProbe(() => jsonResponse({ versionName: '1.0.1' }));
    await waitFor(() => expect(screen.getByTestId('decision')).toHaveTextContent('check-failed'));
  });

  it('해시가 64자리가 아니면 확인 실패로 본다', async () => {
    keystore.token = 'tok-1';
    renderProbe(() => jsonResponse(sampleRelease({ sha256: '' })));
    await waitFor(() => expect(screen.getByTestId('decision')).toHaveTextContent('check-failed'));
  });

  it.each([
    ['대문자 해시', { sha256: 'A'.repeat(64) }],
    ['음수 versionCode', { versionCode: -1 }],
    ['크기 0', { sizeBytes: 0 }],
    ['소수 크기', { sizeBytes: 1.5 }],
    ['숫자 versionName', { versionName: 1 }],
    ['publishedAt 없음', { publishedAt: undefined }],
    ['required 가 문자열', { required: 'yes' }],
  ])('%s 면 확인 실패로 본다', async (_name, over) => {
    keystore.token = 'tok-1';
    renderProbe(() => jsonResponse({ ...sampleRelease(), ...over }));
    await waitFor(() => expect(screen.getByTestId('decision')).toHaveTextContent('check-failed'));
  });

  it('빈 versionName 도 받아들인다', async () => {
    keystore.token = 'tok-1';
    renderProbe(() => jsonResponse(sampleRelease({ versionName: '' })));
    await waitFor(() => expect(screen.getByTestId('decision')).toHaveTextContent('optional'));
  });

  it('공장 자정이 지나면 미루기가 풀린다', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    try {
      vi.setSystemTime(new Date('2026-12-14T16:59:30Z'));
      keystore.token = 'tok-1';
      store.set('app-update-snoozed-on', '2026-12-14');
      renderProbe(() => jsonResponse(sampleRelease()), { path: '/putaway' });

      await waitFor(() =>
        expect(screen.getByTestId('decision')).toHaveTextContent('optional snoozed'),
      );

      act(() => {
        vi.advanceTimersByTime(60_000);
      });

      await waitFor(() => expect(screen.getByTestId('decision')).toHaveTextContent(/^optional$/));
    } finally {
      vi.useRealTimers();
    }
  });

  it('미루면 공장 날짜를 저장하고 그날은 snoozed 다', async () => {
    keystore.token = 'tok-1';
    renderProbe(() => jsonResponse(sampleRelease()));
    await waitFor(() => expect(screen.getByTestId('decision')).toHaveTextContent('optional'));

    fireEvent.click(screen.getByRole('button', { name: '미루기' }));

    await waitFor(() =>
      expect(screen.getByTestId('decision')).toHaveTextContent('optional snoozed'),
    );
    expect(store.get('app-update-snoozed-on')).toBe(plantToday());
  });

  it('저장된 미룬 날짜가 오늘이면 처음부터 snoozed 다', async () => {
    keystore.token = 'tok-1';
    store.set('app-update-snoozed-on', plantToday());
    renderProbe(() => jsonResponse(sampleRelease()));

    await waitFor(() =>
      expect(screen.getByTestId('decision')).toHaveTextContent('optional snoozed'),
    );
  });

  it('다시 확인하면 서버에 묻고, 새 판이면 오늘 미룬 안내를 다시 띄운다(#2604)', async () => {
    keystore.token = 'tok-1';
    store.set('app-update-snoozed-on', plantToday());
    const { calls } = renderProbe(() => jsonResponse(sampleRelease()), { path: '/putaway' });
    await waitFor(() =>
      expect(screen.getByTestId('decision')).toHaveTextContent('optional snoozed'),
    );
    const before = calls.length;

    fireEvent.click(screen.getByRole('button', { name: '다시 확인' }));

    await waitFor(() => expect(screen.getByTestId('decision')).toHaveTextContent(/^optional$/));
    expect(calls.length).toBeGreaterThan(before);
    expect(store.has('app-update-snoozed-on')).toBe(false);
  });

  it('다시 확인해도 새 판이 없으면 미룬 기록을 그대로 둔다', async () => {
    keystore.token = 'tok-1';
    store.set('app-update-snoozed-on', plantToday());
    const { calls } = renderProbe(() => jsonResponse(sampleRelease({ versionCode: 1 })), {
      path: '/putaway',
    });
    await waitFor(() => expect(screen.getByTestId('decision')).toHaveTextContent('none'));
    const before = calls.length;

    fireEvent.click(screen.getByRole('button', { name: '다시 확인' }));

    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
    await settle();
    expect(store.get('app-update-snoozed-on')).toBe(plantToday());
  });

  it('홈에 들어올 때 다시 묻는다', async () => {
    keystore.token = 'tok-1';
    const { calls } = renderProbe(() => jsonResponse(sampleRelease()), { path: '/putaway' });
    await waitFor(() => expect(calls).toHaveLength(1));

    fireEvent.click(screen.getByRole('link', { name: '홈' }));

    await waitFor(() => expect(calls).toHaveLength(2));
  });
});
