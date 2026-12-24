import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { BUSINESS_UNIT_LABEL, routeViewFixtures } from './fixtures';
import { toPageView } from './pagination';
import { RouteListPane, type RouteListPaneProps } from './route-list-pane';

const t = messages.approvalRoute;

const businessUnitLabel = (businessUnitId: number | null): string =>
  businessUnitId === null ? t.values.allBusinessUnits : BUSINESS_UNIT_LABEL;

const baseProps = (overrides: Partial<RouteListPaneProps> = {}): RouteListPaneProps => ({
  routes: routeViewFixtures,
  isLoading: false,
  pageView: toPageView(
    { page: 1, size: 20, total: routeViewFixtures.length },
    routeViewFixtures.length,
  ),
  pageMeta: { page: 1, size: 20, total: routeViewFixtures.length },
  onChangePage: vi.fn(),
  onChangePageSize: vi.fn(),
  selectedRouteId: null,
  onSelect: vi.fn(),
  businessUnitLabel,
  loadError: null,
  ...overrides,
});

const renderPane = (overrides: Partial<RouteListPaneProps> = {}) => {
  const props = baseProps(overrides);
  const result = render(<RouteListPane {...props} />);

  return { ...props, ...result, user: userEvent.setup() };
};

describe('RouteListPane — 고르기', () => {
  it('행을 누르면 그 결재선 번호를 준다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(
      screen.getByRole('button', {
        name: t.actions.selectRow('재고 조정', BUSINESS_UNIT_LABEL),
      }),
    );

    expect(onSelect).toHaveBeenCalledWith(9003);
  });
});

describe('RouteListPane — 빈 상태와 실패', () => {
  it('범위 밖에서는 첫 쪽으로 돌아갈 수 있다', async () => {
    const { onChangePage, user } = renderPane({
      routes: [],
      pageView: toPageView({ page: 5, size: 20, total: 45 }, 0),
    });

    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));

    expect(onChangePage).toHaveBeenCalledWith(1);
  });
});
