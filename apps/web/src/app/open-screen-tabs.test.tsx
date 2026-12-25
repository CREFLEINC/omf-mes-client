import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { useLocation } from 'react-router';

import { SessionProvider } from '../patterns/session';
import { renderWithProviders } from '../test/api-harness';
import { expandAllNavGroups } from '../test/nav-groups';
import { AppLayout } from './layout';

const PROGRESS_HREF = '/production/work-order-progress?workOrderId=50&tab=issues';

const LocationProbe = () => {
  const { pathname, search } = useLocation();

  return <output aria-label="현재 주소">{`${pathname}${search}`}</output>;
};

const renderShell = (route: string) => {
  const user = userEvent.setup();

  renderWithProviders(
    <SessionProvider>
      <AppLayout>
        <LocationProbe />
      </AppLayout>
    </SessionProvider>,
    { session: null, route },
  );
  expandAllNavGroups();

  return { user };
};

const openTabs = (): HTMLElement => screen.getByRole('navigation', { name: '열린 화면' });
const sidebar = (): HTMLElement => screen.getByRole('navigation', { name: '주 메뉴' });
const address = (): string => screen.getByRole('status', { name: '현재 주소' }).textContent;
const openTabNames = (): (string | null)[] =>
  within(openTabs())
    .getAllByRole('link')
    .map((link) => link.textContent);

describe('열린 화면 탭', () => {
  it('메뉴로 다른 화면을 열면 탭이 늘고, 탭과 메뉴는 보던 주소로 돌아간다', async () => {
    const { user } = renderShell(PROGRESS_HREF);

    expect(openTabNames()).toEqual(['W/O 진행현황 조회']);

    await user.click(within(sidebar()).getByRole('link', { name: 'W/O 마감' }));

    expect(address()).toBe('/production/work-order-close');
    expect(openTabNames()).toEqual(['W/O 진행현황 조회', 'W/O 마감']);
    expect(within(openTabs()).getByRole('link', { name: 'W/O 마감' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(sidebar()).getByRole('link', { name: 'W/O 진행현황 조회' })).toHaveAttribute(
      'href',
      PROGRESS_HREF,
    );

    await user.click(within(openTabs()).getByRole('link', { name: 'W/O 진행현황 조회' }));

    expect(address()).toBe(PROGRESS_HREF);
    expect(within(sidebar()).getByRole('link', { name: 'W/O 진행현황 조회' })).toHaveAttribute(
      'href',
      '/production/work-order-progress',
    );
  });

  it('보던 화면을 닫으면 옆 화면으로 이동하고 닫은 탭은 다시 생기지 않는다', async () => {
    const { user } = renderShell(PROGRESS_HREF);
    await user.click(within(sidebar()).getByRole('link', { name: 'W/O 마감' }));

    await user.click(within(openTabs()).getByRole('button', { name: 'W/O 마감 닫기' }));

    expect(address()).toBe(PROGRESS_HREF);
    expect(openTabNames()).toEqual(['W/O 진행현황 조회']);
    expect(within(openTabs()).queryByRole('button')).toBeNull();
  });

  it('다른 화면 모두 닫기는 보던 화면 탭만 남긴다', async () => {
    const { user } = renderShell(PROGRESS_HREF);
    await user.click(within(sidebar()).getByRole('link', { name: 'W/O 마감' }));

    await user.click(screen.getByRole('button', { name: '다른 화면 모두 닫기' }));

    expect(address()).toBe('/production/work-order-close');
    expect(openTabNames()).toEqual(['W/O 마감']);
    expect(screen.queryByRole('button', { name: '다른 화면 모두 닫기' })).toBeNull();
  });

  it('탭 묶음 화면은 탭을 옮겨도 열린 화면 탭 하나로 남는다', async () => {
    const { user } = renderShell('/production/material-issue-requests');

    await user.click(
      within(screen.getByRole('navigation', { name: '출고 관리' })).getByRole('link', {
        name: '공급사 반품',
      }),
    );

    expect(address()).toBe('/logistics/supplier-return');
    expect(openTabNames()).toEqual(['출고 관리']);
  });
});
