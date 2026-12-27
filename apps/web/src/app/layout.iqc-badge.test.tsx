import { messages } from '@omf-mes/i18n';
import type { PendingCounts } from '@omf-mes/api-client';
import { useMutation } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useNavigate } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider } from '../patterns/session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../test/api-harness';
import { SYNTHETIC_SESSION } from '../test/session-harness';
import { AppLayout } from './layout';
import { PENDING_COUNTS_AFTER_SAVE_MS, PENDING_COUNTS_FRESH_MS } from './pending-counts';

const t = messages.shellNav;
const INSPECTION_ROW = '검사 조회·판정';
const QUALITY_GROUP = '품질 관리';

const Go = ({ to, label }: { to: string; label: string }) => {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => void navigate(to)}>
      {label}
    </button>
  );
};

const COUNTS_PATH = '/app/pending-counts';

interface Setup {
  counts?: Partial<PendingCounts>;
  permissions?: string[];
  route?: string;
}

const setup = (options: Setup = {}) => {
  const counted: URL[] = [];
  const save = { run: async (): Promise<void> => undefined };
  const Save = () => {
    const { mutateAsync } = useMutation({ mutationFn: async () => undefined });
    save.run = mutateAsync;
    return null;
  };
  renderWithProviders(
    <SessionProvider>
      <Go to="/logistics/iqc-inspection" label="옮기기" />
      <Go to="/approval/inbox" label="메뉴로" />
      <Save />
      <AppLayout>본문</AppLayout>
    </SessionProvider>,
    {
      session: {
        ...SYNTHETIC_SESSION,
        permissions: options.permissions ?? ['W-01-01', 'W-CO-09'],
      },
      route: options.route ?? '/approval/inbox',
      fetch: createStubFetch([
        {
          match: (request) => new URL(request.url).pathname === COUNTS_PATH,
          respond: (request) => {
            counted.push(new URL(request.url));
            return jsonResponse({ iqc: 4, unreadNotifications: 0, ...options.counts });
          },
        },
      ]),
    },
  );
  return { counted, save: () => save.run() };
};

const sidebar = () => screen.getByRole('navigation', { name: '주 메뉴' });
const groupToggle = (label: string): HTMLElement => {
  const found = within(sidebar())
    .getAllByRole('button')
    .find((button) => (button.getAttribute('aria-label') ?? '').startsWith(`${label} (`));
  if (found === undefined) throw new Error(`「${label}」 묶음의 손잡이가 없습니다`);
  return found;
};

afterEach(() => {
  vi.useRealTimers();
});

describe('관리웹 IQC 대기 배지(피처 002)', () => {
  it('IQC 대기 수가 「검사 조회·판정」 줄에 보인다', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(groupToggle(QUALITY_GROUP));
    const row = within(sidebar()).getByRole('link', { name: new RegExp(`^${INSPECTION_ROW}`) });
    expect(await within(row).findByLabelText(t.inspectionPending(4))).toHaveTextContent('4');
  });

  it('PQC · OQC 탭에도 그 검사의 대기 수가 붙고, 사이드바 줄은 세 탭의 합이다(#197 · 2026-10-30)', async () => {
    const { counted } = setup({
      route: '/logistics/iqc-inspection',
      permissions: ['W-01-01', 'W-03-11', 'W-04-03'],
      counts: { iqc: 4, pqc: 12, oqc: 0 },
    });

    const tabs = await screen.findByRole('navigation', { name: INSPECTION_ROW });
    const pqcTab = within(tabs).getByRole('link', { name: /^PQC/ });
    expect(await within(pqcTab).findByLabelText(t.pqcPending(12))).toHaveTextContent('9+');
    const oqcTab = within(tabs).getByRole('link', { name: /^OQC/ });
    expect(within(oqcTab).queryByLabelText(t.oqcPending(0))).toBeNull();
    expect(await within(sidebar()).findByLabelText(t.inspectionPending(16))).toHaveTextContent(
      '9+',
    );
    expect(counted).toHaveLength(1);
  });

  it('화면 권한이 없는 검사는 서버가 건수를 줘도 더하지 않는다', async () => {
    const user = userEvent.setup();
    setup({ counts: { iqc: 4, pqc: 3, oqc: 2 } });

    await user.click(groupToggle(QUALITY_GROUP));
    expect(await within(sidebar()).findByLabelText(t.inspectionPending(4))).toBeInTheDocument();
  });

  it('메뉴를 옮겨도 30초 안이면 다시 묻지 않고, 지났으면 한 번 묻는다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { counted } = setup();
    await waitFor(() => expect(counted).toHaveLength(1));
    await act(async () => vi.advanceTimersByTimeAsync(0));

    await user.click(screen.getByRole('button', { name: '옮기기' }));
    expect(counted).toHaveLength(1);

    await act(async () => vi.advanceTimersByTimeAsync(PENDING_COUNTS_FRESH_MS));
    expect(counted).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: '메뉴로' }));
    await waitFor(() => expect(counted).toHaveLength(2));
  });

  it('저장 여러 건이 잇달아 끝나면 배지를 한 번만 다시 센다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { counted, save } = setup();
    await waitFor(() => expect(counted).toHaveLength(1));

    await act(async () => {
      await save();
      await save();
      await vi.advanceTimersByTimeAsync(PENDING_COUNTS_AFTER_SAVE_MS);
    });
    await waitFor(() => expect(counted).toHaveLength(2));
    await act(async () => vi.advanceTimersByTimeAsync(PENDING_COUNTS_AFTER_SAVE_MS));
    expect(counted).toHaveLength(2);
  });

  it('부품 공장만 범위인 계정은 IQC 탭이 여는 부품 화면처럼 그 공장 의뢰만 센다(#225)', async () => {
    const counted: URL[] = [];
    renderWithProviders(
      <SessionProvider>
        <AppLayout>본문</AppLayout>
      </SessionProvider>,
      {
        session: {
          ...SYNTHETIC_SESSION,
          permissions: ['W-01-01', 'W-03-11', 'W-04-03'],
          scopes: [{ businessUnitId: 1, plantId: 11 }],
        },
        route: '/logistics/iqc-inspection',
        fetch: createStubFetch([
          {
            match: (request) => new URL(request.url).pathname === '/mdm/code-values',
            respond: () =>
              jsonResponse({ items: [{ code: 'PL13' }], page: { page: 1, size: 100, total: 1 } }),
          },
          {
            match: (request) => new URL(request.url).pathname === '/mdm/plants',
            respond: () =>
              jsonResponse({
                items: [
                  { plantId: 11, plantCode: 'PL11', plantName: 'Parts Plant', businessUnitId: 1 },
                  { plantId: 13, plantCode: 'PL13', plantName: 'OA Plant', businessUnitId: 1 },
                ],
                page: { page: 1, size: 100, total: 2 },
              }),
          },
          {
            match: (request) => new URL(request.url).pathname === COUNTS_PATH,
            respond: (request) => {
              counted.push(new URL(request.url));
              return jsonResponse({ iqc: 0, pqc: 7, oqc: 7, unreadNotifications: 0 });
            },
          },
        ]),
      },
    );

    await waitFor(() => expect(counted.length).toBeGreaterThan(0));
    expect(counted.every((url) => url.searchParams.get('iqcPlantIds') === '11')).toBe(true);
    const tabs = await screen.findByRole('navigation', { name: INSPECTION_ROW });
    const iqcTab = within(tabs).getByRole('link', { name: /^IQC/ });
    expect(within(iqcTab).queryByLabelText(/IQC/)).not.toBeInTheDocument();
  });
});
