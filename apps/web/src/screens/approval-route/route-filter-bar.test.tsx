import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_FILTERS } from './filters';
import { BUSINESS_UNIT_LABEL } from './fixtures';
import { RouteFilterBar, type RouteFilterBarProps } from './route-filter-bar';

const t = messages.approvalRoute;

const baseProps = (overrides: Partial<RouteFilterBarProps> = {}): RouteFilterBarProps => ({
  appliedFilters: DEFAULT_FILTERS,
  approvalTypeOptions: [],
  businessUnitOptions: [{ value: '9101', label: BUSINESS_UNIT_LABEL }],
  onSearch: vi.fn(),
  onReset: vi.fn(),
  ...overrides,
});

const renderBar = (overrides: Partial<RouteFilterBarProps> = {}) => {
  const props = baseProps(overrides);
  const result = render(<RouteFilterBar {...props} />);

  return { ...props, ...result, user: userEvent.setup() };
};

describe('RouteFilterBar — 모아서 적용', () => {
  it('입력만으로는 조회하지 않는다', async () => {
    const { onSearch, user } = renderBar();

    await user.type(screen.getByLabelText(t.fields.q), 'SAMPLE');

    expect(onSearch).not.toHaveBeenCalled();
  });

  it('조회를 누르면 지금 고친 조건이 통째로 나간다', async () => {
    const { onSearch, user } = renderBar();

    await user.type(screen.getByLabelText(t.fields.q), 'SAMPLE');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith({ ...DEFAULT_FILTERS, q: 'SAMPLE' });
  });

  it('사업부를 고르면 조회에 함께 실린다', async () => {
    const { onSearch, user } = renderBar();

    await user.click(screen.getByRole('combobox', { name: t.filters.businessUnitSelect }));
    await user.click(screen.getByRole('option', { name: BUSINESS_UNIT_LABEL }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith({ ...DEFAULT_FILTERS, businessUnitId: '9101' });
  });

  it('「미사용 포함」을 켜면 조회에 함께 실린다', async () => {
    const { onSearch, user } = renderBar();

    await user.click(screen.getByRole('checkbox', { name: messages.common.includeInactive }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith({ ...DEFAULT_FILTERS, includeInactive: true });
  });

  it('검색칸에서 엔터로도 조회된다', async () => {
    const { onSearch, user } = renderBar();

    await user.type(screen.getByLabelText(t.fields.q), 'SAMPLE{Enter}');

    expect(onSearch).toHaveBeenCalledWith({ ...DEFAULT_FILTERS, q: 'SAMPLE' });
  });

  it('초기화는 바뀐 것이 생겨야 나타나고, 자기 편집 상태까지 함께 비운다', async () => {
    const { onReset, user } = renderBar();
    expect(screen.queryByRole('button', { name: messages.common.reset })).toBeNull();

    await user.type(screen.getByLabelText(t.fields.q), 'SAMPLE');
    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    expect(onReset).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(t.fields.q)).toHaveValue('');
    expect(screen.queryByRole('button', { name: messages.common.reset })).toBeNull();
  });
});
