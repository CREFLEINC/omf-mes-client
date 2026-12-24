import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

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

const topbar = (): HTMLElement => screen.getByRole('banner');

const openSessionMenu = async (user: {
  click: (element: Element) => Promise<void>;
}): Promise<HTMLElement> => {
  const trigger = within(topbar()).getByRole('button', { name: SYNTHETIC_USER_NAME });
  await user.click(trigger);
  const panel = document.getElementById(trigger.getAttribute('aria-controls') ?? '');
  if (panel === null) throw new Error('이름 메뉴가 펼쳐지지 않았습니다');
  return panel;
};

const navSidebar = (): HTMLElement => screen.getByRole('navigation', { name: '주 메뉴' });

const groupToggle = (label: string): HTMLElement => {
  const found = within(navSidebar())
    .getAllByRole('button')
    .find((button) => (button.getAttribute('aria-label') ?? '').startsWith(`${label} (`));

  if (found === undefined) throw new Error(`「${label}」 묶음의 손잡이를 찾지 못했습니다`);

  return found;
};

describe('AppLayout', () => {
  const sidebarHrefs = (): (string | null)[] =>
    within(navSidebar())
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));

  const hubTabHrefs = (hubLabel: string): (string | null)[] =>
    within(screen.getByRole('navigation', { name: hubLabel }))
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));

  it('사이드바에 기준정보 관리 섹션의 창고·위치 묶음이 창고·Location 주소로 보인다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });

    expect(within(sidebar).getByText('기준정보 관리')).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: '창고·위치' })).toHaveAttribute(
      'href',
      '/master-data/warehouse-location',
    );
    expect(within(sidebar).queryByRole('link', { name: '창고·Location' })).toBeNull();
  });

  it('창고·위치 탭 막대에 적치 규칙이 없고 창고 배치도가 창고·Location 바로 뒤에 있다', () => {
    renderLayout('본문 내용', { route: '/master-data/warehouse-location' });

    const tabs = screen.getByRole('navigation', { name: '창고·위치' });
    const links = hubTabHrefs('창고·위치');

    expect(within(tabs).queryByRole('link', { name: '적치 규칙' })).toBeNull();
    expect(links).not.toContain('/master-data/putaway-rule');
    expect(links.indexOf('/master-data/warehouse-layout')).toBe(
      links.indexOf('/master-data/warehouse-location') + 1,
    );
  });

  it('기준정보 관리 섹션이 품목·BOM 정보 → 공정·설비 → 툴·금형 → 창고 차례다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });
    const links = sidebarHrefs();

    expect(within(sidebar).queryByRole('link', { name: '사원정보 조회 (ERP)' })).toBeNull();
    expect(links.indexOf('/master-data/item-extended-attrs')).toBe(
      links.indexOf('/notification/notices') + 1,
    );
    expect(links.indexOf('/master-data/routing')).toBe(
      links.indexOf('/master-data/item-extended-attrs') + 1,
    );
    expect(links.indexOf('/equipment/master')).toBe(links.indexOf('/master-data/routing') + 1);
    expect(links.indexOf('/equipment/tool-master')).toBe(links.indexOf('/equipment/master') + 1);
    expect(links.indexOf('/equipment/gauge-master')).toBe(
      links.indexOf('/equipment/tool-master') + 1,
    );
    expect(links.indexOf('/master-data/warehouse-location')).toBe(
      links.indexOf('/equipment/gauge-master') + 1,
    );
    expect(links.indexOf('/equipment/work-calendar')).toBe(
      links.indexOf('/master-data/warehouse-location') + 1,
    );
    expect(links.indexOf('/master-data/shifts')).toBe(
      links.indexOf('/equipment/work-calendar') + 1,
    );
    expect(links).not.toContain('/equipment/collection-channels');
    expect(links).not.toContain('/equipment/gauge-calibration');
    expect(links).not.toContain('/master-data/master-change');
  });

  it('사이드바에 라우팅 관리 메뉴가 보인다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });

    expect(within(sidebar).getByRole('link', { name: '라우팅 관리' })).toHaveAttribute(
      'href',
      '/master-data/routing',
    );
  });

  it('사이드바에 검사 기준 관리 줄이 검사기준 주소로 보인다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });

    expect(within(sidebar).getByRole('link', { name: '검사 기준 관리' })).toHaveAttribute(
      'href',
      '/master-data/inspection-standard',
    );
  });

  it('사이드바에 공통코드·조직·작업자 메뉴가 보인다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });

    expect(within(sidebar).getByRole('link', { name: '공통코드·조직·작업자' })).toHaveAttribute(
      'href',
      '/master-data/common-code',
    );
  });

  it('품질 코드 관리 탭 막대에 불량코드 · 원인코드 · 불량코드 공정 연결이 한 줄로 서고 판정 유형은 없다', () => {
    renderLayout('본문 내용', { route: '/master-data/defect-cause-code' });

    const tabs = screen.getByRole('navigation', { name: '품질 코드 관리' });

    expect(within(tabs).queryByRole('link', { name: '판정 유형' })).toBeNull();
    expect(hubTabHrefs('품질 코드 관리')).toEqual([
      '/master-data/defect-cause-code',
      '/master-data/defect-process-mapping',
    ]);
  });

  it('사이드바에 ERP 연동 현황·이력 메뉴가 보인다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });

    expect(within(sidebar).getByRole('link', { name: 'ERP 연동 현황·이력' })).toHaveAttribute(
      'href',
      '/master-data/integration-sync',
    );
  });

  it('사이드바에 품목·BOM 정보 메뉴가 보인다 — 품목·BOM 의 ERP 조회와 확장속성이 한 화면이다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });

    expect(within(sidebar).queryByRole('link', { name: '품목정보 조회 (ERP)' })).toBeNull();
    expect(within(sidebar).queryByRole('link', { name: 'BOM 조회 (ERP)' })).toBeNull();
    expect(within(sidebar).getByRole('link', { name: '품목·BOM 정보' })).toHaveAttribute(
      'href',
      '/master-data/item-extended-attrs',
    );
  });

  it('사이드바에 마스터 변경관리 메뉴가 없다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });

    expect(within(sidebar).getByRole('link', { name: '창고·위치' })).toBeInTheDocument();
    expect(within(sidebar).queryByRole('link', { name: '마스터 변경관리' })).toBeNull();
  });

  it('사이드바 구매 / 자재 관리 섹션이 입고 관리 → 자재 재고 관리 → 출고 관리 → 물류 전표 조회·취소 차례다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });
    const section = within(sidebar).getByRole('group', { name: '구매 / 자재 관리' });
    const links = sidebarHrefs();

    expect(within(sidebar).queryByRole('link', { name: '구매발주 조회 (ERP)' })).toBeNull();
    const rows: [string, string][] = [
      ['입고 관리', '/logistics/inbound-schedule'],
      ['자재 재고 관리', '/logistics/stock-status'],
      ['출고 관리', '/production/material-issue-requests'],
      ['물류 전표 조회·취소', '/logistics/document-progress'],
    ];

    for (const [name, href] of rows) {
      expect(within(section).getByRole('link', { name })).toHaveAttribute('href', href);
    }
    expect(
      within(section)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(rows.map(([, href]) => href));
    expect(links.indexOf('/logistics/inbound-schedule')).toBe(links.indexOf('/dashboard') + 1);
    expect(links.indexOf('/logistics/iqc-inspection')).toBe(
      links.indexOf('/logistics/document-progress') + 1,
    );
  });

  it('입고 관리 탭 막대가 입고 관리 → 입고 마감 → 초과분 발주 연결 → 자재 관리 LOT 발행 차례고, 옛 자재 입고 처리 · 초과 입하 분리 탭이 없다', () => {
    renderLayout('본문 내용', { route: '/logistics/inbound-excess' });

    const sidebar = navSidebar();
    const tabs = screen.getByRole('navigation', { name: '입고 관리' });

    expect(within(sidebar).getByRole('link', { name: '입고 관리' })).toHaveAttribute(
      'href',
      '/logistics/inbound-schedule',
    );
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['입고 관리', '입고 마감', '초과분 발주 연결', '자재 관리 LOT 발행']);
    expect(within(tabs).getByRole('link', { name: '초과분 발주 연결' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.queryByRole('link', { name: '자재 입고 처리' })).toBeNull();
    expect(screen.queryByRole('link', { name: '초과 입하 분리' })).toBeNull();
    expect(screen.queryByRole('link', { name: '입하 예정 조회' })).toBeNull();
    expect(screen.queryByRole('link', { name: '정상품 입하 처리' })).toBeNull();
  });

  it('자재 재고 관리 탭 막대가 자재 재고 관리 → 재고 직접 등록 차례다', () => {
    renderLayout('본문 내용', { route: '/logistics/stock-direct-registration' });

    const sidebar = navSidebar();

    expect(within(sidebar).getByRole('link', { name: '자재 재고 관리' })).toHaveAttribute(
      'href',
      '/logistics/stock-status',
    );
    expect(hubTabHrefs('자재 재고 관리')).toEqual([
      '/logistics/stock-status',
      '/logistics/stock-direct-registration',
    ]);
    expect(
      within(screen.getByRole('navigation', { name: '자재 재고 관리' })).getByRole('link', {
        name: '재고 직접 등록',
      }),
    ).toHaveAttribute('aria-current', 'page');
    expect(within(sidebar).queryByRole('link', { name: '재고실사·조정' })).toBeNull();
  });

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

  it('품질 관리 섹션이 IQC → PQC → OQC → 검사기준·코드 → 검사 이력 → LOT 상태·보류·승인·처분 순서다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });
    const links = sidebarHrefs();

    expect(within(sidebar).getByText('품질 관리')).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: '검사 조회·판정' })).toHaveAttribute(
      'href',
      '/logistics/iqc-inspection',
    );
    expect(within(sidebar).getByRole('link', { name: 'LOT 상태' })).toHaveAttribute(
      'href',
      '/quality/lot-status',
    );
    expect(within(sidebar).getByRole('link', { name: '검사 실적·결과' })).toHaveAttribute(
      'href',
      '/quality/inspection-results',
    );
    expect(within(sidebar).queryByRole('link', { name: '의심자재 보류' })).toBeNull();
    expect(within(sidebar).queryByRole('link', { name: '검사 결과 조회' })).toBeNull();
    expect(within(sidebar).queryByRole('link', { name: '제품 검사표 조회' })).toBeNull();
    expect(within(sidebar).queryByRole('link', { name: '품질 승인 처리' })).toBeNull();
    expect(within(sidebar).queryByRole('link', { name: '부적합 처분 관리' })).toBeNull();

    const qualityOrder = [
      '/logistics/iqc-inspection',
      '/master-data/inspection-standard',
      '/master-data/xrf-materials',
      '/master-data/defect-cause-code',
      '/quality/inspection-results',
      '/quality/lot-status',
    ];
    const start = links.indexOf(qualityOrder[0] ?? '');

    expect(links.slice(start, start + qualityOrder.length)).toEqual(qualityOrder);
    expect(start).toBe(links.indexOf('/logistics/document-progress') + 1);
    expect(links.indexOf('/production/production-orders')).toBe(start + qualityOrder.length);
  });

  it('검사 실적·결과 탭 막대가 검사 결과 → 불량 분석 → 제품 검사표 차례다', () => {
    renderLayout('본문 내용', { route: '/quality/inspection-results' });

    expect(hubTabHrefs('검사 실적·결과')).toEqual([
      '/quality/inspection-results',
      '/quality/defect-analysis',
      '/quality/inspection-sheets',
    ]);
    const tabs = within(screen.getByRole('navigation', { name: '검사 실적·결과' }));
    expect(tabs.getByRole('link', { name: '검사 결과' })).toHaveAttribute('aria-current', 'page');
    expect(tabs.getByRole('link', { name: '불량 분석' })).not.toHaveAttribute('aria-current');
  });

  it('LOT 상태 탭 막대가 LOT 현황 → 의심자재 보류 차례다', () => {
    renderLayout('본문 내용', { route: '/quality/lot-status' });

    const tabs = screen.getByRole('navigation', { name: 'LOT 상태' });

    expect(within(tabs).getByRole('link', { name: 'LOT 현황' })).toHaveAttribute(
      'href',
      '/quality/lot-status',
    );
    expect(within(tabs).queryByRole('link', { name: 'LOT 상태 이력' })).toBeNull();
    expect(within(tabs).queryByRole('link', { name: 'LOT 상태 변경' })).toBeNull();
    expect(within(tabs).getByRole('link', { name: '의심자재 보류' })).toHaveAttribute(
      'href',
      '/quality/suspicious-material-hold',
    );
    expect(hubTabHrefs('LOT 상태')).toEqual([
      '/quality/lot-status',
      '/quality/suspicious-material-hold',
    ]);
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

  it('제품 재고 관리 탭 막대가 제품 재고 관리 → 재고 직접 등록 차례다', () => {
    renderLayout('본문 내용', { route: '/shipment/product-stock-status' });

    expect(hubTabHrefs('제품 재고 관리')).toEqual([
      '/shipment/product-stock-status',
      '/shipment/product-stock-direct-registration',
    ]);
    expect(within(navSidebar()).getByRole('link', { name: '제품 재고 관리' })).toHaveAttribute(
      'href',
      '/shipment/product-stock-status',
    );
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

  it('작업계획에는 탭 막대가 없다 — ERP W/O 변경 확인 탭을 감췄다', () => {
    renderLayout('본문 내용', { route: '/production/production-orders' });

    expect(within(navSidebar()).getByRole('link', { name: '작업계획' })).toHaveAttribute(
      'href',
      '/production/production-orders',
    );
    expect(screen.queryByRole('navigation', { name: '작업계획' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'ERP W/O 변경 확인' })).toBeNull();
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

  it('사이드바 섹션이 일곱이고 섹션 밖 항목은 통합 대시보드 하나다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });

    const sections = SECTION_LABELS.map((label) =>
      within(sidebar).getByRole('group', { name: label }),
    );

    expect(within(sidebar).getAllByRole('group')).toHaveLength(SECTION_LABELS.length);

    const grouped = sections.flatMap((section) => [...section.querySelectorAll('a')]);
    const all = within(sidebar).getAllByRole('link');
    const ungrouped = all.filter((link) => !grouped.some((anchor) => anchor === link));

    expect(ungrouped.map((link) => link.getAttribute('href'))).toEqual(UNSECTIONED_LINKS);
    expect(grouped.length + ungrouped.length).toBe(all.length);
  });

  it('사이드바에 시스템 관리 섹션의 사용자·역할·권한 메뉴가 보인다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });

    expect(within(sidebar).getByText('시스템 관리')).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: '사용자 역할 권한 관리' })).toHaveAttribute(
      'href',
      '/system/users-roles',
    );
  });

  it('시스템 관리 섹션이 기준정보 관리 뒤 맨 끝에 서고 ERP 연동 현황·이력으로 시작한다', () => {
    renderLayout('본문 내용');

    const links = sidebarHrefs();

    expect(links.indexOf('/master-data/integration-sync')).toBe(
      links.indexOf('/master-data/shifts') + 1,
    );
    expect(links.indexOf('/system/users-roles')).toBe(
      links.indexOf('/master-data/integration-sync') + 1,
    );
    expect(links.indexOf('/notification/recipient-settings')).toBe(
      links.indexOf('/system/approval-route') + 1,
    );
    expect(links.indexOf('/notification/handover-settings')).toBe(
      links.indexOf('/notification/recipient-settings') + 1,
    );
    expect(links.indexOf('/notification/zalo-connection')).toBe(
      links.indexOf('/notification/handover-settings') + 1,
    );
    expect(links.indexOf('/notification/dispatch-history')).toBe(
      links.indexOf('/notification/zalo-connection') + 1,
    );
    expect(links.indexOf('/master-data/common-code')).toBe(
      links.indexOf('/notification/dispatch-history') + 1,
    );
    expect(links.indexOf('/system/plant-working-days')).toBe(
      links.indexOf('/master-data/common-code') + 1,
    );
    expect(links.indexOf('/system/terminal-process-map')).toBe(
      links.indexOf('/system/plant-working-days') + 1,
    );
  });

  it('사이드바에 시스템 관리 섹션의 결재선 정의 메뉴가 사용자·역할·권한 뒤에 보인다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });
    const links = sidebarHrefs();

    expect(within(sidebar).getByRole('link', { name: '결재선 정의' })).toHaveAttribute(
      'href',
      '/system/approval-route',
    );
    expect(links.indexOf('/system/approval-route')).toBe(links.indexOf('/system/users-roles') + 1);
  });

  it('사이드바에 비밀번호 변경 메뉴가 없다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });

    expect(
      within(sidebar).getByRole('link', { name: '사용자 역할 권한 관리' }),
    ).toBeInTheDocument();
    expect(
      within(sidebar).queryByRole('link', { name: messages.session.actions.changePassword }),
    ).toBeNull();
    expect(sidebarHrefs()).not.toContain('/system/password-change');
  });

  it('사이드바에 업무함 섹션의 결재함 메뉴가 시스템 관리 앞에 보인다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });
    const links = sidebarHrefs();

    expect(within(sidebar).getByRole('group', { name: '업무함' })).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: '결재함' })).toHaveAttribute(
      'href',
      '/approval/inbox',
    );
    expect(links.indexOf('/approval/inbox')).toBeLessThan(links.indexOf('/system/users-roles'));
    expect(links.indexOf('/approval/inbox')).toBeLessThan(
      links.indexOf('/master-data/integration-sync'),
    );
  });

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
      '/system/terminal-process-map',
    ]);
  });

  it('탭 묶음마다 탭 차례와 경로가 그대로다', async () => {
    const { user } = renderLayout('본문 내용');

    const HUBS: Record<string, string[]> = {
      '툴·금형': ['/equipment/tool-master', '/equipment/shot-conversion'],
      '창고·위치': ['/master-data/warehouse-location', '/master-data/warehouse-layout'],
      '출고 관리': [
        '/production/material-issue-requests',
        '/production/warehouse-replenishment',
        '/production/material-readiness',
        '/production/warehouse-movements',
        '/logistics/supplier-return',
        '/logistics/disposal-issue',
        '/production/warehouse-replenishment-settings',
      ],
      '품질 코드 관리': ['/master-data/defect-cause-code', '/master-data/defect-process-mapping'],
      '검사 실적·결과': [
        '/quality/inspection-results',
        '/quality/defect-analysis',
        '/quality/inspection-sheets',
      ],
      'LOT 상태': ['/quality/lot-status', '/quality/suspicious-material-hold'],
      '반품·클레임': ['/shipment/return-receipts', '/shipment/disposition-requests'],
      'ERP 연동 현황·이력': [
        '/master-data/integration-sync',
        '/master-data/erp-inbound',
        '/master-data/erp-outbound',
        '/system/erp-data/common-codes',
        '/system/erp-data/employees',
        '/system/erp-data/items',
        '/system/erp-data/partners',
        '/system/erp-data/boms',
        '/system/erp-data/purchase-orders',
        '/system/erp-data/sales-orders',
        '/system/erp-data/production-orders',
      ],
    };

    const actual: Record<string, (string | null)[]> = {};

    for (const hubLabel of Object.keys(HUBS)) {
      await user.click(within(navSidebar()).getByRole('link', { name: hubLabel }));

      actual[hubLabel] = hubTabHrefs(hubLabel);

      expect(
        within(screen.getByRole('navigation', { name: hubLabel })).getAllByRole('link')[0],
      ).toHaveAttribute('aria-current', 'page');
    }

    expect(actual).toEqual(HUBS);
  });

  it('사이드바에 업무함 섹션의 알림센터 메뉴가 결재함 뒤에 있고 업무함이 기준정보 관리 앞에 선다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });
    const inbox = within(sidebar).getByRole('group', { name: '업무함' });
    const system = within(sidebar).getByRole('group', { name: '시스템 관리' });

    const item = within(inbox).getByRole('link', { name: /알림센터/ });
    expect(item).toHaveAttribute('href', '/notification/center');
    expect(within(system).getByRole('link', { name: '알림 수신자 설정' })).toHaveAttribute(
      'href',
      '/notification/recipient-settings',
    );
    expect(within(inbox).queryByRole('link', { name: '알림 수신자 설정' })).toBeNull();

    expect(
      within(inbox)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/approval/inbox', '/notification/center', '/notification/notices']);

    const labels = SECTION_LABELS.map((label) =>
      within(sidebar).getByRole('group', { name: label }),
    );
    const ordered = [...labels].sort((left, right) =>
      left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    );

    expect(ordered).toEqual(labels);
  });

  it('상단 바에 안 읽은 알림 수 표시를 두지 않는다', () => {
    renderLayout('본문 내용');

    expect(within(topbar()).getByText('SAMJINLND VINA MES 관리웹')).toBeInTheDocument();
    expect(within(topbar()).queryByRole('link', { name: /알림/ })).not.toBeInTheDocument();
    expect(within(topbar()).queryByRole('status')).not.toBeInTheDocument();
  });

  it('본문 랜드마크가 자식 내용을 담는다', () => {
    renderLayout('본문 내용');

    expect(within(screen.getByRole('main')).getByText('본문 내용')).toBeInTheDocument();
  });

  it('상단바에 브랜드가 보인다', () => {
    renderLayout('본문 내용');

    expect(
      within(screen.getByRole('banner')).getByText('SAMJINLND VINA MES 관리웹'),
    ).toBeInTheDocument();
  });
});

