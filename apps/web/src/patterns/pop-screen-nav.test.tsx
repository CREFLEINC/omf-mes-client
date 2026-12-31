import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../test/api-harness';
import { PopIdentityProvider, UNKNOWN_POP_IDENTITY } from './pop-identity';
import { PopScreenNav } from './pop-screen-nav';

type TerminalWorkCounts = components['schemas']['TerminalWorkCounts'];

const nav = messages.popChrome.nav;
const remaining = messages.popChrome.remaining;
const header = messages.popChrome.header;

const SESSION = {
  userId: 1001,
  loginId: 'pop.terminal',
  userName: '합성 단말',
  scopes: [{ businessUnitId: 1001 }],
  permissions: ['P-01-01', 'P-02-01', 'P-02-03', 'P-04-03', 'P-04-06', 'P-04-07'],
};

const COUNTS: TerminalWorkCounts = {
  workStart: 3,
  emergencyWorkOrder: 1,
  reworkResult: 0,
  oqcInspection: 12,
};

const Here = () => {
  const { pathname, search } = useLocation();
  return <p>지금: {`${pathname}${search}`}</p>;
};

const setup = (
  options: {
    session?: unknown;
    sessionStatus?: number;
    counts?: TerminalWorkCounts | 'fail';
    workerNo?: string | null;
    route?: string;
    plantId?: number | null;
    warehouseId?: number | null;
    extra?: Parameters<typeof createStubFetch>[0];
    onLogin?: () => void;
  } = {},
) => {
  const counted: Request[] = [];
  renderWithProviders(
    <PopIdentityProvider
      value={{
        ...UNKNOWN_POP_IDENTITY,
        workerNo: options.workerNo === undefined ? '2048' : options.workerNo,
        plantId: options.plantId ?? null,
        warehouseId: options.warehouseId ?? null,
      }}
    >
      <PopScreenNav terminalCode="POP-OA-01" onLogin={options.onLogin} />
      <Here />
    </PopIdentityProvider>,
    {
      fetch: createStubFetch([
        ...(options.extra ?? []),
        {
          match: (request) => request.url.endsWith('/app/sessions/current'),
          respond: () =>
            jsonResponse(options.session ?? SESSION, { status: options.sessionStatus ?? 200 }),
        },
        {
          match: (request) => new URL(request.url).pathname === '/production/work-orders/7801',
          respond: () =>
            jsonResponse({
              workOrderId: 7801,
              workOrderNo: 'WO-SYN-7801',
              itemCode: 'SYN-CASE',
              itemName: '합성 케이스',
              processName: '합성 사출',
              workOrderTypeCode: 'EMERGENCY',
            }),
        },
        {
          match: (request) => new URL(request.url).pathname === '/production/work-orders/7803',
          respond: () => jsonResponse({ message: '단말 인증 범위 밖입니다.' }, { status: 401 }),
        },
        {
          match: (request) => new URL(request.url).pathname === '/production/work-orders/7802',
          respond: () =>
            jsonResponse({ workOrderId: 7802, workOrderNo: 'WO-SYN-7802', statusCode: 'CLOSED' }),
        },
        {
          match: (request) => new URL(request.url).pathname === '/app/terminal-work-counts',
          respond: (request) => {
            counted.push(request);
            return options.counts === 'fail'
              ? jsonResponse({ message: '' }, { status: 503 })
              : jsonResponse(options.counts ?? COUNTS);
          },
        },
      ]),
      route: options.route ?? '/pop/material-input',
    },
  );
  return { counted };
};

const groupsNav = () => screen.getByRole('navigation', { name: nav.groupsLabel });

const groupButton = (name: string) =>
  within(groupsNav()).getByRole('button', { name: new RegExp(`^${name}`, 'u') });

afterEach(() => {
  vi.useRealTimers();
});

