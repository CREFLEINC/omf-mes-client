import type { components } from '@omf-mes/api-client';
import { createApiClient } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiClientProvider } from '../patterns/api-context';
import { OutboxProvider } from '../patterns/outbox';
import { TaskDraftProvider } from '../patterns/task-draft';
import { WorkerSessionProvider, useWorkerSession } from '../patterns/worker-session';
import { createTestQueryClient, jsonResponse, type StubFetch } from '../test/api-harness';
import { ShellHome } from './shell-home';
import { WORK_COUNT_INTERVAL_MS } from './work-counts';

type TerminalWorkCounts = components['schemas']['TerminalWorkCounts'];

const t = messages.shellHome;

const token = vi.hoisted(() => ({ value: null as string | null }));
vi.mock('../patterns/device-token', () => ({ currentDeviceToken: () => token.value }));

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
  waitingIssues?: number;
  warehouseName?: string | null;
  warehouse?: { code: string; typeCode: string };
  terminal?: 'offline' | 'refused';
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
      if (options.terminal === 'offline') throw new TypeError('Failed to fetch');
      if (options.terminal === 'refused') return jsonResponse({ message: '' }, { status: 403 });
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
    if (pathname === '/logistics/picking-orders') {
      const total = options.waitingIssues ?? 0;
      return jsonResponse({
        items: Array.from({ length: total }, (_, index) => ({
          pickingOrderId: index + 1,
          sourceDocumentTypeCode: 'MATERIAL_ISSUE_REQUEST',
        })),
        page: { page: 1, size: 100, total },
      });
    }
    throw new Error(`스텁에 없는 요청입니다: ${request.method} ${request.url}`);
  };

  const Shell = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={createTestQueryClient()}>
      <ApiClientProvider client={createApiClient({ baseUrl: 'http://api.test', fetch })}>
        <MemoryRouter initialEntries={['/screens']}>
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
        <Route path="*" element={<p>작업 화면</p>} />
      </Routes>
    </Shell>,
  );
  return { counted, paths };
};

const pickingTitle = messages.materialPicking.title;
const pickingName = new RegExp(`^${pickingTitle}`);