describe('AppLayout — 로그인 사용자 표시', () => {
  it('세션이 없으면 이름 자리가 비어 있다', () => {
    renderLayout('본문 내용');

    expect(within(topbar()).getByText('SAMJINLND VINA MES 관리웹')).toBeInTheDocument();

    expect(within(topbar()).queryByText(SYNTHETIC_USER_NAME)).not.toBeInTheDocument();
    expect(within(topbar()).queryByText(/알 수 없음|게스트|미로그인/)).not.toBeInTheDocument();
  });

  it('세션이 있으면 상단 바에 사용자 이름이 보인다', async () => {
    const { user } = renderLayout('본문 내용');

    await user.click(screen.getByRole('button', { name: '세션 담기' }));

    expect(within(topbar()).getByText(SYNTHETIC_USER_NAME)).toBeInTheDocument();
  });

  it('세션이 없으면 이름 자리의 요소 자체가 없다', async () => {
    const { user } = renderLayout('본문 내용');

    const before = topbar().childElementCount;

    await user.click(screen.getByRole('button', { name: '세션 담기' }));

    expect(within(topbar()).getByText(SYNTHETIC_USER_NAME)).toBeInTheDocument();

    expect(topbar().childElementCount).toBe(before + 1);
  });

  it('상단 바에 내부 번호가 나오지 않는다', async () => {
    const { user } = renderLayout('본문 내용');

    await user.click(screen.getByRole('button', { name: '세션 담기' }));

    expect(within(topbar()).getByText(SYNTHETIC_USER_NAME)).toBeInTheDocument();

    for (const internalId of ['8101', '8201', '8301', '8401']) {
      expect(topbar().textContent).not.toContain(internalId);
    }
  });
});

