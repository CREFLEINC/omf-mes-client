import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { pickDateRange } from '../../test/date-picker';
import { GiFilterBar, type GiFilterBarProps } from './gi-filter-bar';
import { DEFAULT_ISSUE_FILTERS, type IssueFilters } from './history-filters';

const t = messages.disposalIssue;

const baseProps = (overrides: Partial<GiFilterBarProps> = {}): GiFilterBarProps => ({
  appliedFilters: DEFAULT_ISSUE_FILTERS,
  issueTypeOptions: [],
  reasonOptions: [],
  statusOptions: [],
  onSearch: vi.fn(),
  onRemoveFilter: vi.fn(),
  onReset: vi.fn(),
  ...overrides,
});

const renderBar = (overrides: Partial<GiFilterBarProps> = {}) => {
  const props = baseProps(overrides);
  const result = render(<GiFilterBar {...props} />);

  return { ...props, ...result, user: userEvent.setup() };
};

const startTrigger = (): HTMLElement => screen.getByLabelText(t.historyFields.periodFrom);
const endTrigger = (): HTMLElement => screen.getByLabelText(t.historyFields.periodTo);

const applied = (overrides: Partial<IssueFilters> = {}): IssueFilters => ({
  ...DEFAULT_ISSUE_FILTERS,
  ...overrides,
});

describe('GiFilterBar — 모아서 적용', () => {
  it('입력만으로는 조회하지 않는다', async () => {
    const { onSearch, user } = renderBar();

    await user.type(screen.getByLabelText(t.historyFields.q), 'GI');

    expect(onSearch).not.toHaveBeenCalled();
  });

  it('조회를 누르면 지금 고친 조건이 통째로 나간다', async () => {
    const { onSearch, user } = renderBar();

    await user.type(screen.getByLabelText(t.historyFields.q), 'GI-2026');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith(applied({ q: 'GI-2026' }));
  });

  it('기간을 시작일 · 종료일 두 칸에서 고르고 조회에 함께 싣는다', async () => {
    const { onSearch, user } = renderBar();

    await pickDateRange(user, startTrigger(), endTrigger(), '2026-08-01', '2026-08-05');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith(applied({ from: '2026-08-01', to: '2026-08-05' }));
  });
});

describe('GiFilterBar — 초기화', () => {
  it('초기화가 자기 편집 상태까지 비운다', async () => {
    const { onReset, onSearch, user } = renderBar();

    await user.type(screen.getByLabelText(t.historyFields.q), 'GI-2026');
    await pickDateRange(user, startTrigger(), endTrigger(), '2026-08-01', '2026-08-05');
    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    expect(onReset).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenLastCalledWith(DEFAULT_ISSUE_FILTERS);
  });
});

describe('GiFilterBar — 자리표시 코드 셋', () => {
  it('값 목록이 차면 고를 수 있다', async () => {
    const { onSearch, user } = renderBar({
      statusOptions: [{ value: 'SAMPLE_GI_STATUS_A', label: 'SAMPLE_GI_STATUS_A' }],
    });

    expect(screen.queryByText(messages.pendingCode.note)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
    await user.click(screen.getByLabelText(t.historyFields.status));
    await user.click(screen.getByRole('option', { name: 'SAMPLE_GI_STATUS_A' }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith(applied({ status: 'SAMPLE_GI_STATUS_A' }));
  });
});

describe('GiFilterBar — 조건 칩', () => {
  it('×를 누르면 그 조건만 푼다', async () => {
    const { onRemoveFilter, user } = renderBar({
      appliedFilters: applied({ status: 'SAMPLE_GI_STATUS_A' }),
    });

    await user.click(screen.getByRole('button', { name: t.historyFilters.chipRemoveStatus }));

    expect(onRemoveFilter).toHaveBeenCalledWith('status');
  });
});
