import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { SessionProvider, useSession, type Session } from '../patterns/session';
import { renderWithProviders } from '../test/api-harness';
import { expandAllNavGroups } from '../test/nav-groups';
import { AppLayout } from './layout';

const SYNTHETIC_USER_NAME = '합성 사용자 가';

const sessionFixture = (): Session => ({
  userId: 8101,
  loginId: 'SYN-LOGIN-01',
  userName: SYNTHETIC_USER_NAME,
  scopes: [{ businessUnitId: 8301, plantId: 8401 }],
  mustChangePassword: false,
});

const SignInProbe = () => {
  const { signIn } = useSession();

  return (
    <button
      type="button"
      onClick={() => {
        signIn(sessionFixture());
      }}
    >
      세션 담기
    </button>
  );
};

const renderLayout = (
  children: string,
  options: { expandGroups?: boolean; route?: string } = {},
) => {
  const user = userEvent.setup();

  renderWithProviders(
    <SessionProvider>
      <SignInProbe />
      <AppLayout>{children}</AppLayout>
    </SessionProvider>,
    { session: null, ...(options.route === undefined ? {} : { route: options.route }) },
  );

  if (options.expandGroups !== false) expandAllNavGroups();

  return { user };
};

const navSidebar = (): HTMLElement => screen.getByRole('navigation', { name: '주 메뉴' });