describe('AppLayout — 로그아웃', () => {
  it('세션이 있으면 상단 바 이름 메뉴에 로그아웃이 선다', async () => {
    const { user } = renderLayout('본문 내용');

    await user.click(screen.getByRole('button', { name: '세션 담기' }));

    expect(
      within(topbar()).queryByRole('button', { name: messages.session.actions.signOut }),
    ).toBeNull();
    const panel = await openSessionMenu(user);

    expect(
      within(panel).getByRole('button', { name: messages.session.actions.signOut }),
    ).toBeEnabled();
  });

  it('세션이 없으면 로그아웃이 없다', () => {
    renderLayout('본문 내용');

    expect(
      within(topbar()).queryByRole('button', { name: messages.session.actions.signOut }),
    ).toBeNull();
  });

  it('이름과 로그아웃이 같은 자리에 함께 선다 — 로그아웃은 이름을 누르면 펼치는 판에 있다', async () => {
    const { user } = renderLayout('본문 내용');

    await user.click(screen.getByRole('button', { name: '세션 담기' }));

    const panel = await openSessionMenu(user);

    expect(
      within(panel).getByRole('button', { name: messages.session.actions.signOut }),
    ).toBeInTheDocument();
  });

  it('이름 메뉴는 Esc 로 닫히고 초점이 이름으로 돌아간다', async () => {
    const { user } = renderLayout('본문 내용');

    await user.click(screen.getByRole('button', { name: '세션 담기' }));
    await openSessionMenu(user);
    await user.keyboard('{Escape}');

    const trigger = within(topbar()).getByRole('button', { name: SYNTHETIC_USER_NAME });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveFocus();
    expect(
      within(topbar()).queryByRole('button', { name: messages.session.actions.signOut }),
    ).toBeNull();
  });
});

