import { createApiClient } from '@omf-mes/api-client';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { ApiClientProvider } from '../patterns/api-context';
import { AppUpdaterProvider } from '../patterns/app-update/native';
import { ApiRequestError } from '../patterns/request';
import { createTestQueryClient } from '../test/api-harness';
import { fakeUpdater } from '../test/app-updater-fake';
import { OutboxProvider, useOutbox, type OutboxTransport } from '../patterns/outbox';
import { TaskDraftProvider, useTaskDraft } from '../patterns/task-draft';
import { WorkerSessionProvider } from '../patterns/worker-session';
import { appRoutes } from '../routes';
import { hiddenScreens, homeAreas, parentScreenOf, screenOf } from './home-menu';
import { HomeAreaScreen, ShellHome } from './shell-home';

const NOT_LISTED = new Set([
  'screens',
  'screens/:area',
  'outbox',
  'rejections',
  'settings',
  'wip-handover',
  ...hiddenScreens.map((hidden) => hidden.to.slice(1)),
]);

const routedPaths = (): string[] =>
  (appRoutes[0]?.children ?? [])
    .map((child) => ('path' in child ? child.path : undefined))
    .filter((path): path is string => path !== undefined && !NOT_LISTED.has(path));

const linkedPaths = (): string[] =>
  screen
    .getAllByRole('link')
    .map((link) => link.getAttribute('href'))
    .filter((href): href is string => href !== null);

const Shell = ({
  children,
  path = '/screens',
  send = () => Promise.resolve(),
}: {
  children: ReactNode;
  path?: string;
  send?: OutboxTransport;
}) => (
  <QueryClientProvider client={createTestQueryClient()}>
    <ApiClientProvider
      client={createApiClient({
        baseUrl: 'http://api.test',
        fetch: () => Promise.reject(new Error('이 시험은 서버를 부르지 않는다')),
      })}
    >
      <MemoryRouter initialEntries={[path]}>
        <OutboxProvider send={send}>
          <WorkerSessionProvider>
            <TaskDraftProvider>{children}</TaskDraftProvider>
          </WorkerSessionProvider>
        </OutboxProvider>
      </MemoryRouter>
    </ApiClientProvider>
  </QueryClientProvider>
);

const HomeRoutes = () => (
  <Routes>
    <Route path="/screens" element={<ShellHome />} />
    <Route path="/screens/:area" element={<HomeAreaScreen />} />
    <Route path="*" element={<p>작업 화면</p>} />
  </Routes>
);

const DraftingScreen = () => {
  const [, setDraft] = useTaskDraft(
    'inbound-receipt',
    { lotNo: '' },
    {
      to: '/inbound-receipt',
      title: '입하 등록',
      summarize: (draft) => (draft.lotNo === '' ? null : `LOT ${draft.lotNo}`),
    },
  );

  return (
    <button
      type="button"
      onClick={() => {
        setDraft({ lotNo: 'ABC-123|0107' });
      }}
    >
      적다가 나가기
    </button>
  );
};

const EnqueueScreen = () => {
  const { enqueue } = useOutbox();

  return (
    <button
      type="button"
      onClick={() => {
        void enqueue({
          label: '입하 등록',
          idempotencyKey: 'k-1',
          method: 'POST',
          path: '/inbound/receipts',
          body: {},
          occurredAt: '2026-09-01T00:00:00.000Z',
          confirmation: 'immediate',
        });
      }}
    >
      담기
    </button>
  );
};

beforeEach(() => {
  localStorage.clear();
});