describe('AppLayout', () => {
  const sidebarHrefs = (): (string | null)[] =>
    within(navSidebar())
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));

  const hubTabHrefs = (hubLabel: string): (string | null)[] =>
    within(screen.getByRole('navigation', { name: hubLabel }))
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));

  it('출고 관리 탭 막대가 생산 창고 출고 → 자재 창고 출고 → 자동 보충 설정 → 공급사 반품 → 폐기 및 기타출고 차례다', () => {
    renderLayout('본문 내용', { route: '/logistics/disposal-issue' });

    const tabs = screen.getByRole('navigation', { name: '출고 관리' });

    expect(within(tabs).getByRole('link', { name: '생산 창고 출고' })).toHaveAttribute(
      'href',
      '/production/material-issue-requests',
    );
    expect(within(tabs).getByRole('link', { name: '자재 창고 출고' })).toHaveAttribute(
      'href',
      '/production/warehouse-replenishment',
    );
    expect(within(tabs).getByRole('link', { name: '공급사 반품' })).toHaveAttribute(
      'href',
      '/logistics/supplier-return',
    );
    expect(within(tabs).getByRole('link', { name: '폐기 및 기타출고' })).toHaveAttribute(
      'href',
      '/logistics/disposal-issue',
    );
    expect(hubTabHrefs('출고 관리')).toEqual([
      '/production/material-issue-requests',
      '/production/warehouse-replenishment',
      '/production/material-readiness',
      '/production/warehouse-movements',
      '/logistics/supplier-return',
      '/logistics/disposal-issue',
      '/production/warehouse-replenishment-settings',
    ]);
  });

  it('자재 불출 요청은 생산 관리에 없고 출고 관리의 첫 탭이다', () => {
    renderLayout('본문 내용', { route: '/production/material-issue-requests' });

    const sidebar = navSidebar();
    const production = within(sidebar).getByRole('group', { name: '생산 관리' });
    const purchase = within(sidebar).getByRole('group', { name: '구매 / 자재 관리' });
    const tabs = screen.getByRole('navigation', { name: '출고 관리' });

    expect(within(production).getAllByRole('link').length).toBeGreaterThan(0);
    expect(
      within(production)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).not.toContain('/production/material-issue-requests');
    expect(within(sidebar).queryByRole('link', { name: '추가 출고 요청' })).toBeNull();
    expect(screen.queryByRole('link', { name: '추가 자재 출고 요청' })).toBeNull();

    expect(within(purchase).getByRole('link', { name: '출고 관리' })).toHaveAttribute(
      'href',
      '/production/material-issue-requests',
    );
    const first = within(tabs).getAllByRole('link')[0];

    expect(first).toHaveTextContent(/^생산 창고 출고$/);
    expect(within(tabs).queryByRole('link', { name: '출고 요청' })).toBeNull();
    expect(within(tabs).queryByRole('link', { name: '출고 요청 현황' })).toBeNull();
    expect(first).toHaveAttribute('href', '/production/material-issue-requests');
    expect(first).toHaveAttribute('aria-current', 'page');
  });

  it('사이드바 구매 / 자재 관리 섹션의 맨 뒤에 물류 전표 조회·취소 메뉴가 있다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });
    const links = sidebarHrefs();

    expect(within(sidebar).getByRole('link', { name: '물류 전표 조회·취소' })).toHaveAttribute(
      'href',
      '/logistics/document-progress',
    );
    expect(within(sidebar).queryByRole('link', { name: '물류 문서 진행현황·취소' })).toBeNull();
    expect(links.indexOf('/logistics/document-progress')).toBe(
      links.indexOf('/production/material-issue-requests') + 1,
    );
    expect(links.indexOf('/logistics/iqc-inspection')).toBe(
      links.indexOf('/logistics/document-progress') + 1,
    );
    expect(links.indexOf('/logistics/document-progress')).toBeLessThan(
      links.indexOf('/approval/inbox'),
    );
  });

  it('US5-2·Q17·Q21 영업 / 출하 관리 섹션(출하지시 → 예정 → 반품 갈래)이 생산 관리 뒤·업무함 앞에 있다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });
    const links = sidebarHrefs();

    expect(within(sidebar).getByText('영업 / 출하 관리')).toBeInTheDocument();
    expect(within(sidebar).queryByRole('link', { name: '수주정보 조회 (ERP)' })).toBeNull();
    expect(within(sidebar).getByRole('link', { name: '출하작업지시 생성' })).toHaveAttribute(
      'href',
      '/shipment/shipment-request-create',
    );
    expect(within(sidebar).getByRole('link', { name: '출하 예정 목록' })).toHaveAttribute(
      'href',
      '/shipment/shipment-schedule',
    );
    expect(within(sidebar).queryByRole('link', { name: '출하 처리' })).toBeNull();
    expect(links).not.toContain('/shipment/shipment-processing');
    expect(within(sidebar).queryByRole('link', { name: '긴급 직행 출하 처리' })).toBeNull();
    expect(within(sidebar).queryByRole('link', { name: '출하 내역' })).toBeNull();
    expect(links).not.toContain('/shipment/expedited-shipment');
    expect(links).not.toContain('/shipment/shipment-confirm');
    expect(within(sidebar).getByRole('link', { name: '반품·클레임' })).toHaveAttribute(
      'href',
      '/shipment/return-receipts',
    );

    expect(links.indexOf('/shipment/shipment-request-create')).toBe(
      links.indexOf('/production/work-order-close') + 1,
    );
    expect(links.indexOf('/shipment/shipment-schedule')).toBe(
      links.indexOf('/shipment/shipment-request-create') + 1,
    );
    expect(links.indexOf('/shipment/oqc-inspection')).toBeLessThan(
      links.indexOf('/shipment/shipment-request-create'),
    );
    expect(links.indexOf('/shipment/product-stock-status')).toBe(
      links.indexOf('/shipment/shipment-schedule') + 1,
    );
    expect(links.indexOf('/shipment/return-receipts')).toBe(
      links.indexOf('/shipment/product-stock-status') + 1,
    );
    expect(links.indexOf('/approval/inbox')).toBe(links.indexOf('/shipment/return-receipts') + 1);
  });

  it('반품·클레임 탭 막대가 입고 등록 → 판정 의뢰 차례다', () => {
    renderLayout('본문 내용', { route: '/shipment/return-receipts' });

    const tabs = screen.getByRole('navigation', { name: '반품·클레임' });

    expect(within(tabs).getByRole('link', { name: '반품·클레임 입고 등록' })).toHaveAttribute(
      'href',
      '/shipment/return-receipts',
    );
    expect(within(tabs).getByRole('link', { name: '재작업/폐기 판정 의뢰' })).toHaveAttribute(
      'href',
      '/shipment/disposition-requests',
    );
    expect(hubTabHrefs('반품·클레임')).toEqual([
      '/shipment/return-receipts',
      '/shipment/disposition-requests',
    ]);
  });

  it('생산 관리 섹션의 작업계획·배포·진행·마감이 업무 순서대로 있다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });
    const links = sidebarHrefs();

    expect(within(sidebar).getByText('생산 관리')).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: '작업계획' })).toHaveAttribute(
      'href',
      '/production/production-orders',
    );
    expect(within(sidebar).queryByRole('link', { name: 'ERP W/O 변경 확인' })).toBeNull();
    expect(links).not.toContain('/production/po-change-review');
    expect(links).not.toContain('/production/production-plans');
    expect(links).not.toContain('/production/work-order-assignments');
    expect(links).not.toContain('/production/work-order-release');
    expect(within(sidebar).getByRole('link', { name: 'W/O 마감' })).toHaveAttribute(
      'href',
      '/production/work-order-close',
    );
    expect(within(sidebar).queryByRole('link', { name: '긴급 W/O 발행' })).toBeNull();
    expect(links).not.toContain('/production/emergency-work-orders');
    expect(within(sidebar).getByRole('link', { name: 'W/O 진행현황 조회' })).toHaveAttribute(
      'href',
      '/production/work-order-progress',
    );
    expect(links.indexOf('/production/production-orders')).toBe(
      links.indexOf('/quality/lot-status') + 1,
    );
    expect(links.indexOf('/production/work-order-progress')).toBe(
      links.indexOf('/production/production-orders') + 1,
    );
    expect(within(sidebar).getByRole('link', { name: '자재 기준 생산 추적' })).toHaveAttribute(
      'href',
      '/production/material-trace',
    );
    expect(within(sidebar).getByRole('link', { name: '제품 기준 역추적' })).toHaveAttribute(
      'href',
      '/production/product-trace',
    );
    expect(within(sidebar).queryByRole('link', { name: 'LOT 생산 이력 조회' })).toBeNull();
    expect(links.indexOf('/production/material-trace')).toBe(
      links.indexOf('/production/work-order-progress') + 1,
    );
    expect(links.indexOf('/production/product-trace')).toBe(
      links.indexOf('/production/material-trace') + 1,
    );
    expect(links.indexOf('/production/work-order-close')).toBe(
      links.indexOf('/production/product-trace') + 1,
    );
    expect(links.indexOf('/shipment/shipment-request-create')).toBe(
      links.indexOf('/production/work-order-close') + 1,
    );
  });

  const UNSECTIONED_LINKS = ['/dashboard'];

  const SECTION_LABELS = [
    '구매 / 자재 관리',
    '품질 관리',
    '생산 관리',
    '영업 / 출하 관리',
    '업무함',
    '기준정보 관리',
    '시스템 관리',
  ];

  it('사이드바 전체의 항목 순서와 경로가 그대로다', () => {
    renderLayout('본문 내용');

    expect(sidebarHrefs()).toEqual([
      '/dashboard',
      '/logistics/inbound-schedule',
      '/logistics/stock-status',
      '/production/material-issue-requests',
      '/logistics/document-progress',
      '/logistics/iqc-inspection',
      '/master-data/inspection-standard',
      '/master-data/xrf-materials',
      '/master-data/defect-cause-code',
      '/quality/inspection-results',
      '/quality/lot-status',
      '/production/production-orders',
      '/production/work-order-progress',
      '/production/material-trace',
      '/production/product-trace',
      '/production/work-order-close',
      '/shipment/shipment-request-create',
      '/shipment/shipment-schedule',
      '/shipment/product-stock-status',
      '/shipment/return-receipts',
      '/approval/inbox',
      '/notification/center',
      '/notification/notices',
      '/master-data/item-extended-attrs',
      '/master-data/routing',
      '/equipment/master',
      '/equipment/tool-master',
      '/equipment/gauge-master',
      '/master-data/warehouse-location',
      '/equipment/work-calendar',
      '/master-data/shifts',
      '/master-data/integration-sync',
      '/system/users-roles',
      '/system/approval-route',
      '/notification/recipient-settings',
      '/notification/handover-settings',
      '/notification/zalo-connection',
      '/notification/dispatch-history',
      '/master-data/common-code',
      '/system/plant-working-days',
      '/system/auto-close-setting',
      '/system/terminal-process-map',
    ]);
  });
});