describe('AppLayout — 언어 선택', () => {
  it('세션이 있으면 머리 줄에 언어 단추 둘이 바로 보인다', async () => {
    const { user } = renderLayout('본문 내용');

    await user.click(screen.getByRole('button', { name: '세션 담기' }));

    const locale = within(topbar()).getByRole('group', { name: '언어' });

    expect(within(locale).getByRole('button', { name: '한국어' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(locale).getByRole('button', { name: 'Tiếng Việt' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('사용자 이름 메뉴 안에는 언어 선택이 없다', async () => {
    const { user } = renderLayout('본문 내용');

    await user.click(screen.getByRole('button', { name: '세션 담기' }));

    const panel = await openSessionMenu(user);

    expect(within(panel).queryByRole('combobox', { name: '언어' })).toBeNull();
    expect(within(panel).queryByRole('button', { name: 'Tiếng Việt' })).toBeNull();
  });

  it('세션이 없으면 언어 선택도 없다', () => {
    renderLayout('본문 내용');

    expect(within(topbar()).queryByRole('group', { name: '언어' })).toBeNull();
  });
});

describe('AppLayout — 셸 치수', () => {
  it('섹션 밖 항목은 전부 줄어들지 않게 표시돼 있다', () => {
    renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });
    const ungrouped = within(sidebar)
      .getAllByRole('link')
      .filter((link) => link.closest('[role="group"]') === null);

    expect(ungrouped.length).toBeGreaterThan(0);
    expect(ungrouped.filter((link) => !link.classList.contains('sidebar-lead'))).toEqual([]);
  });

  it('사이드바를 접으면 셸과 사이드바가 함께 접힌다', async () => {
    const { user } = renderLayout('본문 내용');

    const sidebar = screen.getByRole('navigation', { name: '주 메뉴' });
    const shell = screen.getByRole('main', { name: '본문' }).closest('[data-collapsed]');

    if (shell === null) throw new Error('셸의 접힘 표시를 찾지 못했습니다');

    const flags = (): Record<string, string | null> => ({
      셸: shell.getAttribute('data-collapsed'),
      사이드바: sidebar.getAttribute('data-collapsed'),
    });

    expect(flags()).toEqual({ 셸: 'false', 사이드바: 'false' });

    await user.click(screen.getByRole('button', { name: '사이드바 접기' }));

    expect(flags()).toEqual({ 셸: 'true', 사이드바: 'true' });

    await user.click(screen.getByRole('button', { name: '사이드바 펼치기' }));

    expect(flags()).toEqual({ 셸: 'false', 사이드바: 'false' });
  });
});

describe('AppLayout — 묶음 접기', () => {
  it('처음에는 어느 묶음도 펼쳐져 있지 않다 — 현재 화면이 어느 묶음에도 없을 때', () => {
    renderLayout('본문 내용', { expandGroups: false });

    expect(within(navSidebar()).getAllByRole('group')).toHaveLength(7);
    expect(within(navSidebar()).getAllByRole('link')).toHaveLength(1);
  });

  it('닫힌 묶음의 항목은 DOM 에 없다', () => {
    renderLayout('본문 내용', { expandGroups: false });

    expect(navSidebar().querySelectorAll('[data-sidebar-item]')).toHaveLength(1);
  });

  it('묶음을 누르면 펼쳐지고 다시 누르면 접힌다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await user.click(groupToggle('기준정보 관리'));

    expect(within(navSidebar()).getByRole('link', { name: '창고·위치' })).toBeInTheDocument();
    expect(groupToggle('기준정보 관리')).toHaveAttribute('aria-expanded', 'true');

    await user.click(groupToggle('기준정보 관리'));

    expect(within(navSidebar()).queryByRole('link', { name: '창고·위치' })).toBeNull();
    expect(groupToggle('기준정보 관리')).toHaveAttribute('aria-expanded', 'false');
  });

  it('한 묶음을 열어도 다른 묶음은 그대로 닫혀 있다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await user.click(groupToggle('기준정보 관리'));

    expect(groupToggle('구매 / 자재 관리')).toHaveAttribute('aria-expanded', 'false');
  });

  it('손잡이가 묶음의 화면 수를 알린다', () => {
    renderLayout('본문 내용', { expandGroups: false });

    expect(groupToggle('기준정보 관리')).toHaveAccessibleName('기준정보 관리 (화면 12개)');
  });

  it('손잡이가 묶음 아이콘을 그리고, 화면 수는 글자로 그리지 않는다', () => {
    renderLayout('본문 내용', { expandGroups: false });

    const toggle = groupToggle('기준정보 관리');
    expect(toggle.querySelector('.nav-group-icon')).toHaveTextContent('database');
    expect(toggle).not.toHaveTextContent('7');
  });
});

describe('AppLayout — 화면 검색', () => {
  const searchBox = (): HTMLElement =>
    within(navSidebar()).getByRole('searchbox', { name: messages.shellNav.search.label });

  const visibleLinkNames = (): string[] =>
    within(navSidebar())
      .getAllByRole('link')
      .map((link) => link.textContent ?? '');

  it('이름의 일부를 치면 맞는 화면만 남는다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await user.type(searchBox(), '재고 관리');

    expect(visibleLinkNames().filter((name) => name.includes('재고 관리'))).toHaveLength(2);
    expect(visibleLinkNames().filter((name) => name.includes('창고·위치'))).toHaveLength(0);
  });

  it('접힌 묶음 안에서 맞아도 보인다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    expect(within(navSidebar()).queryByRole('link', { name: '자재 재고 관리' })).toBeNull();

    await user.type(searchBox(), '재고 관리');

    expect(within(navSidebar()).getByRole('link', { name: '자재 재고 관리' })).toHaveAttribute(
      'href',
      '/logistics/stock-status',
    );
    expect(within(navSidebar()).getByRole('link', { name: '제품 재고 관리' })).toHaveAttribute(
      'href',
      '/shipment/product-stock-status',
    );
  });

  it('묶음 이름이 걸려도 이름이 걸린 탭만 선다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await user.type(searchBox(), '출고');

    expect(within(navSidebar()).getByRole('link', { name: '폐기 및 기타출고' })).toHaveAttribute(
      'href',
      '/logistics/disposal-issue',
    );
    expect(visibleLinkNames()).not.toContainEqual(expect.stringContaining('출고 관리'));
  });

  it('묶음 이름이 걸려도 이름이 걸린 첫 탭이 따로 선다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await user.type(searchBox(), '출고');

    expect(within(navSidebar()).getByRole('link', { name: '생산 창고 출고' })).toHaveAttribute(
      'href',
      '/production/material-issue-requests',
    );
  });

  it('맞는 항목이 없는 묶음은 사라진다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await user.type(searchBox(), '재고 관리');

    const groupNames = within(navSidebar())
      .getAllByRole('group')
      .map((group) => group.getAttribute('aria-label'));

    expect(groupNames).toEqual(['구매 / 자재 관리', '영업 / 출하 관리']);
  });

  it('섹션 밖 항목도 검색에 걸린다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await user.type(searchBox(), '대시보드');

    expect(within(navSidebar()).getByRole('link', { name: '통합 대시보드' })).toBeInTheDocument();
    expect(within(navSidebar()).queryAllByRole('group')).toHaveLength(0);
  });

  it('검색어에 맞지 않으면 섹션 밖 항목도 빠진다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await user.type(searchBox(), '재고 관리');

    expect(within(navSidebar()).queryByRole('link', { name: '통합 대시보드' })).toBeNull();
  });

  it('맞는 것이 하나도 없으면 그 사실을 말한다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await user.type(searchBox(), '있을 수 없는 화면 이름');

    expect(within(navSidebar()).getByText(messages.shellNav.search.empty)).toBeInTheDocument();
    expect(within(navSidebar()).queryAllByRole('link')).toHaveLength(0);
  });

  it('검색어를 지우면 그 전 접힘 상태로 돌아온다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await user.click(groupToggle('기준정보 관리'));
    expect(within(navSidebar()).getByRole('link', { name: '창고·위치' })).toBeInTheDocument();

    await user.type(searchBox(), '재고 관리');
    await user.clear(searchBox());

    expect(within(navSidebar()).getByRole('link', { name: '창고·위치' })).toBeInTheDocument();
    expect(within(navSidebar()).queryByRole('link', { name: '자재 재고 관리' })).toBeNull();
  });

  it('영문 이름은 대소문자를 가리지 않는다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await user.type(searchBox(), 'iqc');

    expect(within(navSidebar()).getByRole('link', { name: 'IQC (수입검사)' })).toBeInTheDocument();
  });
});

