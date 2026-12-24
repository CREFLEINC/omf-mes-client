import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { partnerFixtures } from './fixtures';
import { EMPTY_PARTNER_FILTERS, PartnerListPane } from './partner-list-pane';
import { toPageView } from './pagination';
import type { PartnerFilters } from './types';

const baseProps = (
  overrides: Partial<Parameters<typeof PartnerListPane>[0]> = {},
): Parameters<typeof PartnerListPane>[0] => ({
  partners: partnerFixtures,
  isLoading: false,
  appliedFilters: EMPTY_PARTNER_FILTERS,
  onApplyFilters: vi.fn<(next: PartnerFilters) => void>(),
  pageView: toPageView(
    { page: 1, size: 50, total: partnerFixtures.length },
    partnerFixtures.length,
  ),
  pageMeta: { page: 1, size: 50, total: partnerFixtures.length },
  onChangePage: vi.fn<(page: number) => void>(),
  onChangePageSize: vi.fn(),
  selectedPartnerId: null,
  onSelect: vi.fn<(partnerId: number) => void>(),
  loadError: null,
  ...overrides,
});

const renderPane = (overrides: Partial<Parameters<typeof PartnerListPane>[0]> = {}) => {
  const props = baseProps(overrides);
  const view = render(<PartnerListPane {...props} />);

  return { ...props, ...view, user: userEvent.setup() };
};

describe('PartnerListPane — 목록 표시', () => {
  it('거래처코드·거래처명 두 열만 낸다', () => {
    renderPane();

    const headers = screen
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent?.replace('drag_indicator', ''));
    expect(headers).toEqual(['거래처코드', '거래처명']);
  });

  it('거래처코드를 누르면 그 거래처 번호를 알린다', async () => {
    const { onSelect, user } = renderPane();

    await user.click(screen.getByRole('button', { name: 'SAMPLE-PTNR-C' }));

    expect(onSelect).toHaveBeenCalledWith(9003);
  });
});

describe('PartnerListPane — 조건', () => {
  it('검색어를 넣고 조회를 누르면 그 조건을 알린다', async () => {
    const { onApplyFilters, user } = renderPane();

    await user.type(screen.getByLabelText('거래처 검색'), 'SAMPLE');
    await user.click(screen.getByRole('button', { name: '조회' }));

    expect(onApplyFilters).toHaveBeenCalledWith({ q: 'SAMPLE', includeInactive: false });
  });

  it('미사용 포함은 켜는 즉시 적용된다', async () => {
    const { onApplyFilters, user } = renderPane();

    await user.click(screen.getByRole('checkbox', { name: '미사용 포함' }));

    expect(onApplyFilters).toHaveBeenCalledWith({ q: '', includeInactive: true });
  });

  it('초기화를 누르면 빈 조건을 알린다', async () => {
    const { onApplyFilters, user } = renderPane({
      appliedFilters: { q: 'SAMPLE', includeInactive: true },
    });

    await user.click(screen.getByRole('button', { name: '초기화' }));

    expect(onApplyFilters).toHaveBeenCalledWith(EMPTY_PARTNER_FILTERS);
  });
});

describe('PartnerListPane — 빈 상태', () => {
  it('조건이 걸린 0건에는 초기화로 돌아갈 길을 함께 준다', async () => {
    const { onApplyFilters, user } = renderPane({
      partners: [],
      appliedFilters: { q: 'SAMPLE', includeInactive: false },
      pageView: toPageView({ page: 1, size: 50, total: 0 }, 0),
    });

    expect(screen.getByText('조건에 맞는 거래처가 없습니다')).toBeInTheDocument();
    expect(screen.queryByText('등록된 거래처가 없습니다')).not.toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: '초기화' })[0]!);
    expect(onApplyFilters).toHaveBeenCalledWith(EMPTY_PARTNER_FILTERS);
  });

  it('범위 밖 쪽에는 첫 쪽으로 돌아갈 길을 준다', async () => {
    const { onChangePage, user } = renderPane({
      partners: [],
      pageView: toPageView({ page: 9, size: 50, total: 240 }, 0),
    });

    expect(screen.getByText('이 쪽에는 결과가 없습니다')).toBeInTheDocument();
    expect(screen.queryByText('등록된 거래처가 없습니다')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '첫 쪽으로' }));
    expect(onChangePage).toHaveBeenCalledWith(1);
  });
});

describe('PartnerListPane — 쪽 이동', () => {
  it('다음을 누르면 다음 쪽을 알린다', async () => {
    const { onChangePage, user } = renderPane({
      pageView: toPageView({ page: 2, size: 50, total: 240 }, 50),
      pageMeta: { page: 2, size: 50, total: 240 },
    });

    await user.click(screen.getByRole('button', { name: '다음' }));

    expect(onChangePage).toHaveBeenCalledWith(3);
  });
});
