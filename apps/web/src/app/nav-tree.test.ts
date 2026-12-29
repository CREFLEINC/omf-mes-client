import { ko, vi } from '@omf-mes/i18n/locales';
import { describe, expect, it } from 'vitest';

import {
  NAV_ENTRIES,
  NAV_GROUPS,
  NAV_LEAD,
  navEntryPaths,
  navMenuPath,
  type NavEntry,
} from './nav-tree';

describe('주 메뉴 트리', () => {
  const allEntries = NAV_ENTRIES;

  it('트리가 비어 있지 않다 — 아래 불변식이 무언가를 재고 있다', () => {
    expect(allEntries.length).toBeGreaterThan(1);
    expect(NAV_GROUPS.length).toBeGreaterThan(0);
  });

  it('주소가 겹치지 않는다', () => {
    const addresses = allEntries.map((entry) => entry.to);

    expect(addresses.filter((to, index) => addresses.indexOf(to) !== index)).toEqual([]);
  });

  it('묶음 이름이 겹치지 않는다', () => {
    const labels = NAV_GROUPS.map((group) => group.label);

    expect(labels.filter((label, index) => labels.indexOf(label) !== index)).toEqual([]);
  });

  it('빈 묶음이 없다', () => {
    expect(NAV_GROUPS.filter((group) => group.items.length === 0)).toEqual([]);
  });

  it('섹션 밖 항목이 묶음 안에 다시 들어 있지 않다', () => {
    const grouped = NAV_GROUPS.flatMap((group) => group.items).map((item) => item.to);

    expect(grouped).not.toContain(NAV_LEAD.to);
  });

  it('모든 항목에 아이콘과 이름이 있다', () => {
    const blank = allEntries.filter(
      (entry) => entry.icon.trim() === '' || entry.label.trim() === '',
    );

    expect(blank).toEqual([]);
  });

  it('모든 주소가 절대 경로다', () => {
    expect(allEntries.filter((entry) => !entry.to.startsWith('/'))).toEqual([]);
  });

  describe('탭 묶음', () => {
    const rows: readonly NavEntry[] = NAV_GROUPS.flatMap((group) => group.items);
    const hubs = rows.filter(
      (row): row is NavEntry & { tabs: NonNullable<NavEntry['tabs']> } => row.tabs !== undefined,
    );

    it('탭 묶음이 있다 — 아래 불변식이 무언가를 재고 있다', () => {
      expect(hubs.length).toBeGreaterThan(0);
    });

    it('탭 묶음은 탭이 둘 이상이다', () => {
      expect(hubs.filter((hub) => hub.tabs.length < 2).map((hub) => hub.label)).toEqual([]);
    });

    it('탭 묶음의 주소는 첫 탭의 주소다', () => {
      expect(
        hubs.filter((hub) => hub.to !== hub.tabs[0]?.to).map((hub) => `${hub.label} → ${hub.to}`),
      ).toEqual([]);
    });

    it('사이드바 줄과 탭을 통틀어 주소가 겹치지 않는다', () => {
      const paths = [NAV_LEAD, ...rows].flatMap((entry) => navEntryPaths(entry));

      expect(paths.filter((path, index) => paths.indexOf(path) !== index)).toEqual([]);
      expect(paths.length).toBeGreaterThan(rows.length + 1);
    });

    it('탭 묶음 줄에 아이콘과 두 언어 이름이 있다', () => {
      expect(
        hubs.filter(
          (hub) => hub.icon.trim() === '' || hub.label.trim() === '' || hub.labelVi.trim() === '',
        ),
      ).toEqual([]);
    });

    it('탭 묶음 이름이 서로와도, 섹션 이름과도 겹치지 않는다', () => {
      const names = [...hubs.map((hub) => hub.label), ...NAV_GROUPS.map((group) => group.label)];

      expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
    });

    it('한 묶음 안에서 탭 이름이 겹치지 않는다', () => {
      const clashes = hubs.flatMap((hub) => {
        const labels = hub.tabs.map((tab) => tab.label);

        return labels.filter((label, index) => labels.indexOf(label) !== index);
      });

      expect(clashes).toEqual([]);
    });

    it('NAV_ENTRIES 는 묶음 대신 그 탭들을 묶음의 자리에 묶음의 아이콘으로 담는다', () => {
      const expected = [NAV_LEAD, ...rows].flatMap((entry) =>
        navEntryPaths(entry).map((path) => `${path} → ${entry.icon}`),
      );

      expect(allEntries.map((entry) => `${entry.to} → ${entry.icon}`)).toEqual(expected);
      expect(allEntries.some((entry) => entry.tabs !== undefined)).toBe(false);
    });
  });

  it('navEntryPaths — 묶음이면 탭 주소 전부, 아니면 자기 주소 하나', () => {
    expect(navEntryPaths({ to: '/a', icon: 'x', label: '가', labelVi: 'A' })).toEqual(['/a']);
    expect(
      navEntryPaths({
        to: '/b',
        icon: 'x',
        label: '나',
        labelVi: 'B',
        tabs: [
          { to: '/b', label: '다', labelVi: 'C' },
          { to: '/c', label: '라', labelVi: 'D' },
        ],
      }),
    ).toEqual(['/b', '/c']);
  });

  it('항목마다 정해진 아이콘을 쓴다', () => {
    expect(allEntries.map((entry) => `${entry.to} → ${entry.icon}`)).toEqual([
      '/dashboard → dashboard',
      '/logistics/inbound-schedule → local_shipping',
      '/logistics/inbound-work-record → local_shipping',
      '/logistics/inbound-excess → local_shipping',
      '/logistics/material-lot-issue → local_shipping',
      '/logistics/stock-status → inventory',
      '/logistics/stock-direct-registration → inventory',
      '/production/material-issue-requests → outbox',
      '/production/warehouse-replenishment → outbox',
      '/production/material-readiness → outbox',
      '/production/warehouse-movements → outbox',
      '/logistics/supplier-return → outbox',
      '/logistics/disposal-issue → outbox',
      '/production/warehouse-replenishment-settings → outbox',
      '/logistics/document-progress → manage_search',
      '/logistics/iqc-inspection → troubleshoot',
      '/quality/pqc-inspections → troubleshoot',
      '/shipment/oqc-inspection → troubleshoot',
      '/master-data/inspection-standard → rule_settings',
      '/master-data/xrf-materials → science',
      '/master-data/defect-cause-code → report',
      '/master-data/defect-process-mapping → report',
      '/quality/inspection-results → analytics',
      '/quality/defect-analysis → analytics',
      '/quality/inspection-sheets → analytics',
      '/quality/lot-status → history',
      '/quality/suspicious-material-hold → history',
      '/production/production-orders → account_tree',
      '/production/work-order-progress → monitoring',
      '/production/material-trace → timeline',
      '/production/product-trace → manage_search',
      '/production/work-order-close → archive',
      '/shipment/shipment-request-create → assignment',
      '/shipment/shipment-schedule → event_note',
      '/shipment/product-stock-status → inventory',
      '/shipment/product-stock-direct-registration → inventory',
      '/shipment/return-receipts → keyboard_return',
      '/shipment/disposition-requests → keyboard_return',
      '/approval/inbox → inbox',
      '/notification/center → notifications',
      '/notification/notices → campaign',
      '/master-data/item-extended-attrs → category',
      '/master-data/item-boms → category',
      '/master-data/routing → account_tree',
      '/master-data/processes → account_tree',
      '/equipment/master → precision_manufacturing',
      '/equipment/tool-master → handyman',
      '/equipment/shot-conversion → handyman',
      '/equipment/gauge-master → straighten',
      '/master-data/warehouse-location → warehouse',
      '/master-data/warehouse-layout → warehouse',
      '/equipment/work-calendar → calendar_month',
      '/master-data/shifts → schedule',
      '/master-data/integration-sync → sync_alt',
      '/master-data/erp-inbound → sync_alt',
      '/master-data/erp-outbound → sync_alt',
      '/system/erp-data/common-codes → sync_alt',
      '/system/erp-data/employees → sync_alt',
      '/system/erp-data/items → sync_alt',
      '/system/erp-data/partners → sync_alt',
      '/system/erp-data/boms → sync_alt',
      '/system/erp-data/purchase-orders → sync_alt',
      '/system/erp-data/sales-orders → sync_alt',
      '/system/erp-data/production-orders → sync_alt',
      '/system/users-roles → manage_accounts',
      '/system/approval-route → approval',
      '/notification/recipient-settings → notifications_active',
      '/notification/handover-settings → assignment_ind',
      '/notification/zalo-connection → link',
      '/notification/dispatch-history → history',
      '/master-data/common-code → list_alt',
      '/system/plant-working-days → event_available',
      '/system/auto-close-setting → event_repeat',
      '/system/terminal-process-map → tablet_android',
    ]);
  });
});