beforeEach(() => {
  token.value = null;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('모바일 홈 남은 작업 배지(피처 002)', () => {
  it('US3-1 홈의 작업 줄에 그 작업의 수가 선다', async () => {
    setup();

    const picking = await screen.findByRole('link', {
      name: t.workCount.label(messages.materialPicking.title, 3),
    });
    expect(within(picking).getByText('3')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: t.workCount.label(messages.putaway.title, 2) }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: messages.physicalCount.title })).toBeInTheDocument();
  });

  it('피킹하고 아직 출고하지 않은 요청 수가 자재 출고 줄에 선다', async () => {
    setup({ waitingIssues: 2 });

    expect(
      await screen.findByRole('link', {
        name: t.workCount.label(messages.materialPicking.issueScreen.title, 2),
      }),
    ).toBeInTheDocument();
  });

  it('US3-2 12건이면 「9+」로 보이고 접근 이름은 12건이다', async () => {
    setup({ counts: { ...COUNTS, materialPicking: 12 } });

    const picking = await screen.findByRole('link', {
      name: t.workCount.label(messages.materialPicking.title, 12),
    });
    expect(within(picking).getByText('9+')).toBeInTheDocument();
  });

  it('US3-3 0건이면 배지가 없다', async () => {
    const { counted } = setup({
      counts: { putaway: 0, materialPicking: 0, stockTransferArrival: 0, shipmentPicking: 0 },
    });

    await waitFor(() => expect(counted).toHaveLength(1));
    expect(screen.getByRole('link', { name: pickingTitle })).toBeInTheDocument();
    expect(document.querySelector('.shell-home__badge')).toBeNull();
  });

  it('FR-018 조회가 실패하면 배지를 숨기고 오류 문구 없이 작업은 그대로 누를 수 있다', async () => {
    const user = userEvent.setup();
    const { counted } = setup({ counts: 'fail' });

    await waitFor(() => expect(counted).toHaveLength(1));
    expect(document.querySelector('.shell-home__badge')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(screen.getByRole('link', { name: pickingTitle }));
    expect(await screen.findByText('작업 화면')).toBeInTheDocument();
  });

  it('배지는 브랜드 빨강이다', async () => {
    setup();

    const picking = await screen.findByRole('link', {
      name: t.workCount.label(messages.materialPicking.title, 3),
    });
    const badge = within(picking).getByText('3');
    expect(badge.className).toMatch(/primary/);
    expect(badge.className).not.toMatch(/neutral|error/);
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

    await user.click(screen.getByRole('link', { name: pickingName }));
    await screen.findByText('작업 화면');
    await user.click(screen.getByRole('button', { name: '홈으로' }));
    await waitFor(() => expect(counted).toHaveLength(3));
  });

  it('US3-7 사번을 넣기 전에는 수를 묻지 않는다', async () => {
    const { counted } = setup({ signedIn: false });

    await screen.findByRole('link', { name: pickingTitle });
    expect(counted).toHaveLength(0);
    expect(document.querySelector('.shell-home__badge')).toBeNull();
  });

  it('자재 창고에 연결된 기기에는 생산창고 출고가 목록에 없다(사용자 지시 2026-12-02)', async () => {
    token.value = tokenFor(9001);
    const { paths } = setup({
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

  const reopenAfterProductWarehouse = async (
    terminal: 'offline' | 'refused',
    terminalId = 9001,
  ) => {
    token.value = tokenFor(9001);
    setup({ warehouseName: '합성 완제품창고', warehouse: { code: 'S310', typeCode: 'PRODUCT' } });
    await waitFor(() =>
      expect(localStorage.getItem('omf-mes:last-terminal-warehouse')).toContain('S310'),
    );
    cleanup();
    token.value = tokenFor(terminalId);
    const { paths } = setup({ terminal });
    await waitFor(() => expect(paths).toContain(`/mdm/terminals/${String(terminalId)}`));
    await screen.findByRole('link', { name: new RegExp(messages.productPicking.title) });
  };
  const productionIssueLink = () =>
    screen.queryByRole('link', { name: new RegExp(messages.productionIssue.title) });

  it('통신이 끊긴 채 다시 열어도 마지막으로 확인한 창고의 작업만 보인다', async () => {
    await reopenAfterProductWarehouse('offline');

    expect(productionIssueLink()).toBeNull();
  });

  it('다른 단말로 바뀌었으면 앞 단말의 창고를 쓰지 않는다', async () => {
    await reopenAfterProductWarehouse('offline', 9002);

    expect(productionIssueLink()).toBeInTheDocument();
  });

  it('서버가 단말 조회를 거절하면 기억한 창고를 쓰지 않는다', async () => {
    await reopenAfterProductWarehouse('refused');

    await waitFor(() => expect(productionIssueLink()).toBeInTheDocument());
  });

  it('완제품 창고에 연결된 기기에는 자재 · 생산 창고 작업이 목록에 없다', async () => {
    token.value = tokenFor(9001);
    setup({
      warehouseName: '합성 완제품창고',
      warehouse: { code: 'S310', typeCode: 'PRODUCT' },
    });

    await waitFor(() => {
      expect(screen.queryByRole('link', { name: pickingName })).toBeNull();
    });
    expect(
      screen.queryByRole('link', { name: new RegExp(messages.productionIssue.title) }),
    ).toBeNull();
    expect(
      screen.getByRole('link', { name: new RegExp(messages.productPicking.title) }),
    ).toBeInTheDocument();
  });

  it('생산 창고에 연결된 기기에는 생산창고 출고가 목록에 있다', async () => {
    token.value = tokenFor(9001);
    setup({
      warehouseName: '합성 생산창고',
      warehouse: { code: 'S210', typeCode: 'PRODUCTION' },
    });

    expect(
      await screen.findByRole('link', { name: new RegExp(messages.productionIssue.title) }),
    ).toBeInTheDocument();
  });

  it('생산 창고에 연결된 기기에는 자재 입고에 받을 요청과 도착할 재고 이동 건수를 더해 보이고, 재고 이동에도 도착할 건수를 붙인다', async () => {
    token.value = tokenFor(9001);
    setup({
      warehouseName: '합성 생산창고',
      warehouse: { code: 'S210', typeCode: 'PRODUCTION' },
      counts: { ...COUNTS, shopfloorReceiptOrder: 4 },
    });

    const receipt = await screen.findByRole('link', {
      name: t.workCount.label(messages.shopfloorReceipt.title, 6),
    });
    expect(within(receipt).getByText('6')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: t.workCount.label(messages.stockTransfer.title, 2) }),
    ).toBeInTheDocument();
  });

  it('자재 입고 건수는 출고 전표 수가 아니라 받을 요청 수다', async () => {
    token.value = tokenFor(9001);
    setup({
      warehouseName: '합성 생산창고',
      warehouse: { code: 'S210', typeCode: 'PRODUCTION' },
      counts: {
        ...COUNTS,
        shopfloorReceipt: 9,
        shopfloorReceiptPartial: 2,
        shopfloorReceiptOrder: 4,
      },
    });

    const receipt = await screen.findByRole('link', {
      name: t.workCount.label(messages.shopfloorReceipt.title, 6),
    });
    expect(within(receipt).getByText('6')).toBeInTheDocument();
  });

  it('생산 창고에 연결된 기기에는 반납 입고에 입고 안 된 생산 POP 반납 LOT 수를 붙인다(#3115)', async () => {
    token.value = tokenFor(9001);
    setup({
      warehouseName: '합성 생산창고',
      warehouse: { code: 'S210', typeCode: 'PRODUCTION' },
      counts: { ...COUNTS, materialReturn: 5 },
    });

    const returns = await screen.findByRole('link', {
      name: t.workCount.label(messages.materialReturn.pda.title, 5),
    });
    expect(within(returns).getByText('5')).toBeInTheDocument();
  });

  it('창고가 자재 창고인 기기에는 도착할 재고 이동 건수를 재고 이동에 붙인다', async () => {
    token.value = tokenFor(9001);
    setup({
      warehouseName: '합성 자재창고',
      warehouse: { code: 'S110', typeCode: 'MATERIAL' },
    });

    expect(
      await screen.findByRole('link', {
        name: t.workCount.label(messages.stockTransfer.title, 2),
      }),
    ).toBeInTheDocument();
  });

  it('홈 본문에는 창고 줄을 두지 않는다(창고는 앱바에만)', async () => {
    token.value = tokenFor(9001);
    const { paths } = setup({
      warehouseName: '합성 자재창고 A',
      warehouse: { code: 'S110', typeCode: 'MATERIAL' },
    });

    await screen.findByRole('link', { name: pickingName });
    await waitFor(() => {
      expect(paths).toContain('/mdm/warehouses');
    });
    expect(screen.queryByText('합성 자재창고 A (S110)')).toBeNull();
  });
});

describe('모바일 홈 배지 — 출고 요청 대기 · 배포(피처 003)', () => {
  it('US1-4 대기 요청은 피킹 배지에 세지 않고, 배포되면 다시 받을 때 센다 — 화면은 출고 요청을 따로 세지 않는다', async () => {
    const user = userEvent.setup();
    let released = false;
    const { paths } = setup({
      counts: () => ({ ...COUNTS, materialPicking: released ? 1 : 0 }),
    });

    await screen.findByRole('link', { name: t.workCount.label(messages.putaway.title, 2) });
    expect(screen.getByRole('link', { name: messages.materialPicking.title })).toBeInTheDocument();

    released = true;
    await user.click(screen.getByRole('link', { name: messages.materialPicking.title }));
    await screen.findByText('작업 화면');
    await user.click(screen.getByRole('button', { name: '홈으로' }));

    expect(
      await screen.findByRole('link', {
        name: t.workCount.label(messages.materialPicking.title, 1),
      }),
    ).toBeInTheDocument();
    expect(paths.some((path) => path.startsWith('/logistics/material-issue-requests'))).toBe(false);
  });
});