describe('작업 목록', () => {
  it('라우트에 있는 작업 화면이 모두 어느 업무엔가 걸려 있다', () => {
    const linked = new Set<string>();

    for (const area of homeAreas) {
      const { unmount } = render(
        <Shell path={`/screens/${area.id}`}>
          <HomeRoutes />
        </Shell>,
      );
      linkedPaths().forEach((href) => linked.add(href));
      unmount();
    }

    const missing = routedPaths().filter((path) => !linked.has(`/${path}`));

    expect(missing).toEqual([]);
  });

  it('창고 작업 목록에서 생산창고 입고를 열 수 있다', () => {
    render(
      <Shell path="/screens/warehouse">
        <HomeRoutes />
      </Shell>,
    );
    expect(screen.getByRole('link', { name: '생산창고 입고' })).toHaveAttribute(
      'href',
      '/shopfloor-receipt',
    );
  });

  it('입하 오류 등록과 재생재 등록 등 숨긴 작업은 목록에 없다', () => {
    const hidden = [
      '/inbound-variance',
      '/recycle-entry',
      '/repair-roundtrip',
      '/equipment-inspection',
      '/equipment-failure',
    ];
    render(
      <Shell path="/screens/inbound">
        <HomeRoutes />
      </Shell>,
    );

    expect(linkedPaths()).toEqual(expect.arrayContaining(['/inbound-receipt', '/inbound-close']));
    for (const path of hidden) {
      expect(linkedPaths()).not.toContain(path);
      expect(screenOf(path)).toBeUndefined();
    }
    expect(hiddenScreens.map((each) => each.to)).toEqual(expect.arrayContaining(hidden));
  });

  it('US2-8 공정 인계(WIP 공정 이동)는 어느 목록 · 감춘 목록에도 없다(피처 016)', () => {
    for (const area of homeAreas) {
      const { unmount } = render(
        <Shell path={`/screens/${area.id}`}>
          <HomeRoutes />
        </Shell>,
      );
      expect(linkedPaths()).not.toContain('/wip-handover');
      unmount();
    }
    expect(screenOf('/wip-handover')).toBeUndefined();
    expect(hiddenScreens.map((each) => each.to)).not.toContain('/wip-handover');
  });

  it('걸린 곳이 모두 라우트에 있다', () => {
    const routed = new Set(routedPaths().map((path) => `/${path}`));

    for (const area of homeAreas) {
      const { unmount } = render(
        <Shell path={`/screens/${area.id}`}>
          <HomeRoutes />
        </Shell>,
      );
      const dangling = linkedPaths().filter((href) => !routed.has(href));
      expect(dangling).toEqual([]);
      unmount();
    }
  });

  it('홈 화면 아래에 앱 버전을 보인다', async () => {
    render(
      <AppUpdaterProvider
        updater={fakeUpdater({ currentVersionName: () => Promise.resolve('1.0.3') })}
      >
        <Shell>
          <HomeRoutes />
        </Shell>
      </AppUpdaterProvider>,
    );

    const version = await screen.findByText('버전 1.0.3');
    expect(screen.getByRole('navigation', { name: '화면 목록' }).lastElementChild).toBe(version);
  });

  it('버전을 읽지 못하면 아무것도 보이지 않는다', async () => {
    render(
      <AppUpdaterProvider
        updater={fakeUpdater({
          currentVersionName: () => Promise.reject(new Error('no plugin')),
        })}
      >
        <Shell>
          <HomeRoutes />
        </Shell>
      </AppUpdaterProvider>,
    );

    expect(await screen.findByRole('navigation', { name: '화면 목록' })).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText(/^버전/)).not.toBeInTheDocument();
  });

  it('첫 화면에는 세 업무만 선다', () => {
    render(
      <Shell>
        <HomeRoutes />
      </Shell>,
    );

    const areas = screen.getByRole('heading', { name: '업무' }).parentElement!;

    expect(
      within(areas)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/screens/inbound', '/screens/warehouse', '/screens/shipping']);
    expect(screen.getByRole('link', { name: /^창고/ })).toHaveTextContent('화면 11개');
  });

  it('업무를 누르면 그 업무의 작업들이 선다', async () => {
    const user = userEvent.setup();
    render(
      <Shell>
        <HomeRoutes />
      </Shell>,
    );

    await user.click(screen.getByRole('link', { name: /^창고/ }));

    const list = screen.getByRole('navigation', { name: '창고' });
    expect(within(list).getByRole('link', { name: /^적치$/ })).toHaveAttribute('href', '/putaway');
    expect(within(list).getAllByRole('link')).toHaveLength(11);
  });

  it('창고 업무에 「위치 이동」이 「재고 이동」 바로 다음에 나타난다', async () => {
    const user = userEvent.setup();
    render(
      <Shell>
        <HomeRoutes />
      </Shell>,
    );

    await user.click(screen.getByRole('link', { name: /^창고/ }));

    const hrefs = within(screen.getByRole('navigation', { name: '창고' }))
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
    expect(hrefs.indexOf('/location-move')).toBe(hrefs.indexOf('/stock-transfer') + 1);
    expect(screen.getByRole('link', { name: /^위치 이동/ })).toHaveAttribute(
      'href',
      '/location-move',
    );
  });

  it('FR-003 · D-6 · US2-1 창고 업무에 「반납 입고」 · 「적치 기록」이 적치 다음에 차례로 나타난다', async () => {
    const user = userEvent.setup();
    render(
      <Shell>
        <HomeRoutes />
      </Shell>,
    );

    await user.click(screen.getByRole('link', { name: /^창고/ }));

    const hrefs = within(screen.getByRole('navigation', { name: '창고' }))
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
    expect(hrefs.indexOf('/material-return')).toBe(hrefs.indexOf('/putaway') + 1);
    expect(hrefs.indexOf('/putaway-history')).toBe(hrefs.indexOf('/putaway') + 2);
  });

  it('FR-019 창고 업무에 「생산창고 출고」가 「자재 출고·피킹」 바로 다음에 나타난다', async () => {
    const user = userEvent.setup();
    render(
      <Shell>
        <HomeRoutes />
      </Shell>,
    );

    await user.click(screen.getByRole('link', { name: /^창고/ }));

    const hrefs = within(screen.getByRole('navigation', { name: '창고' }))
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
    expect(hrefs.indexOf('/production-issue')).toBe(hrefs.indexOf('/material-picking') + 1);
    expect(screen.getByRole('link', { name: /생산창고 출고/ })).toHaveAttribute(
      'href',
      '/production-issue',
    );
  });

  it('임시 위치 적재는 창고 업무에 없고 라우트는 남는다', () => {
    render(
      <Shell path="/screens/warehouse">
        <HomeRoutes />
      </Shell>,
    );

    expect(linkedPaths()).not.toContain('/temporary-putaway');
    expect(screenOf('/temporary-putaway')).toBeUndefined();
    expect(parentScreenOf('/temporary-putaway')?.to).toBe('/putaway');
    expect(
      (appRoutes[0]?.children ?? []).some(
        (child) => 'path' in child && child.path === 'temporary-putaway',
      ),
    ).toBe(true);
  });

  it('없는 업무 주소는 첫 화면으로 돌린다', () => {
    render(
      <Shell path="/screens/nowhere">
        <HomeRoutes />
      </Shell>,
    );

    expect(screen.getByRole('heading', { name: '업무' })).toBeInTheDocument();
  });

  it('업무 아래 「기기」에 설정 줄을 두고, 누르면 설정 화면으로 간다', async () => {
    const user = userEvent.setup();
    render(
      <Shell>
        <HomeRoutes />
        <Routes>
          <Route path="/settings" element={<p>설정 화면</p>} />
        </Routes>
      </Shell>,
    );

    const areas = screen.getByRole('heading', { name: '업무' });
    const device = screen.getByRole('heading', { name: '기기' });
    expect(areas.compareDocumentPosition(device) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const settings = within(device.parentElement!).getByRole('link', { name: '설정' });
    expect(settings).toHaveAttribute('href', '/settings');
    await user.click(settings);
    expect(await screen.findByText('설정 화면')).toBeInTheDocument();
  });

  it('맨 아래에 「사용자 전환」 · 「설정」 단추를 두지 않는다', () => {
    render(
      <Shell>
        <HomeRoutes />
      </Shell>,
    );

    expect(screen.queryByRole('button', { name: /사용자 전환/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /설정/ })).toBeNull();
  });

  it('이어서 할 작업도 못 보낸 기록도 없으면 맨 위에 아무것도 세우지 않는다', () => {
    render(
      <Shell>
        <HomeRoutes />
      </Shell>,
    );

    expect(screen.queryByRole('heading', { name: '이어서 하기' })).toBeNull();
    expect(screen.queryByRole('heading', { name: '전송 현황' })).toBeNull();
  });

  it('적다가 나간 작업을 맨 위에 세우고 그 화면으로 돌아가는 길을 낸다', async () => {
    const user = userEvent.setup();
    render(
      <Shell>
        <DraftingScreen />
        <HomeRoutes />
      </Shell>,
    );

    await user.click(screen.getByRole('button', { name: '적다가 나가기' }));

    expect(screen.getByRole('heading', { name: '이어서 하기' })).toBeInTheDocument();
    const resume = screen.getByRole('link', { name: '입하 등록 이어서 하기' });
    expect(resume).toHaveAttribute('href', '/inbound-receipt');
    expect(resume).toHaveTextContent('LOT ABC-123|0107');
  });

  it('보내지 못한 기록이 있으면 건수와 목록으로 가는 길을 맨 위에 세운다', async () => {
    const user = userEvent.setup();
    render(
      <Shell send={() => Promise.reject(new ApiRequestError({ kind: 'network' }))}>
        <EnqueueScreen />
        <HomeRoutes />
      </Shell>,
    );

    await user.click(screen.getByRole('button', { name: '담기' }));

    expect(await screen.findByRole('heading', { name: '전송 현황' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /전송 대기\s*1건/ })).toHaveAttribute(
      'href',
      '/outbox',
    );
  });
});