describe('화면 안 탭 검색 이름', () => {
  const byPath = (path: string): NavEntry | undefined =>
    NAV_GROUPS.flatMap((group) => group.items).find((item) => item.to === path);
  const names = (path: string, locale: 'ko' | 'vi'): readonly string[] =>
    (byPath(path)?.screenTabLinks ?? []).map((tab) => (locale === 'ko' ? tab.label : tab.labelVi));

  it.each([
    ['ko', ko],
    ['vi', vi],
  ] as const)('%s — 생산라인 관리 · 사용자 역할 권한 관리 · 공통코드·조직·작업자', (locale, m) => {
    expect(names('/equipment/master', locale)).toEqual([
      m.equipmentMaster.views.assets,
      m.equipmentMaster.views.equipment,
      m.equipmentMaster.inspectionItem.tabLabel,
    ]);
    expect(names('/system/users-roles', locale)).toEqual([
      m.usersRoles.tabs.users,
      m.usersRoles.tabs.roles,
    ]);
    expect(names('/master-data/common-code', locale)).toEqual([
      m.commonCode.tabs.code,
      m.commonCode.tabs.org,
      m.commonCode.tabs.worker,
      m.commonCode.tabs.partner,
    ]);
  });
});

describe('navMenuPath', () => {
  it('주소에 닿는 메뉴의 경로를 사이드바 이름 그대로 만든다', () => {
    expect(navMenuPath('/system/users-roles')).toBe('시스템 관리 › 사용자 역할 권한 관리');
  });

  it('사이드바에 없는 주소는 null이다', () => {
    expect(navMenuPath('/no-such-screen')).toBeNull();
  });
});