describe('AppLayout — 현재 묶음', () => {
  it('들어온 화면이 속한 묶음은 처음부터 펼쳐져 있다', () => {
    renderLayout('본문 내용', {
      expandGroups: false,
      route: '/logistics/stock-status',
    });

    expect(groupToggle('구매 / 자재 관리')).toHaveAttribute('aria-expanded', 'true');
    expect(within(navSidebar()).getByRole('link', { name: '자재 재고 관리' })).toBeInTheDocument();
  });

  it('다른 묶음은 그대로 접혀 있다', () => {
    renderLayout('본문 내용', {
      expandGroups: false,
      route: '/logistics/stock-status',
    });

    expect(groupToggle('기준정보 관리')).toHaveAttribute('aria-expanded', 'false');
  });

  it('현재 묶음도 접을 수 있다', async () => {
    const { user } = renderLayout('본문 내용', {
      expandGroups: false,
      route: '/logistics/stock-status',
    });

    await user.click(groupToggle('구매 / 자재 관리'));

    expect(groupToggle('구매 / 자재 관리')).toHaveAttribute('aria-expanded', 'false');
    expect(within(navSidebar()).queryByRole('link', { name: '자재 재고 관리' })).toBeNull();
  });
});

const RAIL_GROUPS = [
  '구매 / 자재 관리',
  '품질 관리',
  '생산 관리',
  '영업 / 출하 관리',
  '업무함',
  '기준정보 관리',
  '시스템 관리',
] as const;

