import { createApiClient } from '@omf-mes/api-client';
import { act, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiClientProvider } from '../patterns/api-context';
import { useBackStep } from '../patterns/back-step';
import { noteServerSilent } from '../patterns/online-status';
import { ScanZone } from '../patterns/scan-zone';
import { ApiRequestError } from '../patterns/request';
import { useScreenTitle } from '../patterns/screen-title';
import { useUnsavedGuard } from '../patterns/unsaved-guard';
import { OutboxProvider, useOutbox, type OutboxTransport } from '../patterns/outbox';
import { WorkerSessionProvider, useWorkerSession } from '../patterns/worker-session';
import { AppLayout } from './layout';
import { AppUpdateContext } from '../patterns/app-update/use-app-update';

const backKey = vi.hoisted(() => ({
  press: null as (() => void) | null,
  exitApp: vi.fn(() => Promise.resolve()),
}));

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: (_event: string, handler: () => void) => {
      backKey.press = handler;
      return Promise.resolve({ remove: () => Promise.resolve() });
    },
    exitApp: backKey.exitApp,
  },
}));

const token = vi.hoisted(() => ({ value: null as string | null }));
vi.mock('../patterns/device-token', () => ({ currentDeviceToken: () => token.value }));

const tokenFor = (terminalId: number): string =>
  `x.${btoa(JSON.stringify({ sub: String(terminalId) })).replaceAll('=', '')}.y`;

