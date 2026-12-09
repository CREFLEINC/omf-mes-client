import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, Outlet, RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PopCrash, PopScreenError } from './pop-screen-error';

const t = messages.popChrome.screenError;

/** 처음 그릴 때만 멈추는 화면 — [다시 시도]로 다시 들어오면 그려진다. */
let shouldFail = true;
const Flaky = () => {
  if (shouldFail) throw new Error('그리다 멈춤');
  return <p>작업지시 목록</p>;
};

const Menu = () => (
  <div>
    <nav>
      <Link to="/pop/other">다른 화면</Link>
    </nav>
    <Outlet />
  </div>
);

const renderAt = (path: string, menu = <Menu />) =>
  render(
    <RouterProvider
      router={createMemoryRouter(
        [
          {
            element: menu,
            errorElement: <PopCrash />,
            children: [
              {
                errorElement: <PopScreenError />,
                children: [
                  { path: '/pop/home', element: <p>홈 화면</p> },
                  { path: '/pop/work-start', element: <Flaky /> },
                  { path: '/pop/other', element: <p>다른 화면 본문</p> },
                ],
              },
            ],
          },
        ],
        { initialEntries: [path] },
      )}
    />,
  );

describe('POP 화면 오류 안내', () => {
  beforeEach(() => {
    shouldFail = true;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('화면이 멈춰도 메뉴는 남고, 화면 자리에 안내와 단추가 선다', async () => {
    renderAt('/pop/work-start');

    expect(await screen.findByText(t.title)).toBeTruthy();
    expect(screen.getByText('다른 화면')).toBeTruthy();
    expect(screen.getByRole('button', { name: t.retry })).toBeTruthy();
    expect(screen.getByRole('button', { name: t.home })).toBeTruthy();
  });

  it('[다시 시도]는 같은 화면을 새로 그린다', async () => {
    const user = userEvent.setup();
    renderAt('/pop/work-start');
    await screen.findByText(t.title);

    shouldFail = false;
    await user.click(screen.getByRole('button', { name: t.retry }));

    expect(await screen.findByText('작업지시 목록')).toBeTruthy();
    expect(screen.queryByText(t.title)).toBeNull();
  });

  it('[홈으로]로 빠져나갈 수 있다', async () => {
    const user = userEvent.setup();
    renderAt('/pop/work-start');
    await screen.findByText(t.title);

    await user.click(screen.getByRole('button', { name: t.home }));
    expect(await screen.findByText('홈 화면')).toBeTruthy();
  });

  it('메뉴의 다른 탭을 누르면 그 화면으로 넘어간다', async () => {
    const user = userEvent.setup();
    renderAt('/pop/work-start');
    await screen.findByText(t.title);

    await user.click(screen.getByText('다른 화면'));
    expect(await screen.findByText('다른 화면 본문')).toBeTruthy();
  });

  it('메뉴까지 멈추면 화면 전체에 안내와 [다시 시작]이 선다', async () => {
    const Broken = () => {
      throw new Error('메뉴가 멈춤');
    };
    renderAt('/pop/home', <Broken />);

    expect(await screen.findByText(t.title)).toBeTruthy();
    expect(screen.getByRole('button', { name: t.restart })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.home })).toBeNull();
  });
});