const railGroup = (label: string): HTMLElement =>
  within(navSidebar()).getByRole('button', { name: label });

describe('AppLayout — 레일', () => {
  const collapseRail = async (user: UserEvent): Promise<void> => {
    await user.click(screen.getByRole('button', { name: '사이드바 접기' }));
  };

  it('레일에서는 검색창이 없다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await collapseRail(user);

    expect(
      within(navSidebar()).queryByRole('searchbox', { name: messages.shellNav.search.label }),
    ).toBeNull();
  });

  it('레일에는 묶음 아이콘만 선다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await collapseRail(user);

    for (const label of RAIL_GROUPS) expect(railGroup(label)).toBeInTheDocument();
    const links = within(navSidebar()).getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAccessibleName('통합 대시보드');
  });

  it('레일의 묶음 아이콘을 누르면 사이드바가 펼쳐지고 그 묶음이 열린다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await collapseRail(user);
    await user.click(railGroup('기준정보 관리'));

    expect(screen.getByRole('button', { name: '사이드바 접기' })).toBeInTheDocument();
    expect(groupToggle('기준정보 관리')).toHaveAttribute('aria-expanded', 'true');
    expect(within(navSidebar()).getByRole('link', { name: '라우팅 관리' })).toBeInTheDocument();
    expect(groupToggle('시스템 관리')).toHaveAttribute('aria-expanded', 'false');
  });

  it('지금 보고 있는 화면의 묶음만 고른 모양이다', async () => {
    const { user } = renderLayout('본문 내용', {
      expandGroups: false,
      route: '/master-data/routing',
    });

    await collapseRail(user);

    expect(railGroup('기준정보 관리')).toHaveAttribute('aria-current', 'page');
    expect(railGroup('생산 관리')).not.toHaveAttribute('aria-current');
  });

  it('펼친 사이드바의 묶음 항목은 `nav-child` 로 서고, 레일에는 그 항목이 없다', async () => {
    const { user } = renderLayout('본문 내용');

    const link = within(navSidebar()).getByRole('link', { name: '자재 재고 관리' });
    expect(link).toHaveClass('nav-child');
    expect(within(navSidebar()).getByRole('link', { name: '통합 대시보드' })).not.toHaveClass(
      'nav-child',
    );

    await collapseRail(user);

    expect(within(navSidebar()).queryByRole('link', { name: '자재 재고 관리' })).toBeNull();
  });
});

describe('AppLayout — 레일과 검색', () => {
  const collapseRail = async (user: UserEvent): Promise<void> => {
    await user.click(screen.getByRole('button', { name: '사이드바 접기' }));
  };

  const typeQuery = async (user: UserEvent, value: string): Promise<void> => {
    await user.type(
      within(navSidebar()).getByRole('searchbox', { name: messages.shellNav.search.label }),
      value,
    );
  };

  it('검색어가 걸린 채 접어도 묶음 아이콘이 전부 선다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await typeQuery(user, '재고 관리');
    await collapseRail(user);

    for (const label of RAIL_GROUPS) expect(railGroup(label)).toBeInTheDocument();
  });

  it('검색어가 걸린 채 접어도 섹션 밖 항목이 남는다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await typeQuery(user, '재고 관리');
    await collapseRail(user);

    expect(within(navSidebar()).getByRole('link', { name: '통합 대시보드' })).toBeInTheDocument();
  });

  it('레일에서는 빈 결과 안내가 서지 않는다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await typeQuery(user, '있을 수 없는 화면 이름');
    await collapseRail(user);

    expect(within(navSidebar()).queryByText(messages.shellNav.search.empty)).toBeNull();
  });
});