const terminalFetch =
  (warehouseName: string | null) =>
  (request: Request): Promise<Response> => {
    const json = (body: unknown) =>
      Promise.resolve(
        new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }),
      );
    const { pathname } = new URL(request.url);

    if (pathname === '/mdm/terminals/9001') {
      return json({
        terminalId: 9001,
        terminalCode: 'SYN-MOB',
        plantId: 1,
        terminalTypeCode: 'MOBILE',
        statusCode: 'RUNNING',
        isActive: true,
        versionNo: 1,
        warehouseName,
        ...(warehouseName === null ? {} : { warehouseId: 3001 }),
      });
    }
    if (pathname === '/mdm/warehouses') {
      return json({
        items: [
          {
            warehouseId: 3001,
            plantId: 1,
            businessUnitId: 1,
            warehouseCode: 'S540',
            warehouseName,
            warehouseTypeCode: 'MATERIAL',
          },
        ],
        page: { page: 1, size: 200, total: 1 },
      });
    }
    return Promise.reject(new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`));
  };

const Screen = ({ title }: { title: string }) => {
  useScreenTitle(title);
  return <p>본문 자리</p>;
};

const SignedInScreen = () => {
  const { signIn } = useWorkerSession();

  return (
    <button
      type="button"
      onClick={() => {
        signIn({ workerNo: '900029', workerName: '작업자 2' });
      }}
    >
      사번 세우기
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
          label: '생산 실적',
          idempotencyKey: 'k-1',
          method: 'POST',
          path: '/production/results',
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

const Shell = ({
  children,
  path = '/inbound-receipt',
  send = () => Promise.resolve(),
  warehouseName = '합성 자재창고',
}: {
  children: ReactNode;
  path?: string;
  send?: OutboxTransport;
  warehouseName?: string | null;
}) => (
  <QueryClientProvider client={new QueryClient()}>
    <ApiClientProvider
      client={createApiClient({ baseUrl: 'http://api.test', fetch: terminalFetch(warehouseName) })}
    >
      <MemoryRouter initialEntries={[path]}>
        <OutboxProvider send={send}>
          <WorkerSessionProvider>
            <AppLayout>{children}</AppLayout>
          </WorkerSessionProvider>
        </OutboxProvider>
      </MemoryRouter>
    </ApiClientProvider>
  </QueryClientProvider>
);

const renderLayout = (children: string) => {
  render(<Shell>{children}</Shell>);
};

beforeEach(() => {
  localStorage.clear();
  token.value = null;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AppLayout', () => {
  it('본문을 main 랜드마크 안에 둔다', () => {
    renderLayout('본문 자리');

    expect(screen.getByRole('main', { name: '본문' })).toHaveTextContent('본문 자리');
  });

  it('상단 바를 banner 랜드마크로 둔다', () => {
    renderLayout('본문 자리');

    expect(screen.getByRole('banner')).toHaveTextContent('OMF-MES 모바일');
  });

  it('화면이 넘긴 제목을 상단 바에 보인다', () => {
    render(
      <Shell>
        <Screen title="자재 위치 확인" />
      </Shell>,
    );

    expect(screen.getByRole('banner')).toHaveTextContent('자재 위치 확인');
    expect(screen.getByRole('heading', { name: '자재 위치 확인' })).toBeInTheDocument();
  });

  it('제목을 넘긴 화면을 떠나면 그 제목이 남지 않는다', () => {
    const { rerender } = render(
      <Shell>
        <Screen title="자재 위치 확인" />
      </Shell>,
    );

    rerender(<Shell>본문 자리</Shell>);

    expect(screen.getByRole('banner')).not.toHaveTextContent('자재 위치 확인');
    expect(screen.getByRole('banner')).toHaveTextContent('OMF-MES 모바일');
  });

  it('현재 작업자를 상단 바에 보인다', async () => {
    const user = userEvent.setup();
    render(
      <Shell>
        <SignedInScreen />
      </Shell>,
    );

    expect(screen.getByRole('banner')).not.toHaveTextContent('900029');

    await user.click(screen.getByRole('button', { name: '사번 세우기' }));

    expect(screen.getByRole('banner')).toHaveTextContent('작업자 2 · 900029');
  });

  it('앱바를 한 줄로 두는 화면에서는 사번을 싣지 않고, 떠나면 다시 싣는다', async () => {
    const user = userEvent.setup();
    const CompactScreen = () => {
      useScreenTitle('사번 확인', { compact: true });
      return <SignedInScreen />;
    };
    const { rerender } = render(
      <Shell>
        <CompactScreen />
      </Shell>,
    );

    await user.click(screen.getByRole('button', { name: '사번 세우기' }));

    expect(screen.getByRole('banner')).toHaveTextContent('사번 확인');
    expect(screen.getByRole('banner')).not.toHaveTextContent('900029');

    rerender(
      <Shell>
        <Screen title="자재 위치 확인" />
      </Shell>,
    );

    expect(screen.getByRole('banner')).toHaveTextContent('작업자 2 · 900029');
  });

  it('보내지 못한 건수를 상단 바에 보인다', async () => {
    const user = userEvent.setup();
    render(
      <Shell>
        <EnqueueScreen />
      </Shell>,
    );

    expect(screen.getByRole('banner')).not.toHaveTextContent('전송 대기');

    await user.click(screen.getByRole('button', { name: '담기' }));

    expect(await screen.findByText('전송 대기 1')).toBeInTheDocument();
  });

  it('상시 메뉴를 두지 않아 navigation 랜드마크가 없다', () => {
    renderLayout('본문 자리');

    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('창고코드는 제목과 같은 줄, 사번과 새로고침과 보내지 못한 건수는 아래 줄에 선다', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    token.value = tokenFor(9001);
    const user = userEvent.setup();
    render(
      <Shell send={() => Promise.reject(new ApiRequestError({ kind: 'network' }))}>
        <SignedInScreen />
        <EnqueueScreen />
      </Shell>,
    );
    await user.click(screen.getByRole('button', { name: '사번 세우기' }));
    await user.click(screen.getByRole('button', { name: '담기' }));

    const banner = screen.getByRole('banner');
    const titleRow = banner.querySelector('.mobile-shell__titlebar');
    const statusRow = banner.querySelector('.mobile-shell__statusbar');

    expect(titleRow).not.toBeNull();
    expect(statusRow).not.toBeNull();
    expect(
      await within(titleRow as HTMLElement).findByLabelText('이 기기 창고 S540'),
    ).toBeInTheDocument();
    const worker = within(statusRow as HTMLElement).getByRole('link', { name: '사용자 전환' });
    const refresh = within(statusRow as HTMLElement).getByRole('button', { name: '새로고침' });
    expect(worker.nextElementSibling).toBe(refresh);
    expect(titleRow).not.toHaveTextContent('900029');
    expect(statusRow).toHaveTextContent('작업자 2 · 900029');
    expect(
      await within(statusRow as HTMLElement).findByRole('link', { name: '전송 대기 1' }),
    ).toBeInTheDocument();
    expect(titleRow).not.toHaveTextContent('전송 대기');
  });

  it('연결돼 있으면 연결 상태를 보이지 않는다', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);

    renderLayout('본문 자리');

    expect(screen.getByRole('banner')).not.toHaveTextContent('온라인');
  });

  it('끊겨 있으면 오프라인으로 보인다', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    renderLayout('본문 자리');

    expect(screen.getByRole('banner')).toHaveTextContent('오프라인');
  });

  it('망이 붙어 있어도 서버가 답하지 않으면 서버 연결 오류로 보인다', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    noteServerSilent();

    renderLayout('본문 자리');

    expect(screen.getByRole('banner')).toHaveTextContent('서버 연결 오류');
    expect(screen.getByRole('banner')).not.toHaveTextContent('오프라인');
  });

  it('기기 망이 끊기면 서버가 답하지 않았어도 오프라인으로 보인다', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    noteServerSilent();

    renderLayout('본문 자리');

    expect(screen.getByRole('banner')).toHaveTextContent('오프라인');
    expect(screen.getByRole('banner')).not.toHaveTextContent('서버 연결 오류');
  });

  it('되돌아온 건수를 상단 바에 보이고 목록으로 가는 길을 낸다', async () => {
    const user = userEvent.setup();
    render(
      <Shell send={() => Promise.reject(new ApiRequestError({ kind: 'http', status: 422 }))}>
        <EnqueueScreen />
      </Shell>,
    );

    expect(screen.getByRole('banner')).not.toHaveTextContent('전송 실패');

    await user.click(screen.getByRole('button', { name: '담기' }));
    window.dispatchEvent(new Event('online'));

    expect(await screen.findByText('전송 실패 1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '전송 실패 1' })).toHaveAttribute(
      'href',
      '/rejections',
    );
  });

  it('보내지 못한 건수가 전송 대기 목록으로 가는 길이다', async () => {
    const user = userEvent.setup();
    render(
      <Shell send={() => Promise.reject(new ApiRequestError({ kind: 'network' }))}>
        <EnqueueScreen />
      </Shell>,
    );

    await user.click(screen.getByRole('button', { name: '담기' }));

    expect(await screen.findByRole('link', { name: '전송 대기 1' })).toHaveAttribute(
      'href',
      '/outbox',
    );
  });

  it('작업 화면 앱바에 새로고침 아이콘이 있고, 한 줄 앱바(사번 확인)에는 없다', () => {
    const { unmount } = render(<Shell>본문 자리</Shell>);
    expect(screen.getByRole('button', { name: '새로고침' })).toBeInTheDocument();
    unmount();

    const CompactScreen = () => {
      useScreenTitle('사번 확인', { compact: true });
      return null;
    };
    render(
      <Shell path="/">
        <CompactScreen />
      </Shell>,
    );
    expect(screen.queryByRole('button', { name: '새로고침' })).toBeNull();
  });

  it('새로고침을 누르면 새 판도 다시 확인한다(#2604)', async () => {
    const user = userEvent.setup();
    const recheck = vi.fn(() => Promise.resolve());
    render(
      <AppUpdateContext value={{ decision: { kind: 'none' }, snooze: vi.fn(), recheck }}>
        <Shell>본문 자리</Shell>
      </AppUpdateContext>,
    );

    await user.click(screen.getByRole('button', { name: '새로고침' }));

    expect(recheck).toHaveBeenCalledTimes(1);
  });

  it('스캔 칸은 본문 밖 상단 띠 바로 아래에 붙고, inline 이면 본문에 남는다', () => {
    const field = { ref: () => undefined };
    render(
      <Shell>
        <ScanZone field={field} label="LOT 번호" prompt="스캔" />
        <ScanZone field={field} label="위치" prompt="스캔" inline />
      </Shell>,
    );

    const main = screen.getByRole('main');
    const docked = screen.getByLabelText('LOT 번호');
    expect(main).not.toContainElement(docked);
    expect(docked.closest('.scan-dock')?.previousElementSibling).toBe(screen.getByRole('banner'));
    expect(main).toContainElement(screen.getByLabelText('위치'));
  });

  it('작업 화면에서 홈 단추를 누르면 작업 목록으로 간다', async () => {
    const user = userEvent.setup();
    render(
      <Shell path="/inbound-receipt">
        <Routes>
          <Route path="/inbound-receipt" element={<p>입하 화면</p>} />
          <Route path="/screens" element={<p>작업 목록 화면</p>} />
        </Routes>
      </Shell>,
    );

    await user.click(screen.getByRole('button', { name: '작업 목록' }));

    expect(await screen.findByText('작업 목록 화면')).toBeInTheDocument();
  });

  it('저장하지 않은 것이 있는 화면에서 홈 단추는 묻고 나서 작업 목록으로 간다', async () => {
    const user = userEvent.setup();
    const Holding = () => (
      <>
        <p>스캔해 둔 화면</p>
        {useUnsavedGuard(true, () => undefined)}
      </>
    );
    render(
      <Shell path="/stock-transfer">
        <Routes>
          <Route path="/stock-transfer" element={<Holding />} />
          <Route path="/screens" element={<p>작업 목록 화면</p>} />
        </Routes>
      </Shell>,
    );

    await user.click(screen.getByRole('button', { name: '작업 목록' }));

    expect(
      await screen.findByRole('dialog', { name: '작업 중인 내용을 지울까요?' }),
    ).toBeInTheDocument();
    expect(screen.getByText('스캔해 둔 화면')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '취소' }));
    expect(screen.getByText('스캔해 둔 화면')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '작업 목록' }));
    await user.click(await screen.findByRole('button', { name: '지우기' }));

    expect(await screen.findByText('작업 목록 화면')).toBeInTheDocument();
  });

  it('되돌릴 단계가 있으면 앱바의 「이전 단계」가 그 단계로 돌아간다', async () => {
    const user = userEvent.setup();
    const StepScreen = () => {
      const [deep, setDeep] = useState(true);
      useBackStep(deep, () => {
        setDeep(false);
      });

      return <p>{deep ? '수량 단계' : '라인 단계'}</p>;
    };
    render(
      <Shell>
        <StepScreen />
      </Shell>,
    );

    await user.click(await screen.findByRole('button', { name: '이전 단계' }));

    expect(screen.getByText('라인 단계')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '이전 단계' })).toBeNull();
  });

  it('작업 화면의 ← 는 되돌릴 단계가 없으면 그 업무의 작업 목록으로 간다', async () => {
    const user = userEvent.setup();
    render(
      <Shell path="/inbound-receipt">
        <Routes>
          <Route path="/inbound-receipt" element={<p>입하 화면</p>} />
          <Route path="/screens/:area" element={<p>업무 작업 목록 화면</p>} />
        </Routes>
      </Shell>,
    );

    expect(screen.queryByRole('button', { name: '이전 단계' })).toBeNull();
    await user.click(screen.getByRole('button', { name: '입고 작업 목록' }));

    expect(await screen.findByText('업무 작업 목록 화면')).toBeInTheDocument();
  });

  it('목록에 없는 임시 위치 적재의 ← 는 적치로 간다', async () => {
    const user = userEvent.setup();
    render(
      <Shell path="/temporary-putaway">
        <Routes>
          <Route path="/temporary-putaway" element={<p>임시 적치 화면</p>} />
          <Route path="/putaway" element={<p>적치 화면</p>} />
        </Routes>
      </Shell>,
    );

    await user.click(screen.getByRole('button', { name: '적치 화면' }));

    expect(await screen.findByText('적치 화면')).toBeInTheDocument();
  });

  it('되돌릴 단계가 없으면 「이전 단계」를 두지 않는다', () => {
    renderLayout('본문 자리');

    expect(screen.queryByRole('button', { name: '이전 단계' })).toBeNull();
  });

  it('사번 없이 작업 화면에 들어오면 앱바 아래에 알리고 사번 확인으로 가는 길을 둔다', async () => {
    const user = userEvent.setup();
    render(
      <Shell path="/inbound-receipt">
        <Routes>
          <Route path="/inbound-receipt" element={<p>입하 화면</p>} />
          <Route path="/" element={<p>사번 확인 화면</p>} />
        </Routes>
      </Shell>,
    );

    expect(await screen.findByText('사번을 먼저 확인하세요')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: '사번 확인' }));
    expect(await screen.findByText('사번 확인 화면')).toBeInTheDocument();
  });

  it.each(['/screens', '/screens/warehouse', '/settings', '/outbox', '/rejections'])(
    '사번이 없으면 %s 에서도 사번 알림을 띄운다',
    (path) => {
      render(<Shell path={path}>본문 자리</Shell>);

      expect(screen.getByText('사번을 먼저 확인하세요')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: '사번 확인' })).toHaveAttribute('href', '/');
    },
  );

  it('사번을 넣는 화면(/)에는 사번 알림을 띄우지 않는다', () => {
    render(<Shell path="/">본문 자리</Shell>);

    expect(screen.queryByText('사번을 먼저 확인하세요')).toBeNull();
  });

  it('사번을 넣으면 알림이 걷힌다', async () => {
    const user = userEvent.setup();
    render(
      <Shell path="/screens">
        <SignedInScreen />
      </Shell>,
    );
    expect(screen.getByText('사번을 먼저 확인하세요')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '사번 세우기' }));

    expect(screen.queryByText('사번을 먼저 확인하세요')).toBeNull();
  });

  it('제목 줄 오른쪽 끝에 이 기기의 창고 코드를 사번 없이도 보인다', async () => {
    token.value = tokenFor(9001);
    render(<Shell path="/stock-transfer">본문 자리</Shell>);

    const code = await screen.findByLabelText('이 기기 창고 S540');
    const titleRow = screen.getByRole('banner').querySelector('.mobile-shell__titlebar');
    expect(titleRow?.lastElementChild).toBe(code);
    expect(code).toHaveTextContent('S540');
  });

  it('사번 · 보내지 못한 건수가 있어도 창고 코드가 제목 줄 오른쪽 끝이다', async () => {
    token.value = tokenFor(9001);
    const user = userEvent.setup();
    render(
      <Shell send={() => Promise.reject(new ApiRequestError({ kind: 'network' }))}>
        <SignedInScreen />
        <EnqueueScreen />
      </Shell>,
    );
    await user.click(screen.getByRole('button', { name: '사번 세우기' }));
    await user.click(screen.getByRole('button', { name: '담기' }));

    const code = await screen.findByLabelText('이 기기 창고 S540');
    const titleRow = screen.getByRole('banner').querySelector('.mobile-shell__titlebar');
    expect(titleRow?.lastElementChild).toBe(code);
    expect(screen.getByRole('banner')).toHaveTextContent('작업자 2 · 900029');
  });

  it('창고 없는 단말은 창고 코드 자리에 「공장 전체」', async () => {
    token.value = tokenFor(9001);
    render(
      <Shell path="/screens" warehouseName={null}>
        본문 자리
      </Shell>,
    );

    expect(await screen.findByLabelText('이 기기 창고 공장 전체')).toBeInTheDocument();
  });

  it('한 줄 앱바(사번 확인)에는 창고 코드를 싣지 않는다', async () => {
    token.value = tokenFor(9001);
    const CompactScreen = () => {
      useScreenTitle('사번 확인', { compact: true });
      return <p>본문 자리</p>;
    };
    render(
      <Shell path="/">
        <CompactScreen />
      </Shell>,
    );

    await screen.findByText('본문 자리');
    expect(screen.queryByLabelText(/이 기기 창고/)).toBeNull();
  });

  it('앱바의 사번 칩을 누르면 사번 확인 화면으로 간다', async () => {
    const user = userEvent.setup();
    render(
      <Shell path="/inbound-receipt">
        <SignedInScreen />
        <Routes>
          <Route path="/" element={<p>사번 확인 화면</p>} />
        </Routes>
      </Shell>,
    );

    await user.click(screen.getByRole('button', { name: '사번 세우기' }));
    expect(screen.queryByText('사번을 먼저 확인하세요')).toBeNull();
    await user.click(await screen.findByRole('link', { name: '사용자 전환' }));
    expect(await screen.findByText('사번 확인 화면')).toBeInTheDocument();
  });

  it.each(['/screens', '/'])('%s 에는 홈 단추를 두지 않는다', (path) => {
    render(<Shell path={path}>본문 자리</Shell>);

    expect(screen.queryByRole('button', { name: '작업 목록' })).toBeNull();
  });

  it('사번은 아래 줄에서 보내지 못한 건수 뒤에 선다', async () => {
    const user = userEvent.setup();
    render(
      <Shell send={() => Promise.reject(new ApiRequestError({ kind: 'network' }))}>
        <SignedInScreen />
        <EnqueueScreen />
      </Shell>,
    );
    await user.click(screen.getByRole('button', { name: '사번 세우기' }));
    await user.click(screen.getByRole('button', { name: '담기' }));

    const statusRow = screen.getByRole('banner').querySelector('.mobile-shell__statusbar');
    const links = within(statusRow as HTMLElement).getAllByRole('link');

    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/outbox', '/']);
  });

  it('앱바에는 설정 아이콘을 두지 않는다', async () => {
    const user = userEvent.setup();
    render(
      <Shell path="/screens">
        <SignedInScreen />
      </Shell>,
    );
    await user.click(screen.getByRole('button', { name: '사번 세우기' }));

    expect(screen.getByRole('link', { name: '사용자 전환' })).toBeInTheDocument();
    expect(within(screen.getByRole('banner')).queryByRole('button', { name: '설정' })).toBeNull();
  });
});

describe('첫 화면의 뒤로가기', () => {
  beforeEach(() => {
    backKey.exitApp.mockClear();
  });

  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  const pressBack = () => {
    act(() => {
      backKey.press?.();
    });
  };

  it.each(['/', '/screens'])(
    '%s 에서 누르면 종료할지 묻고, 「종료」를 누르면 앱을 닫는다',
    async (path) => {
      window.history.replaceState(null, '', path);
      const user = userEvent.setup();
      render(<Shell path={path}>본문 자리</Shell>);

      pressBack();
      const dialog = await screen.findByRole('dialog', { name: '앱을 종료할까요?' });
      expect(backKey.exitApp).not.toHaveBeenCalled();

      await user.click(within(dialog).getByRole('button', { name: '종료' }));
      expect(backKey.exitApp).toHaveBeenCalledTimes(1);
    },
  );

  it('「취소」를 누르면 창만 닫고 앱은 그대로다', async () => {
    window.history.replaceState(null, '', '/screens');
    const user = userEvent.setup();
    render(<Shell path="/screens">본문 자리</Shell>);

    pressBack();
    const dialog = await screen.findByRole('dialog', { name: '앱을 종료할까요?' });
    await user.click(within(dialog).getByRole('button', { name: '취소' }));

    expect(screen.queryByRole('dialog', { name: '앱을 종료할까요?' })).toBeNull();
    expect(backKey.exitApp).not.toHaveBeenCalled();
  });

  it('묻는 창이 떠 있을 때 한 번 더 누르면 창을 닫는다', async () => {
    window.history.replaceState(null, '', '/screens');
    render(<Shell path="/screens">본문 자리</Shell>);

    pressBack();
    expect(await screen.findByRole('dialog', { name: '앱을 종료할까요?' })).toBeInTheDocument();

    pressBack();
    expect(screen.queryByRole('dialog', { name: '앱을 종료할까요?' })).toBeNull();
    expect(backKey.exitApp).not.toHaveBeenCalled();
  });

  it('작업 화면에서는 묻지 않고 지나온 화면으로 돌아간다', () => {
    window.history.replaceState(null, '', '/inbound-receipt');
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined);
    render(<Shell>본문 자리</Shell>);

    pressBack();

    expect(back).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: '앱을 종료할까요?' })).toBeNull();
  });
});