describe('AppLayout — 화면 검색', () => {
  const searchBox = (): HTMLElement =>
    within(navSidebar()).getByRole('searchbox', { name: messages.shellNav.search.label });

  const visibleLinkNames = (): string[] =>
    within(navSidebar())
      .getAllByRole('link')
      .map((link) => link.textContent ?? '');

  it('묶음 이름이 걸려도 이름이 걸린 첫 탭이 따로 선다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await user.type(searchBox(), '출고');

    expect(within(navSidebar()).getByRole('link', { name: '생산 창고 출고' })).toHaveAttribute(
      'href',
      '/production/material-issue-requests',
    );
  });
});

describe('셸 — 기능 권한으로 사이드바 거르기', () => {
  const SignInWithPermissions = ({ permissions }: { permissions?: string[] }) => {
    const { signIn } = useSession();

    return (
      <button
        type="button"
        onClick={() => {
          signIn(
            permissions === undefined ? sessionFixture() : { ...sessionFixture(), permissions },
          );
        }}
      >
        권한 담기
      </button>
    );
  };

  const renderWithPermissions = async (
    permissions?: string[],
    options: { route?: string; expandGroups?: boolean } = {},
  ) => {
    const { route } = options;
    const user = userEvent.setup();

    renderWithProviders(
      <SessionProvider>
        <SignInWithPermissions {...(permissions === undefined ? {} : { permissions })} />
        <AppLayout>본문 내용</AppLayout>
      </SessionProvider>,
      { session: null, ...(route === undefined ? {} : { route }) },
    );

    await user.click(screen.getByRole('button', { name: '권한 담기' }));
    if (options.expandGroups ?? route === undefined) expandAllNavGroups();

    return { user };
  };

  const hasMenu = (label: string): boolean =>
    within(navSidebar())
      .getAllByRole('link')
      .some((link) => (link.textContent ?? '').endsWith(label));

  it('탭 막대에는 볼 수 있는 탭만 선다', async () => {
    await renderWithPermissions(['W-02-11', 'W-02-12'], {
      route: '/production/material-issue-requests',
    });

    expect(hubTabHrefsOf('출고 관리')).toEqual([
      '/production/material-issue-requests',
      '/production/warehouse-replenishment',
      '/production/material-readiness',
      '/production/warehouse-movements',
      '/production/warehouse-replenishment-settings',
    ]);
  });
});

const hubTabHrefsOf = (hubLabel: string): (string | null)[] =>
  within(screen.getByRole('navigation', { name: hubLabel }))
    .getAllByRole('link')
    .map((link) => link.getAttribute('href'));

describe('AppLayout — 탭 묶음 검색', () => {
  const searchBox = (): HTMLElement =>
    within(navSidebar()).getByRole('searchbox', { name: messages.shellNav.search.label });

  it('여러 묶음의 탭이 검색 결과에 제 이름으로 선다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await user.type(searchBox(), '폐기');

    expect(within(navSidebar()).getByRole('link', { name: '폐기 및 기타출고' })).toHaveAttribute(
      'href',
      '/logistics/disposal-issue',
    );
    expect(
      within(navSidebar()).getByRole('link', { name: '재작업/폐기 판정 의뢰' }),
    ).toHaveAttribute('href', '/shipment/disposition-requests');
    expect(within(navSidebar()).queryByRole('link', { name: '폐기 처리' })).toBeNull();
  });
});
