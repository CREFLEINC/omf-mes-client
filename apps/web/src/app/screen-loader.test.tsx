import { act, render, screen as page } from '@testing-library/react';
import { Component, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ScreenLoadError, prefetchScreens, screen } from './screen-loader';

const Screen = () => <p>화면</p>;
const loaded = { Screen };

type Load = () => Promise<typeof loaded>;

class Catch extends Component<
  { children: ReactNode; onError: (error: unknown) => void },
  { hasFailed: boolean }
> {
  override state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  override componentDidCatch(error: unknown) {
    this.props.onError(error);
  }

  override render() {
    return this.state.hasFailed ? null : this.props.children;
  }
}

const serverAnswers = (answer: () => Promise<Response>): void => {
  vi.stubGlobal('fetch', vi.fn(answer));
};

describe('화면 코드 불러오기', () => {
  let reload: ReturnType<typeof vi.fn<() => void>>;
  let onError: ReturnType<typeof vi.fn<(error: unknown) => void>>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    window.sessionStorage.clear();
    reload = vi.fn<() => void>();
    onError = vi.fn<(error: unknown) => void>();
    vi.stubGlobal('location', { href: 'http://localhost/dashboard', reload });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const open = async (load: Load): Promise<void> => {
    const route = await screen(load, (module) => <module.Screen />)();

    render(<Catch onError={onError}>{route.element}</Catch>);
    await act(() => vi.advanceTimersByTimeAsync(2_000));
  };

  it('바로 받으면 한 번만 받는다', async () => {
    const load = vi.fn<Load>().mockResolvedValue(loaded);

    await open(load);

    expect(page.getByText('화면')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('처음에 못 받아도 화면 자리에서 다시 받아 보여 준다', async () => {
    const load = vi
      .fn<Load>()
      .mockRejectedValueOnce(new Error('끊김'))
      .mockRejectedValueOnce(new Error('끊김'))
      .mockResolvedValue(loaded);
    serverAnswers(() => Promise.resolve(new Response('', { status: 200 })));

    await open(load);

    expect(page.getByText('화면')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(3);
    expect(reload).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it('서버가 응답하는데도 못 받으면 페이지를 한 번 새로 읽고, 직후에 또 못 받으면 오류로 끝낸다', async () => {
    const load = vi.fn<Load>().mockRejectedValue(new Error('없는 파일'));
    serverAnswers(() => Promise.resolve(new Response('', { status: 200 })));

    await open(load);

    expect(reload).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();

    await open(load);

    expect(reload).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledExactlyOnceWith(expect.any(ScreenLoadError));
  });

  it('서버가 응답하지 않으면 새로 읽지 않고 오류로 끝낸다', async () => {
    const load = vi.fn<Load>().mockRejectedValue(new Error('끊김'));
    serverAnswers(() => Promise.reject(new TypeError('Failed to fetch')));

    await open(load);

    expect(onError).toHaveBeenCalledExactlyOnceWith(expect.any(ScreenLoadError));
    expect(reload).not.toHaveBeenCalled();
  });

  it('쉬는 시간에 화면을 미리 받고 못 받은 화면만 나중에 다시 받는다', async () => {
    const first = vi.fn<Load>().mockResolvedValue(loaded);
    const second = vi.fn<Load>().mockRejectedValueOnce(new Error('끊김')).mockResolvedValue(loaded);
    screen(first, (module) => <module.Screen />);
    screen(second, (module) => <module.Screen />);

    prefetchScreens();
    await vi.advanceTimersByTimeAsync(2_000);

    expect(first).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(20_000);

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(60_000);

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);
  });
});
