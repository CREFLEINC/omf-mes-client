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
import { ApiRequestError } from '../patterns/request';
import { useScreenTitle } from '../patterns/screen-title';
import { useUnsavedGuard } from '../patterns/unsaved-guard';
import { OutboxProvider, useOutbox, type OutboxTransport } from '../patterns/outbox';
import { WorkerSessionProvider, useWorkerSession } from '../patterns/worker-session';
import { AppLayout } from './layout';

/*
 * 단말의 뒤로가기 키를 대신 누른다. 셸이 등록한 손잡이를 붙잡아 두고, 앱 닫기는 부르기만 센다.
 */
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

/* 기기 토큰 — 앱바의 창고 코드를 묻는 단말 번호가 여기서 나온다. 기본은 없음(단말을 묻지 않는다). */
const token = vi.hoisted(() => ({ value: null as string | null }));
vi.mock('../patterns/device-token', () => ({ currentDeviceToken: () => token.value }));

/** 단말 번호(sub)만 든 합성 토큰. 서명은 보지 않는다. */
const tokenFor = (terminalId: number): string =>
  `x.${btoa(JSON.stringify({ sub: String(terminalId) })).replaceAll('=', '')}.y`;

/** 단말은 창고 3001(이름만 싣는다), 코드는 창고 목록에서. 창고 없는 단말은 `warehouseName: null`. */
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

/* 화면이 사번을 세우는 자리를 대신한다. */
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

/* 화면이 무언가를 담는 자리를 대신한다. */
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

/*
 * 셸이 읽는 것들을 한 자리에 모은다. 여기가 늘면 화면마다 다시 쌓지 않아도 된다.
 *
 * 셸은 늘 라우터 안에 선다 - 홈 단추가 지금 주소를 읽는다. 기본 주소는 작업 화면 하나다.
 */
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

