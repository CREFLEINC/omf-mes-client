import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useNavigate } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider } from '../patterns/session';
import { createStubFetch, jsonResponse, renderWithProviders } from '../test/api-harness';
import { SYNTHETIC_SESSION } from '../test/session-harness';
import { AppLayout } from './layout';

const t = messages.shellNav;
const INSPECTION_ROW = '검사 조회·판정';
const QUALITY_GROUP = '품질 관리';

const Go = ({ to }: { to: string }) => {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => void navigate(to)}>
      옮기기
    </button>
  );
};

interface Setup {
  total?: number | 'fail';
  totalsByType?: Record<string, number>;
  permissions?: string[];
  route?: string;
}

const setup = (options: Setup = {}) => {
  const counted: URL[] = [];
  const { queryClient } = renderWithProviders(
    <SessionProvider>
      <Go to="/logistics/iqc-inspection" />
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
          match: (request) => new URL(request.url).pathname === '/quality/inspection-requests',
          respond: (request) => {
            counted.push(new URL(request.url));
            return options.total === 'fail'
              ? jsonResponse({ message: '' }, { status: 503 })
              : jsonResponse({
                  items: [],
                  page: {
                    page: 1,
                    size: 1,
                    total:
                      options.totalsByType?.[
                        new URL(request.url).searchParams.get('inspectionTypeCode') ?? ''
                      ] ??
                      options.total ??
                      4,
                  },
                });
          },
        },
      ]),
    },
  );
  return { counted, queryClient };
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
  it('US4-1 수 = IQC 목록과 같은 조건(IQC·대기만·size 1)의 page.total, 「검사 조회·판정」 줄에 보인다', async () => {
    const user = userEvent.setup();
    const { counted } = setup();

    await waitFor(() => expect(counted.length).toBeGreaterThan(0));
    const query = counted[0] as URL;
    expect(query.searchParams.get('inspectionTypeCode')).toBe('IQC');
    expect(query.searchParams.get('pendingOnly')).toBe('true');
    expect(query.searchParams.get('size')).toBe('1');

    await user.click(groupToggle(QUALITY_GROUP));
    const row = within(sidebar()).getByRole('link', { name: new RegExp(`^${INSPECTION_ROW}`) });
    expect(await within(row).findByLabelText(t.inspectionPending(4))).toHaveTextContent('4');
  });

  it('PQC · OQC 탭에도 그 검사의 대기 수가 붙고, 사이드바 줄은 세 탭의 합이다(#197 · 2026-10-30)', async () => {
    const { counted } = setup({
      route: '/logistics/iqc-inspection',
      permissions: ['W-01-01', 'W-03-11', 'W-04-03'],
      totalsByType: { IQC: 4, PQC: 12, OQC: 0 },
    });

    const tabs = await screen.findByRole('navigation', { name: INSPECTION_ROW });
    const pqcTab = within(tabs).getByRole('link', { name: /^PQC/ });
    expect(await within(pqcTab).findByLabelText(t.pqcPending(12))).toHaveTextContent('9+');
    const oqcTab = within(tabs).getByRole('link', { name: /^OQC/ });
    expect(within(oqcTab).queryByLabelText(t.oqcPending(0))).toBeNull();
    expect(await within(sidebar()).findByLabelText(t.inspectionPending(16))).toHaveTextContent(
      '9+',
    );
    await waitFor(() =>
      expect(new Set(counted.map((url) => url.searchParams.get('inspectionTypeCode')))).toEqual(
        new Set(['IQC', 'PQC', 'OQC']),
      ),
    );
    expect(counted.every((url) => url.searchParams.get('pendingOnly') === 'true')).toBe(true);
  });

  it('PQC · OQC 화면 권한이 없으면 그 수를 묻지 않는다', async () => {
    const { counted } = setup({ permissions: ['W-01-01', 'W-CO-09'] });

    await waitFor(() => expect(counted.length).toBeGreaterThan(0));
    expect(counted.every((url) => url.searchParams.get('inspectionTypeCode') === 'IQC')).toBe(true);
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
            match: (request) => new URL(request.url).pathname === '/quality/inspection-requests',
            respond: (request) => {
              const url = new URL(request.url);
              if (url.searchParams.get('inspectionTypeCode') === 'IQC') counted.push(url);
              const total = url.searchParams.get('plantId') === '11' ? 0 : 7;
              return jsonResponse({ items: [], page: { page: 1, size: 1, total } });
            },
          },
        ]),
      },
    );

    await waitFor(() => expect(counted.length).toBeGreaterThan(0));
    expect(counted.every((url) => url.searchParams.get('plantId') === '11')).toBe(true);
    const tabs = await screen.findByRole('navigation', { name: INSPECTION_ROW });
    const iqcTab = within(tabs).getByRole('link', { name: /^IQC/ });
    expect(within(iqcTab).queryByLabelText(/IQC/)).not.toBeInTheDocument();
  });
});
