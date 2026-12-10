import type { components } from '@omf-mes/api-client';
import { createApiClient } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiClientProvider } from '../patterns/api-context';
import { OutboxProvider } from '../patterns/outbox';
import { TaskDraftProvider } from '../patterns/task-draft';
import { WorkerSessionProvider, useWorkerSession } from '../patterns/worker-session';
import { createTestQueryClient, jsonResponse, type StubFetch } from '../test/api-harness';
import { HomeAreaScreen, ShellHome } from './shell-home';
import { WORK_COUNT_INTERVAL_MS } from './work-counts';

type TerminalWorkCounts = components['schemas']['TerminalWorkCounts'];

const t = messages.shellHome;

/* 기기 토큰 — 수의 기준(창고)을 묻는 단말 번호가 여기서 나온다. 기본은 등록 전(없음). */
const token = vi.hoisted(() => ({ value: null as string | null }));
vi.mock('../patterns/device-token', () => ({ currentDeviceToken: () => token.value }));

/** 단말 번호(sub)만 든 합성 토큰. 서명은 보지 않는다. */
const tokenFor = (terminalId: number): string =>
  `x.${btoa(JSON.stringify({ sub: String(terminalId) })).replaceAll('=', '')}.y`;

const COUNTS: TerminalWorkCounts = {
  putaway: 2,
  materialPicking: 3,
  stockTransferArrival: 2,
  shipmentPicking: 2,
};

interface Setup {
  counts?: TerminalWorkCounts | 'fail' | (() => TerminalWorkCounts);
  signedIn?: boolean;
  path?: string;
  warehouseName?: string | null;
  /** 단말 창고의 마스터 — 주면 단말 응답에 창고 번호 3001 이 실리고 창고 상세가 이 코드 · 유형을 답한다. */
  warehouse?: { code: string; typeCode: string };
}

const SignIn = () => {
  const { signIn } = useWorkerSession();
  useEffect(() => {
    signIn({ workerNo: '100027', workerName: '합성 갑' });
  }, [signIn]);
  return null;
};

const GoHome = () => {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => void navigate('/screens')}>
      홈으로
    </button>
  );
};

const setup = (options: Setup = {}) => {
  const counted: Request[] = [];
  const paths: string[] = [];
  const fetch: StubFetch = async (request) => {
    const { pathname } = new URL(request.url);
    paths.push(pathname);
    if (pathname === '/app/terminal-work-counts') {
      counted.push(request);
      return options.counts === 'fail'
        ? jsonResponse({ message: '' }, { status: 503 })
        : jsonResponse(
            typeof options.counts === 'function' ? options.counts() : (options.counts ?? COUNTS),
          );
    }
    if (pathname.startsWith('/mdm/terminals/')) {
      return jsonResponse({
        terminalId: 9001,
        terminalCode: 'SYN-MOB',
        plantId: 1,
        terminalTypeCode: 'MOBILE',
        statusCode: 'RUNNING',
        isActive: true,
        versionNo: 1,
        ...(options.warehouseName === undefined ? {} : { warehouseName: options.warehouseName }),
        ...(options.warehouse === undefined ? {} : { warehouseId: 3001 }),
      });
    }
    /* 기기 토큰은 창고 상세를 읽지 못한다(서버 terminal-read-policy) — 목록만 답한다. */
    if (pathname === '/mdm/warehouses' && options.warehouse !== undefined) {
      return jsonResponse({
        items: [
          {
            warehouseId: 3002,
            plantId: 1,
            businessUnitId: 1,
            warehouseCode: 'S999',
            warehouseName: '다른 창고',
            warehouseTypeCode: 'PRODUCTION',
          },
          {
            warehouseId: 3001,
            plantId: 1,
            businessUnitId: 1,
            warehouseCode: options.warehouse.code,
            warehouseName: options.warehouseName,
            warehouseTypeCode: options.warehouse.typeCode,
          },
        ],
        page: { page: 1, size: 200, total: 2 },
      });
    }
    throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
  };

  const Shell = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={createTestQueryClient()}>
      <ApiClientProvider client={createApiClient({ baseUrl: 'http://api.test', fetch })}>
        <MemoryRouter initialEntries={[options.path ?? '/screens']}>
          <OutboxProvider send={() => Promise.resolve()}>
            <WorkerSessionProvider>
              <TaskDraftProvider>{children}</TaskDraftProvider>
            </WorkerSessionProvider>
          </OutboxProvider>
        </MemoryRouter>
      </ApiClientProvider>
    </QueryClientProvider>
  );

  render(
    <Shell>
      {options.signedIn === false ? null : <SignIn />}
      <GoHome />
      <Routes>
        <Route path="/screens" element={<ShellHome />} />
        <Route path="/screens/:area" element={<HomeAreaScreen />} />
        <Route path="*" element={<p>작업 화면</p>} />
      </Routes>
    </Shell>,
  );
  return { counted, paths };
};