/* 큐는 단말 보관소에 남는다. 비우지 않으면 앞 시험이 담은 것을 다음 시험이 함께 센다. */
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

  /* 귀속이 어디로 붙는지는 상시 보여야 한다 - 화면을 옮겨도 앱바에 남는다(D-5). */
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

  /* 사번 확인 화면은 본문의 확인 박스가 사번을 보여 주므로 앱바에 싣지 않는다. */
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

  /* 담긴 순간 성공으로 보이므로 닿지 않은 건수를 보이지 않으면 알 방법이 사라진다. */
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

  it('연결 상태는 제목과 같은 줄, 사번과 보내지 못한 건수는 아래 줄에 선다', async () => {
    /*
     * 화면 이름과 「지금 보낼 수 있는가」는 함께 읽는 값이다(사용자 지시 2026-09-21). 사번과 아직
     * 안 간 건수는 「누구로, 무엇이 남았나」라 아래 줄에 함께 선다(사용자 결정 2026-10-21).
     */
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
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
    expect(titleRow).toHaveTextContent('온라인');
    /* 사번은 제목 줄에 끼지 않는다 — 성격이 다른 값이라 아래 줄에 선다. */
    expect(titleRow).not.toHaveTextContent('900029');
    expect(statusRow).toHaveTextContent('작업자 2 · 900029');
    expect(
      await within(statusRow as HTMLElement).findByRole('link', { name: '전송 대기 1' }),
    ).toBeInTheDocument();
    expect(titleRow).not.toHaveTextContent('전송 대기');
  });

  it('연결돼 있으면 온라인으로 보인다', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);

    renderLayout('본문 자리');

    expect(screen.getByRole('banner')).toHaveTextContent('온라인');
  });

  it('끊겨 있으면 오프라인으로 보인다', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

    renderLayout('본문 자리');

    expect(screen.getByRole('banner')).toHaveTextContent('오프라인');
  });

  /* 못 닿는 사정은 patterns/online-status.ts 에 적어 두었다. */
  it('망이 붙어 있어도 서버가 답하지 않으면 서버 연결 오류로 보인다', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    noteServerSilent();

    renderLayout('본문 자리');

    expect(screen.getByRole('banner')).toHaveTextContent('서버 연결 오류');
    expect(screen.getByRole('banner')).not.toHaveTextContent('오프라인');
  });

  /* 기기 망이 끊기면 서버 쪽 사정과 상관없이 오프라인이다 - 와이파이부터 볼 일이다. */
  it('기기 망이 끊기면 서버가 답하지 않았어도 오프라인으로 보인다', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    noteServerSilent();

    renderLayout('본문 자리');

    expect(screen.getByRole('banner')).toHaveTextContent('오프라인');
    expect(screen.getByRole('banner')).not.toHaveTextContent('서버 연결 오류');
  });

  /*
   * 되돌아온 것은 화면을 떠난 뒤에 생긴다. 셸이 이고 다니지 않으면 그것을 적은 사람은
   * 되돌아왔다는 사실 자체를 만날 자리가 없다.
   */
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

  /* 건수만으로는 무엇이 묶여 있는지 모른다. 그 목록과 「지금 보내기」로 가는 길이어야 한다. */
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

  /* 단계가 깊은 화면에서 뒤로가기 키를 여러 번 누르지 않고 작업 목록으로 돌아간다. */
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

  /*
   * 화면 안 상태는 나가는 순간 사라진다. 스캔해 둔 것이 있는 화면에서는 홈 단추가 먼저 묻는다.
   */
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

    /* 아직 떠나지 않았다. */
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

  /* 단말의 뒤로가기 키는 눈에 보이지 않는다. 같은 일을 앱바 단추로도 한다. */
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
    /* 더 되돌릴 단계가 없으면 단추를 거둔다 - 화면을 나가는 길은 홈 단추다. */
    expect(screen.queryByRole('button', { name: '이전 단계' })).toBeNull();
  });

  /*
   * 되돌릴 단계가 없는 작업 화면에서 ← 는 그 작업이 걸린 업무의 작업 목록으로 간다 - 홈 단추만
   * 있으면 입하 등록에서 입고 목록으로 못 돌아가고 홈을 거쳐야 했다(사용자 지적 2026-10-21).
   */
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

  /* 임시 위치 적재는 목록에 없고 적치에서만 들어온다 — ← 도 그 화면으로(사용자 지시 2026-11-23). */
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

  /*
   * 사번 없이 작업 화면에 들어오면 들어서자마자 앱바 아래에 알린다 - 다 적고 등록하려는 순간에
   * 알면 적은 것을 들고 사번 화면을 다녀와야 한다(사용자 지시 2026-10-21).
   */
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

  /* 작업 화면만이 아니라 어느 화면에서든 띄운다(사용자 지시 2026-12-09). */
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

  /* 사번 줄 왼쪽 끝에 이 기기의 창고 코드를 늘 둔다(사용자 지시 2026-12-09). */
  it('아래 줄 왼쪽 끝에 이 기기의 창고 코드를 사번 없이도 보인다', async () => {
    token.value = tokenFor(9001);
    render(<Shell path="/stock-transfer">본문 자리</Shell>);

    const code = await screen.findByLabelText('이 기기 창고 S540');
    const statusRow = screen.getByRole('banner').querySelector('.mobile-shell__statusbar');
    expect(statusRow?.firstElementChild).toBe(code);
    expect(code).toHaveTextContent('S540');
  });

  it('사번 · 보내지 못한 건수가 있어도 창고 코드가 맨 앞이다', async () => {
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
    const statusRow = screen.getByRole('banner').querySelector('.mobile-shell__statusbar');
    expect(statusRow?.firstElementChild).toBe(code);
    expect(statusRow).toHaveTextContent('작업자 2 · 900029');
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

  /* 사번 확인 화면으로 가는 길이 없었다(사용자 지적 2026-10-21). 앱바의 사번 칩이 그 길이다. */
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

  /* 사번은 아래 줄 오른쪽 끝이다 - 보내지 못한 건수가 그 앞에 선다(사용자 지시 2026-11-23). */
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

    /* 전송 대기 목록 · 사번 확인 차례다. */
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/outbox', '/']);
  });

  /* 설정은 홈 맨 아래 단추에서 앱바의 사번 오른쪽 아이콘으로 옮겼다(사용자 지시 2026-11-23). */
  it('작업 목록에서는 사번 오른쪽에 설정 아이콘을 두고, 누르면 설정 화면으로 간다', async () => {
    const user = userEvent.setup();
    render(
      <Shell path="/screens">
        <SignedInScreen />
        <Routes>
          <Route path="/settings" element={<p>설정 화면</p>} />
        </Routes>
      </Shell>,
    );
    await user.click(screen.getByRole('button', { name: '사번 세우기' }));

    const worker = screen.getByRole('link', { name: '사용자 전환' });
    const settings = screen.getByRole('button', { name: '설정' });
    expect(
      worker.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await user.click(settings);
    expect(await screen.findByText('설정 화면')).toBeInTheDocument();
  });

  it('사번을 넣기 전에도 작업 목록에는 설정 아이콘이 있다', () => {
    render(<Shell path="/screens">본문 자리</Shell>);

    expect(screen.getByRole('button', { name: '설정' })).toBeInTheDocument();
  });

  /* 작업 화면에서 설정으로 빠지면 적던 것을 두고 나간다. */
  it('작업 화면에는 설정 아이콘을 두지 않는다', async () => {
    const user = userEvent.setup();
    render(
      <Shell>
        <SignedInScreen />
      </Shell>,
    );
    await user.click(screen.getByRole('button', { name: '사번 세우기' }));

    expect(screen.queryByRole('button', { name: '설정' })).toBeNull();
  });
});

/*
 * 첫 화면(사번 확인 · 작업 목록)에서 단말의 뒤로가기는 앱을 닫는다. 닫기 전에 한 번 묻는다(사용자
 * 지시 2026-11-23). 셸은 라우터 주소가 아니라 창 주소로 첫 화면을 가린다 - 시험도 창 주소를 옮긴다.
 */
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
