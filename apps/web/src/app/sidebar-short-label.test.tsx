import { LOCALES, setLocale } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { SessionProvider } from '../patterns/session';
import { renderWithProviders } from '../test/api-harness';
import { NAV_GROUPS, navSidebarLabel, type NavEntry } from './nav-tree';

/**
 * vi 사이드바 전용 짧은 이름(omf-all-around#449).
 *
 * 사이드바 2단 이름 칸(약 136px)을 넘는 vi 이름은 사이드바에서만 짧은 이름(`sidebarLabelVi`)을 그리고,
 * 화면 제목·탐색 경로는 긴 이름(`labelVi`)을 그대로 쓴다. 전체 이름은 항목의 `title` 에 남는다.
 */

/** ⚠ `vi` 는 vitest 의 이름이다 — 문구 쪽은 다른 이름으로 받는다. */
const viMessages = LOCALES.vi;

/** 자재 재고 관리 — 짧은 이름이 있는 탭 없는 항목(셸이 탐색 경로를 세운다). */
const STOCK = NAV_GROUPS.flatMap((group) => group.items).find(
  (item) => item.to === '/logistics/stock-status',
) as NavEntry;

/** ⭐ 화면 모듈은 언어를 고른 «뒤에» 싣는다 — `shell-vi-labels.test.tsx` 와 같은 이유. */
let AppLayout: typeof import('./layout').AppLayout;

beforeAll(async () => {
  setLocale('vi');
  ({ AppLayout } = await import('./layout'));
});

afterAll(() => {
  setLocale('ko');
});

const renderShellAt = (route: string): void => {
  renderWithProviders(
    <SessionProvider>
      <AppLayout>{'Nội dung thử'}</AppLayout>
    </SessionProvider>,
    { session: null, route },
  );
};

const sidebar = (): HTMLElement =>
  screen.getByRole('navigation', { name: viMessages.common.shell.mainMenu });

describe('navSidebarLabel', () => {
  it('짧은 이름이 있는 항목을 골랐다', () => {
    expect(STOCK.sidebarLabelVi).toBe('Tồn kho vật tư');
    expect(STOCK.labelVi).toBe('Quản lý tồn kho vật tư');
  });

  it('vi 이면 짧은 이름, ko 이면 한국어 이름, 짧은 이름이 없으면 labelVi', () => {
    expect(navSidebarLabel(STOCK)).toBe('Tồn kho vật tư');
    expect(navSidebarLabel({ to: '/x', icon: 'x', label: '가', labelVi: 'A' })).toBe('A');

    setLocale('ko');
    try {
      expect(navSidebarLabel(STOCK)).toBe('자재 재고 관리');
    } finally {
      setLocale('vi');
    }
  });

  it('짧은 이름은 비어 있지 않고 원래 이름보다 짧다', () => {
    const shortened = NAV_GROUPS.flatMap((group) => group.items).filter(
      (item) => item.sidebarLabelVi !== undefined,
    );

    expect(shortened.length).toBeGreaterThan(0);
    for (const item of shortened) {
      expect(item.sidebarLabelVi?.trim()).not.toBe('');
      expect(item.sidebarLabelVi?.length ?? 0).toBeLessThan(item.labelVi.length);
    }
  });

  it('같은 묶음 안에서 짧은 이름이 서로 겹치지 않는다', () => {
    for (const group of NAV_GROUPS) {
      const names = group.items.map(navSidebarLabel);

      expect(new Set(names).size).toBe(names.length);
    }
  });
});

describe('사이드바 — vi 짧은 이름 · 전체 이름 툴팁', () => {
  it('사이드바는 짧은 이름을 그리고 title 에 긴 이름을 단다 · 탐색 경로는 긴 이름', () => {
    renderShellAt('/logistics/stock-status');

    const link = within(sidebar()).getByRole('link', { name: 'Tồn kho vật tư' });

    expect(link).toHaveAttribute('title', 'Quản lý tồn kho vật tư');
    expect(
      within(sidebar()).queryByRole('link', { name: 'Quản lý tồn kho vật tư' }),
    ).not.toBeInTheDocument();
    /* 셸이 세우는 탐색 경로(본문 맨 위)는 긴 이름이다. */
    const crumb = screen.getByRole('navigation', { name: viMessages.common.shell.breadcrumb });

    expect(within(crumb).getByText('Quản lý tồn kho vật tư')).toBeInTheDocument();
  });

  it('묶음 손잡이에도 전체 이름 title 이 선다', () => {
    renderShellAt('/logistics/stock-status');

    const toggle = within(sidebar()).getByRole('button', { name: /^Mua \/ vật tư \(/ });

    expect(toggle).toHaveAttribute('title', 'Mua / vật tư');
  });

  it.each(['Quản lý tồn kho vật tư', 'Tồn kho vật tư'])(
    '메뉴 검색은 긴 이름·짧은 이름 둘 다로 찾는다 — 「%s」',
    async (query) => {
      const user = userEvent.setup();

      renderShellAt('/dashboard');

      await user.type(
        within(sidebar()).getByRole('searchbox', { name: viMessages.shellNav.search.label }),
        query,
      );

      expect(within(sidebar()).getByRole('link', { name: 'Tồn kho vật tư' })).toBeInTheDocument();
    },
  );
});
