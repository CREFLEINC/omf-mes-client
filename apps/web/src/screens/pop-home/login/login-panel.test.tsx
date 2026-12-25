import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PopLoginDialog } from './login-panel';
import type { WorkerResponse } from './verify';
import { PopRegistrationProvider } from '../../../patterns/pop-registration';
import { rememberPopViewMode } from '../../../patterns/pop-view-mode';
import { setWorkerSession, useWorkerSession } from '../../../patterns/worker-session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../../test/api-harness';

const closed = vi.fn();

const t = messages.workerAssignment;

afterEach(() => {
  setWorkerSession(null);
  closed.mockClear();
});

const workerOf = (over: Partial<WorkerResponse> = {}): WorkerResponse => ({
  workerId: 1001,
  workerNo: '900028',
  workerName: '김작업',
  businessUnitId: 1,
  plantId: 10,
  statusCode: 'ACTIVE',
  isActive: true,
  ...over,
});

const Probe = () => {
  const session = useWorkerSession();
  const location = useLocation();

  return (
    <>
      <output aria-label="현재 작업자">{session?.worker.workerName ?? ''}</output>
      <output aria-label="지정 시각">{session?.assignedAt ?? ''}</output>
      <output aria-label="다른 공장">{String(session?.isOtherPlant ?? '')}</output>
      <output aria-label="현재 경로">{location.pathname}</output>
    </>
  );
};

const workersRoute = (items: WorkerResponse[], queries: URL[] = []) => ({
  match: (request: Request) => new URL(request.url).pathname === '/mdm/workers',
  respond: (request: Request) => {
    queries.push(new URL(request.url));
    return jsonResponse({ items, page: { page: 1, size: 2, total: items.length } });
  },
});

const renderLogin = (items: WorkerResponse[] = [workerOf()]) => {
  const queries: URL[] = [];

  renderWithProviders(
    <PopRegistrationProvider>
      <PopLoginDialog onClose={closed} />
      <Probe />
    </PopRegistrationProvider>,
    { fetch: createStubFetch([workersRoute(items, queries)]), route: '/pop/home' },
  );

  return { queries };
};

const current = () => screen.getByRole('status', { name: '현재 작업자' });

const typeWorkerNo = async (digits: string) => {
  const keypad = screen.getByRole('group', { name: messages.popUniform.keypad.region });

  for (const digit of digits) {
    await userEvent.click(within(keypad).getByRole('button', { name: digit }));
  }
};

const submit = () => userEvent.click(screen.getByRole('button', { name: t.input.submit }));

describe('홈 사번 입력 — 인증이 아니라 귀속', () => {
  it('6자리 숫자가 아니면 확인을 눌렀을 때 다시 입력하라고 안내한다', async () => {
    const { queries } = renderLogin();

    await typeWorkerNo('90028');
    expect(screen.queryByText(t.input.unusual)).not.toBeInTheDocument();

    await submit();

    expect(await screen.findByText(t.input.unusual)).toBeInTheDocument();
    expect(queries).toHaveLength(0);
  });
});

describe('홈 사번 입력 — 확인', () => {
  it('사번 정확 일치로 묻고 비재직도 함께 받는다', async () => {
    const { queries } = renderLogin();

    await typeWorkerNo('900028');
    await submit();

    await waitFor(() => expect(queries).toHaveLength(1));
    expect(queries[0]?.searchParams.get('workerNo')).toBe('900028');
    expect(queries[0]?.searchParams.get('includeInactive')).toBe('true');
  });

  it('확인하면 단말의 현재 작업자로 정하고 창을 닫는다(주소는 그대로)', async () => {
    renderLogin();

    expect(screen.queryByRole('heading', { level: 3 })).toBeNull();
    await typeWorkerNo('900028');
    await submit();

    await waitFor(() => expect(current()).toHaveTextContent('김작업'));
    expect(closed).toHaveBeenCalledOnce();
    expect(screen.getByRole('status', { name: '현재 경로' })).toHaveTextContent('/pop/home');
  });

  it('[닫기]는 정하지 않고 창을 닫는다', async () => {
    renderLogin();

    await typeWorkerNo('900028');
    await userEvent.click(screen.getByRole('button', { name: messages.common.close }));

    expect(closed).toHaveBeenCalledOnce();
    expect(current()).toHaveTextContent('');
  });

  it('미등록이면 거부하고 미등록 문구를 낸다', async () => {
    renderLogin([]);

    await typeWorkerNo('900028');
    await submit();

    expect(await screen.findByText(t.error.unknown)).toBeInTheDocument();
    expect(current()).toHaveTextContent('');
    expect(closed).not.toHaveBeenCalled();
  });

  it('사번 칸에 치고 Enter 를 누르면 [사번 확인]처럼 확인한다', async () => {
    const { queries } = renderLogin();

    await userEvent.type(screen.getByLabelText(t.input.workerNo), '900028{Enter}');

    await waitFor(() => expect(current()).toHaveTextContent('김작업'));
    expect(queries).toHaveLength(1);
    expect(queries[0]?.searchParams.get('workerNo')).toBe('900028');
    expect(closed).toHaveBeenCalledOnce();
  });

  it('사번 칸이 비었으면 Enter 로 아무것도 묻지 않는다', async () => {
    const { queries } = renderLogin();

    await userEvent.type(screen.getByLabelText(t.input.workerNo), '{Enter}');

    expect(queries).toHaveLength(0);
    expect(screen.queryByText(t.input.unusual)).not.toBeInTheDocument();
  });
});

describe('홈 사번 입력 PC 모드', () => {
  afterEach(() => {
    globalThis.localStorage.clear();
  });

  it('창이 열리면 바로 키보드로 입력하고, 틀린 사번은 이어서 다시 입력해 확인한다', async () => {
    rememberPopViewMode('pc');
    const user = userEvent.setup();
    const { queries } = renderLogin();

    await user.keyboard('90028{Enter}');
    expect(await screen.findByText(t.input.unusual)).toBeInTheDocument();
    expect(queries).toHaveLength(0);

    await user.keyboard('900028{Enter}');
    await waitFor(() => expect(current()).toHaveTextContent('김작업'));
    expect(queries[0]?.searchParams.get('workerNo')).toBe('900028');
    expect(closed).toHaveBeenCalledOnce();
  });
});