describe('PopScreenNav — 공통 이동 메뉴(#291)', () => {
  it('창고가 지정된 단말에는 생산 묶음을 보이지 않는다', async () => {
    setup({ warehouseId: 41, route: '/pop/home' });

    await waitFor(() => expect(groupButton(nav.groups.warehouse)).toBeInTheDocument());
    expect(
      within(groupsNav()).queryByRole('button', {
        name: new RegExp(`^${nav.groups.production}`, 'u'),
      }),
    ).toBeNull();
    expect(groupButton(nav.groups.shipping)).toBeInTheDocument();
  });

  it('맨 위 줄에 단말·사번 버튼이 서고, 사번을 누르면 사번을 지우고 홈에서 사번 입력 창을 연다', async () => {
    const user = userEvent.setup();
    const onLogin = vi.fn();
    setup({ onLogin });

    const terminalChip = screen.getByTitle(header.terminalLabel('POP-OA-01'));
    expect(terminalChip).toHaveTextContent(header.terminalLabel('POP-OA-01'));
    expect(terminalChip.querySelector('.pop-nav-top__chip-value')).toHaveTextContent('POP-OA-01');
    expect(terminalChip.querySelector('.pop-nav-top__chip-label')).toHaveTextContent(
      header.terminalLabel('').trim(),
    );
    expect(terminalChip).toHaveAttribute('title', header.terminalLabel('POP-OA-01'));
    expect(screen.getByText(header.workerLabel('2048', null))).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: new RegExp(`^${messages.popChrome.userSwitch}`, 'u') }),
    );
    expect(screen.getByText('지금: /pop/home')).toBeInTheDocument();
    expect(onLogin).toHaveBeenCalledOnce();
  });

  it('배지 창고 화면 탭에 대기 건수가 붙고 묶음 수는 탭 합이며, 남은 작업 창 수는 그대로다 — 박스 라벨은 이미 만든 미출력 수(피처 014 D-9)', async () => {
    const user = userEvent.setup();
    const asked: string[] = [];
    const path = (request: Request) => new URL(request.url).pathname;
    setup({
      plantId: 2,
      session: { ...SESSION, permissions: [...SESSION.permissions, 'P-01-02'] },
      extra: [
        {
          match: (request) => path(request) === '/logistics/material-lot-pairs',
          respond: (request) => {
            asked.push(request.url);
            return jsonResponse({
              items: [],
              page: { page: 1, size: 1, total: 132 },
              summary: { unprintedCount: 26 },
            });
          },
        },
        {
          match: (request) => path(request) === '/logistics/print-labels',
          respond: (request) => {
            asked.push(request.url);
            return jsonResponse({
              items: [],
              page: { page: 1, size: 1, total: 3 },
              kindCounts: { split: 1, bundle: 0, cart: 2, direct: 5 },
              otherStateTotal: null,
            });
          },
        },
        {
          match: (request) => path(request) === '/logistics/shipments',
          respond: (request) => {
            asked.push(request.url);
            return jsonResponse({ items: [], page: { page: 1, size: 1, total: 2 } });
          },
        },
      ],
    });

    expect(
      await within(groupsNav()).findByRole('button', { name: nav.groupCount('창고', 29) }),
    ).toBeInTheDocument();
    expect(asked.some((url) => url.includes('plantId=2'))).toBe(true);
    expect(asked.some((url) => url.includes('labelState=UNPRINTED'))).toBe(true);
    expect(
      asked.some((url) => url.includes('/logistics/material-lot-pairs') && url.includes('size=1')),
    ).toBe(true);

    await user.click(groupButton('창고'));
    const tabs = within(screen.getByRole('navigation', { name: nav.screensLabel('창고') }));
    expect(
      tabs.getByRole('button', { name: remaining.count('박스 라벨', 26) }),
    ).toBeInTheDocument();
    expect(tabs.getByRole('button', { name: remaining.count('출고 라벨', 3) })).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: remaining.buttonLabel(15) }),
    ).toBeInTheDocument();
  });

  it('사번이 없으면 묶음 · 남은 작업을 잠그고, 사번 칩은 [로그인]으로 눌린다', async () => {
    const user = userEvent.setup();
    const onLogin = vi.fn();
    setup({ route: '/pop/home', workerNo: null, onLogin });

    await waitFor(() => {
      expect(within(groupsNav()).getAllByRole('button').length).toBeGreaterThan(1);
    });
    const groups = within(groupsNav())
      .getAllByRole('button')
      .filter((button) => button.textContent !== nav.home);
    expect(groups.length).toBeGreaterThan(0);
    for (const button of groups) expect(button).toBeDisabled();
    expect(screen.getByRole('button', { name: remaining.buttonLabel(0) })).toBeDisabled();
    const login = screen.getByRole('button', {
      name: new RegExp(`^${messages.popChrome.login}`, 'u'),
    });
    expect(login).toBeEnabled();
    expect(login).toHaveClass('pop-nav-top__login');
    expect(login).toHaveTextContent(header.workerUnset);
    expect(login).toHaveTextContent(messages.popChrome.login);
    await user.click(login);
    expect(onLogin).toHaveBeenCalledOnce();
    expect(screen.getByText('지금: /pop/home')).toBeInTheDocument();
  });
});
