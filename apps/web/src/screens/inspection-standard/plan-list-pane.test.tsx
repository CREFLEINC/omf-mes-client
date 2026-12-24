import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { headerText } from '../../test/header-text';
import { DEFAULT_PLAN_FILTERS } from './code-options';
import { toPageView } from './pagination';
import { inspectionPlanFixtures } from './fixtures';
import { PlanListPane } from './plan-list-pane';
import type { PlanFilters } from './types';

vi.mock('../../patterns/item-text');

const renderPane = (overrides: Partial<Parameters<typeof PlanListPane>[0]> = {}) => {
  const onApplyFilters = vi.fn<(next: PlanFilters) => void>();
  const onSelect = vi.fn<(id: number) => void>();
  const onChangePage = vi.fn<(page: number) => void>();

  render(
    <PlanListPane
      plans={inspectionPlanFixtures}
      isLoading={false}
      appliedFilters={DEFAULT_PLAN_FILTERS}
      onApplyFilters={onApplyFilters}
      pageView={toPageView({ page: 1, size: 50, total: 3 }, 3)}
      pageMeta={{ page: 1, size: 50, total: 3 }}
      onChangePageSize={vi.fn()}
      onChangePage={onChangePage}
      selectedPlanId={null}
      onSelect={onSelect}
      loadError={null}
      itemPartsOf={(itemId) =>
        itemId === null || itemId === undefined
          ? null
          : { name: `품목 ${String(itemId)}`, code: `CODE-${String(itemId)}` }
      }
      {...overrides}
    />,
  );

  return { onApplyFilters, onSelect, onChangePage, user: userEvent.setup() };
};

describe('PlanListPane — 목록 표시', () => {
  it('유형과 품목·상태·사용 열을 낸다 — 기준코드 · 기준명 · 승인 열은 없다', () => {
    renderPane();

    const headers = screen.getAllByRole('columnheader').map(headerText);
    expect(headers).toEqual(['검사 유형', '품목코드', '품목명', '규격', '상태', '사용 유무']);
  });

  it('검사 유형 단추를 누르면 그 기준 번호를 알린다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(screen.getByRole('button', { name: /, 합성 검사기준 C$/ }));

    expect(onSelect).toHaveBeenCalledWith(3003);
  });

  it('단추 밖의 칸(품목명)을 눌러도 그 줄의 기준을 고른다', async () => {
    const { onSelect, user } = renderPane();

    const row = screen.getAllByRole('row')[2]!;
    await user.click(within(row).getAllByRole('cell')[2]!);

    expect(onSelect).toHaveBeenCalledWith(inspectionPlanFixtures[1]?.inspectionPlanId);
  });
});

describe('PlanListPane — 쪽 이동', () => {
  it('다음을 누르면 다음 쪽 번호를 알린다', async () => {
    const { onChangePage, user } = renderPane({
      pageView: toPageView({ page: 2, size: 50, total: 240 }, 50),
      pageMeta: { page: 2, size: 50, total: 240 },
    });

    await user.click(screen.getByRole('button', { name: '다음' }));

    expect(onChangePage).toHaveBeenCalledWith(3);
  });
});