const warehouseLabel = t.areas.warehouse.label;
const shippingLabel = t.areas.shipping.label;
/**
 * 배지가 없을 때 창고 줄의 이름은 보이는 글자(「창고 화면 7개」)다. 7 — 피처 011 이 적치 기록을 더했고, 임시 위치 적재는
 * 목록에서 뺐다(2026-11-23).
 */
const areaName = new RegExp(`^${warehouseLabel}`);

beforeEach(() => {
  token.value = null;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('모바일 홈 남은 작업 배지(피처 002)', () => {
  it('US3-1 업무 줄은 「남은 작업 [합]」, 작업 줄은 그 작업 수, 접근 이름에 실제 수', async () => {
    setup();

    const warehouse = await screen.findByRole('link', {
      name: t.workCount.label(warehouseLabel, 7),
    });
    expect(within(warehouse).getByText(t.workCount.left)).toBeInTheDocument();
    expect(within(warehouse).getByText('7')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: t.workCount.label(shippingLabel, 2) }),
    ).toBeInTheDocument();
    /* 셀 것이 없는 업무는 지금처럼 「화면 N개」다(입하 오류 등록 · 재생재 등록은 감춤). */
    expect(
      screen.getByRole('link', { name: new RegExp(`^${t.areas.inbound.label}`) }),
    ).toHaveTextContent(t.areas.count(2));
  });

  it('US3-1 업무 화면의 작업 줄에 그 작업의 수가 선다', async () => {
    setup({ path: '/screens/warehouse' });

    const picking = await screen.findByRole('link', {
      name: t.workCount.label(messages.materialPicking.title, 3),
    });
    expect(within(picking).getByText('3')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: t.workCount.label(messages.putaway.title, 2) }),
    ).toBeInTheDocument();
    /* 셀 수 없는 작업에는 배지가 없다. */
    expect(screen.getByRole('link', { name: messages.physicalCount.title })).toBeInTheDocument();
  });

  it('US3-2 12건이면 「9+」로 보이고 접근 이름은 12건이다', async () => {
    setup({ path: '/screens/warehouse', counts: { ...COUNTS, materialPicking: 12 } });

    const picking = await screen.findByRole('link', {
      name: t.workCount.label(messages.materialPicking.title, 12),
    });
    expect(within(picking).getByText('9+')).toBeInTheDocument();
  });

  it('US3-3 0건이면 배지가 없고 업무 줄은 「작업 N개」로 돌아간다', async () => {
    const { counted } = setup({
      counts: { putaway: 0, materialPicking: 0, stockTransferArrival: 0, shipmentPicking: 0 },
    });

    await waitFor(() => expect(counted).toHaveLength(1));
    expect(screen.queryByText(t.workCount.left)).toBeNull();
    /* 창고 11 — 피처 021 이 생산창고 출고(M-01-16)를, 2026-12-10 위치 이동을, 2026-12-11 재고 조회를 더했다. 창고를 모르는 기기라 위치 이동도 건다. */
    expect(screen.getByRole('link', { name: areaName })).toHaveTextContent(t.areas.count(11));
  });

  it('FR-018 조회가 실패하면 배지를 숨기고 오류 문구 없이 업무 줄은 그대로 누를 수 있다', async () => {
    const user = userEvent.setup();
    const { counted } = setup({ counts: 'fail' });

    await waitFor(() => expect(counted).toHaveLength(1));
    expect(screen.queryByText(t.workCount.left)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(screen.getByRole('link', { name: areaName }));
    expect(
      await screen.findByRole('link', { name: messages.materialPicking.title }),
    ).toBeInTheDocument();
  });

  it('배지는 중립색이다 — 빨강은 「이어서 하기」 전용', async () => {
    setup({ path: '/screens/warehouse' });

    const picking = await screen.findByRole('link', {
      name: t.workCount.label(messages.materialPicking.title, 3),
    });
    const badge = within(picking).getByText('3');
    expect(badge.className).toMatch(/neutral/);
    expect(badge.className).not.toMatch(/error|primary/);
  });

  it('SC-002 US3-4 홈에 머무는 동안 60초마다, 홈에 다시 들어오면 곧바로 다시 센다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
    const { counted } = setup();

    await waitFor(() => expect(counted).toHaveLength(1));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(WORK_COUNT_INTERVAL_MS);
    });
    await waitFor(() => expect(counted).toHaveLength(2));

    await user.click(screen.getByRole('link', { name: t.workCount.label(warehouseLabel, 7) }));
    await waitFor(() => expect(counted).toHaveLength(3));
    await user.click(screen.getByRole('button', { name: '홈으로' }));
    await waitFor(() => expect(counted).toHaveLength(4));
  });

  it('US3-7 사번을 넣기 전에는 수를 묻지 않는다', async () => {
    const { counted } = setup({ signedIn: false });

    await screen.findByRole('link', { name: areaName });
    expect(counted).toHaveLength(0);
    expect(screen.queryByText(t.workCount.left)).toBeNull();
  });

  /*
   * 업무 행의 남은 작업 수를 읽기 전에 기준을 본다 - 업무 바로 위에 아이콘과 창고 이름만 적는다
   * (사용자 지시 2026-11-23).
   */
  it('업무 위에 수의 기준을 적는다 — 창고가 있으면 그 창고 이름, 없으면 공장 전체', async () => {
    token.value = tokenFor(9001);
    setup({ warehouseName: '합성 자재창고 A' });
    const basis = await screen.findByText('합성 자재창고 A');
    const areas = screen.getByRole('heading', { name: t.areas.label });

    expect(basis.compareDocumentPosition(areas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('창고 이름 뒤 괄호에 창고 코드를 붙여 오른쪽에 적는다(사용자 지시 2026-12-02)', async () => {
    token.value = tokenFor(9001);
    setup({ warehouseName: '합성 자재창고 A', warehouse: { code: 'S110', typeCode: 'MATERIAL' } });

    const basis = await screen.findByText('합성 자재창고 A (S110)');
    expect(basis.closest('.shell-home__basis')).not.toBeNull();
  });

  it('자재 창고에 연결된 기기에는 생산창고 출고가 목록에 없다(사용자 지시 2026-12-02)', async () => {
    token.value = tokenFor(9001);
    const { paths } = setup({
      path: '/screens/warehouse',
      warehouseName: '합성 자재창고 A',
      warehouse: { code: 'S110', typeCode: 'MATERIAL' },
    });

    await screen.findByRole('link', { name: new RegExp(messages.materialPicking.title) });
    await waitFor(() => {
      expect(paths).toContain('/mdm/warehouses');
    });
    await waitFor(() => {
      expect(
        screen.queryByRole('link', { name: new RegExp(messages.productionIssue.title) }),
      ).toBeNull();
    });
  });

  /* 화면은 생산 창고가 아니면 모두 막는다 — 완제품 · 일반 창고 기기는 들어가서야 막혔다(PDA 사용성 점검 2-3). */
  it('완제품 창고에 연결된 기기에도 생산창고 출고가 목록에 없다', async () => {
    token.value = tokenFor(9001);
    const { paths } = setup({
      path: '/screens/warehouse',
      warehouseName: '합성 완제품창고',
      warehouse: { code: 'S310', typeCode: 'PRODUCT' },
    });

    await screen.findByRole('link', { name: new RegExp(messages.materialPicking.title) });
    await waitFor(() => {
      expect(paths).toContain('/mdm/warehouses');
    });
    await waitFor(() => {
      expect(
        screen.queryByRole('link', { name: new RegExp(messages.productionIssue.title) }),
      ).toBeNull();
    });
  });

  it('생산 창고에 연결된 기기에는 생산창고 출고가 목록에 있다', async () => {
    token.value = tokenFor(9001);
    setup({
      path: '/screens/warehouse',
      warehouseName: '합성 생산창고',
      warehouse: { code: 'S210', typeCode: 'PRODUCTION' },
    });

    expect(
      await screen.findByRole('link', { name: new RegExp(messages.productionIssue.title) }),
    ).toBeInTheDocument();
  });

  /* 위치 이동은 이 기기의 창고 안에서만 한다 — 창고가 지정되지 않은 기기에는 걸지 않는다(사용자 결정 2026-12-10). */
  it('창고가 지정되지 않은 기기에는 위치 이동이 목록에 없다', async () => {
    token.value = tokenFor(9001);
    const { paths } = setup({ path: '/screens/warehouse' });

    await screen.findByRole('link', { name: new RegExp(messages.materialPicking.title) });
    await waitFor(() => {
      expect(paths).toContain('/mdm/terminals/9001');
    });
    await waitFor(() => {
      expect(
        screen.queryByRole('link', { name: new RegExp(messages.locationMove.title) }),
      ).toBeNull();
    });
    expect(
      screen.getByRole('link', { name: new RegExp(messages.stockTransfer.title) }),
    ).toBeInTheDocument();
  });

  it('창고가 지정된 기기에는 위치 이동이 목록에 있다', async () => {
    token.value = tokenFor(9001);
    setup({
      path: '/screens/warehouse',
      warehouseName: '합성 자재창고 A',
      warehouse: { code: 'S110', typeCode: 'MATERIAL' },
    });

    expect(
      await screen.findByRole('link', { name: new RegExp(messages.locationMove.title) }),
    ).toHaveAttribute('href', '/location-move');
  });

  it('남은 작업 수를 못 받아도 창고 줄은 보인다(사용자 결정 2026-12-02)', async () => {
    token.value = tokenFor(9001);
    setup({
      counts: 'fail',
      warehouseName: '합성 자재창고 A',
      warehouse: { code: 'S110', typeCode: 'MATERIAL' },
    });

    expect(await screen.findByText('합성 자재창고 A (S110)')).toBeInTheDocument();
    expect(screen.queryByText(t.workCount.left)).toBeNull();
  });

  it('US3-8 창고가 없는 기기는 「공장 전체 기준」이다', async () => {
    token.value = tokenFor(9001);
    setup({ warehouseName: null });
    expect(await screen.findByText(t.workCount.basisPlant)).toBeInTheDocument();
  });
});

describe('모바일 홈 배지 — 출고 요청 대기 · 배포(피처 003)', () => {
  it('US1-4 대기 요청은 피킹 배지에 세지 않고, 배포되면 다시 받을 때 센다 — 화면은 출고 요청을 따로 세지 않는다', async () => {
    const user = userEvent.setup();
    /* 서버 수 — 대기 요청은 피킹 지시가 없어 0, 00:00 배포 뒤 피킹 지시가 생기면 1. */
    let released = false;
    const { paths } = setup({
      path: '/screens/warehouse',
      counts: () => ({ ...COUNTS, materialPicking: released ? 1 : 0 }),
    });

    await screen.findByRole('link', { name: t.workCount.label(messages.putaway.title, 2) });
    expect(screen.getByRole('link', { name: messages.materialPicking.title })).toBeInTheDocument();

    released = true;
    await user.click(screen.getByRole('button', { name: '홈으로' }));
    await user.click(await screen.findByRole('link', { name: new RegExp(`^${warehouseLabel}`) }));

    expect(
      await screen.findByRole('link', {
        name: t.workCount.label(messages.materialPicking.title, 1),
      }),
    ).toBeInTheDocument();
    expect(paths.some((path) => path.startsWith('/logistics/material-issue-requests'))).toBe(false);
  });
});