describe('AppLayout — 검색 중 손잡이', () => {
  const typeQuery = async (user: UserEvent, value: string): Promise<void> => {
    await user.type(
      within(navSidebar()).getByRole('searchbox', { name: messages.shellNav.search.label }),
      value,
    );
  };

  it('검색 중에는 손잡이를 누를 수 없다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await typeQuery(user, '재고 관리');

    expect(groupToggle('구매 / 자재 관리')).toBeDisabled();
  });

  it('검색 중 손잡이를 눌러도 접힘 상태가 뒤집히지 않는다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await user.click(groupToggle('기준정보 관리'));
    expect(groupToggle('기준정보 관리')).toHaveAttribute('aria-expanded', 'true');

    await typeQuery(user, '배치도');
    await user.click(groupToggle('기준정보 관리')).catch(() => undefined);
    await user.clear(
      within(navSidebar()).getByRole('searchbox', { name: messages.shellNav.search.label }),
    );

    expect(groupToggle('기준정보 관리')).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('AppLayout — 버전 표기', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('릴리스 빌드면 태그의 버전을 뱃지로 보이고, 읽어 주는 이름에 무엇인지 적는다', () => {
    vi.stubEnv('VITE_APP_VERSION', 'web-v0.3.8');

    renderLayout('본문 내용', { expandGroups: false });

    const badge = screen.getByLabelText(messages.shellNav.version.release('v0.3.8'));
    expect(badge).toHaveTextContent('v0.3.8');
  });

  it('릴리스 태그가 없는 빌드면 개발 빌드로 말한다', () => {
    vi.stubEnv('VITE_APP_VERSION', '');

    renderLayout('본문 내용', { expandGroups: false });

    expect(screen.getByText(messages.shellNav.version.dev)).toBeInTheDocument();
  });

  it('뱃지가 시스템 이름과 한 줄에 선다', () => {
    vi.stubEnv('VITE_APP_VERSION', 'web-v0.3.8');

    renderLayout('본문 내용', { expandGroups: false });

    const badge = screen.getByLabelText(messages.shellNav.version.release('v0.3.8'));
    const brandLine = badge.closest('.topbar-brand');

    expect(brandLine).not.toBeNull();
    expect(brandLine?.textContent).toContain('v0.3.8');
  });

  it('사이드바를 접어도 버전이 그대로 보인다', async () => {
    vi.stubEnv('VITE_APP_VERSION', 'web-v0.3.8');
    const label = messages.shellNav.version.release('v0.3.8');

    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await user.click(screen.getByRole('button', { name: '사이드바 접기' }));
    expect(screen.getByLabelText(label)).toBeInTheDocument();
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

  it('가진 권한의 화면만 메뉴에 선다', async () => {
    await renderWithPermissions(['W-CO-02']);

    expect(hasMenu('사용자 역할 권한 관리')).toBe(true);
    expect(hasMenu('창고·위치')).toBe(false);
  });

  it('남은 항목이 없는 묶음은 통째로 빠진다', async () => {
    await renderWithPermissions(['W-CO-02']);

    expect(within(navSidebar()).queryByText('기준정보 관리')).toBeNull();
  });

  it('권한이 하나도 없어도 대시보드가 메뉴에 남고 비밀번호 변경은 상단 바에 남는다', async () => {
    const { user } = await renderWithPermissions([], { expandGroups: false });

    expect(hasMenu('통합 대시보드')).toBe(true);
    const panel = await openSessionMenu(user);
    expect(
      within(panel).getByRole('link', { name: messages.session.actions.changePassword }),
    ).toHaveAttribute('href', '/system/password-change');
    expect(hasMenu('사용자 역할 권한 관리')).toBe(false);
  });

  it('세션이 권한 목록을 주지 않으면 거르지 않는다', async () => {
    await renderWithPermissions();

    expect(hasMenu('사용자 역할 권한 관리')).toBe(true);
    expect(hasMenu('창고·위치')).toBe(true);
  });

  it('검색해도 볼 수 없는 항목은 나오지 않는다', async () => {
    const { user } = await renderWithPermissions(['W-CO-02']);

    await user.type(screen.getByRole('searchbox', { name: '메뉴 검색' }), '창고');

    expect(within(navSidebar()).queryByText('창고·위치')).toBeNull();
    expect(within(navSidebar()).queryByText('창고·Location')).toBeNull();
    expect(screen.getByText(messages.shellNav.search.empty)).toBeInTheDocument();
  });

  it('탭 묶음의 첫 탭을 볼 수 없으면 묶음 줄이 볼 수 있는 첫 탭을 건다', async () => {
    await renderWithPermissions(['W-CO-08']);

    expect(within(navSidebar()).getByRole('link', { name: '창고·위치' })).toHaveAttribute(
      'href',
      '/master-data/warehouse-layout',
    );
  });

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

  it('작업계획 단독 탭은 공통 탭 막대를 표시하지 않는다', async () => {
    await renderWithPermissions(['W-02-01'], { route: '/production/production-orders' });
    expect(screen.queryByRole('navigation', { name: '작업계획' })).toBeNull();
  });

  it('볼 수 있는 탭이 하나뿐이어도 그 한 탭으로 탭 막대가 선다', async () => {
    await renderWithPermissions(['W-CO-08'], { route: '/master-data/warehouse-layout' });

    expect(within(navSidebar()).getByRole('link', { name: '창고·위치' })).toHaveAttribute(
      'href',
      '/master-data/warehouse-layout',
    );
    expect(hubTabHrefsOf('창고·위치')).toEqual(['/master-data/warehouse-layout']);
  });

  it('볼 수 있는 탭이 없는 묶음의 화면을 주소로 열면 지금 화면 탭 하나만 선다', async () => {
    await renderWithPermissions(['W-06-01'], { route: '/master-data/warehouse-layout' });

    expect(hubTabHrefsOf('창고·위치')).toEqual(['/master-data/warehouse-layout']);
    expect(hasMenu('창고·위치')).toBe(false);
  });

  it('볼 수 있는 탭이 없는 탭 묶음은 메뉴에서 빠진다', async () => {
    await renderWithPermissions(['W-06-01']);

    expect(within(navSidebar()).getByText('기준정보 관리')).toBeInTheDocument();
    expect(hasMenu('창고·위치')).toBe(false);
  });
});

const hubTabHrefsOf = (hubLabel: string): (string | null)[] =>
  within(screen.getByRole('navigation', { name: hubLabel }))
    .getAllByRole('link')
    .map((link) => link.getAttribute('href'));

describe('AppLayout — 탭 막대', () => {
  it('탭 묶음 안 화면에서는 본문 위에 그 묶음의 탭 막대가 서고 지금 탭이 표시된다', () => {
    renderLayout('본문 내용', { route: '/equipment/shot-conversion' });

    const tabs = screen.getByRole('navigation', { name: '툴·금형' });
    const links = within(tabs).getAllByRole('link');

    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['툴/금형/지그 마스터', '/equipment/tool-master'],
      ['타발수 환산 파라미터 설정', '/equipment/shot-conversion'],
    ]);
    expect(links.map((link) => link.getAttribute('aria-current'))).toEqual([null, 'page']);
    expect(within(screen.getByRole('main')).getByRole('navigation', { name: '툴·금형' })).toBe(
      tabs,
    );
  });

  it('탭 묶음이 아닌 화면에서는 탭 막대가 서지 않는다', () => {
    renderLayout('본문 내용', { route: '/master-data/master-change' });

    expect(within(screen.getByRole('main')).getByText('본문 내용')).toBeInTheDocument();
    expect(within(screen.getByRole('main')).queryAllByRole('navigation')).toEqual([]);
  });

  it('묶음의 둘째 탭 화면에서도 사이드바의 묶음 줄이 지금 자리로 표시된다', () => {
    renderLayout('본문 내용', { route: '/equipment/shot-conversion' });

    expect(within(navSidebar()).getByRole('link', { name: '툴·금형' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(navSidebar()).getByRole('link', { name: '생산라인 관리' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('묶음의 둘째 탭으로 들어오면 그 섹션이 처음부터 펼쳐져 있다', () => {
    renderLayout('본문 내용', {
      expandGroups: false,
      route: '/production/warehouse-replenishment',
    });

    expect(groupToggle('구매 / 자재 관리')).toHaveAttribute('aria-expanded', 'true');
    expect(within(navSidebar()).getByRole('link', { name: '출고 관리' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('탭을 누르면 그 화면으로 옮기고 지금 탭 표시가 따라온다', async () => {
    const { user } = renderLayout('본문 내용', { route: '/equipment/tool-master' });

    const tabs = screen.getByRole('navigation', { name: '툴·금형' });

    await user.click(within(tabs).getByRole('link', { name: '타발수 환산 파라미터 설정' }));

    expect(within(tabs).getByRole('link', { name: '타발수 환산 파라미터 설정' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(tabs).getByRole('link', { name: '툴/금형/지그 마스터' })).not.toHaveAttribute(
      'aria-current',
    );
    expect(within(navSidebar()).getByRole('link', { name: '툴·금형' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('사이드바의 묶음 줄을 누르면 첫 탭 화면에 들어가 탭 막대가 선다', async () => {
    const { user } = renderLayout('본문 내용');

    expect(screen.queryByRole('navigation', { name: '툴·금형' })).toBeNull();

    await user.click(within(navSidebar()).getByRole('link', { name: '툴·금형' }));

    const tabs = screen.getByRole('navigation', { name: '툴·금형' });

    expect(within(tabs).getByRole('link', { name: '툴/금형/지그 마스터' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(hubTabHrefsOf('툴·금형')).toEqual([
      '/equipment/tool-master',
      '/equipment/shot-conversion',
    ]);
  });
});

describe('AppLayout — 탭 묶음 검색', () => {
  const searchBox = (): HTMLElement =>
    within(navSidebar()).getByRole('searchbox', { name: messages.shellNav.search.label });

  it('탭 이름으로 찾으면 걸린 탭이 제 주소로 선다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await user.type(searchBox(), '타발수');

    expect(
      within(navSidebar()).getByRole('link', { name: '타발수 환산 파라미터 설정' }),
    ).toHaveAttribute('href', '/equipment/shot-conversion');
    expect(within(navSidebar()).queryByRole('link', { name: '툴·금형' })).toBeNull();
    expect(within(navSidebar()).queryByRole('link', { name: '툴/금형/지그 마스터' })).toBeNull();
  });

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

  it('묶음 이름으로 찾으면 그 묶음의 화면이 모두 선다', async () => {
    const { user } = renderLayout('본문 내용', { expandGroups: false });

    await user.type(searchBox(), '툴·금형');

    expect(within(navSidebar()).queryByRole('link', { name: '툴·금형' })).toBeNull();
    expect(within(navSidebar()).getByRole('link', { name: '툴/금형/지그 마스터' })).toHaveAttribute(
      'href',
      '/equipment/tool-master',
    );
    expect(
      within(navSidebar()).getByRole('link', { name: '타발수 환산 파라미터 설정' }),
    ).toHaveAttribute('href', '/equipment/shot-conversion');
  });
});

describe('AppLayout — 상단 바의 비밀번호 변경', () => {
  it('세션이 있으면 이름 메뉴에 비밀번호 변경 링크가 선다', async () => {
    const { user } = renderLayout('본문 내용');

    await user.click(screen.getByRole('button', { name: '세션 담기' }));

    const panel = await openSessionMenu(user);

    expect(
      within(panel).getByRole('link', { name: messages.session.actions.changePassword }),
    ).toHaveAttribute('href', '/system/password-change');
    expect(
      within(navSidebar()).queryByRole('link', { name: messages.session.actions.changePassword }),
    ).toBeNull();
  });

  it('비밀번호 변경 링크를 누르면 그 화면 주소로 간다', async () => {
    const { user } = renderLayout('본문 내용', { route: '/dashboard' });

    await user.click(screen.getByRole('button', { name: '세션 담기' }));
    const panel = await openSessionMenu(user);
    await user.click(
      within(panel).getByRole('link', { name: messages.session.actions.changePassword }),
    );
    expect(panel).not.toBeInTheDocument();

    expect(within(navSidebar()).getByRole('link', { name: '통합 대시보드' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('세션이 없으면 비밀번호 변경 링크도 없다', () => {
    renderLayout('본문 내용');

    expect(
      within(topbar()).queryByRole('link', { name: messages.session.actions.changePassword }),
    ).toBeNull();
  });
});
