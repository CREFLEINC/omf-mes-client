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
  it('적용된 조건이 컨트롤에 서 있다', () => {
    renderBar({ appliedFilters: applied({ q: 'GI-2026' }) });

    expect(screen.getByLabelText(t.historyFields.q)).toHaveValue('GI-2026');
  });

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

  it('기간이 시작일 · 종료일 두 칸이다', () => {
    renderBar();

    expect(screen.getAllByLabelText(t.historyFields.periodFrom)).toHaveLength(1);
    expect(screen.getAllByLabelText(t.historyFields.periodTo)).toHaveLength(1);
  });

  it('기본 기간이 없다는 사실은 출고일 옆 ⓘ 의 설명으로 읽힌다', () => {
    renderBar();

    expect(screen.getByRole('button', { name: t.historyFilters.periodNote })).toBeInTheDocument();
    expect(screen.queryByText(t.historyFilters.periodNote)).not.toBeInTheDocument();
  });

  it('라벨이 대상 조건 줄과 다르다', () => {
    expect(t.historyFields.periodFrom).not.toBe(t.fields.periodFrom);
    expect(t.historyFields.periodTo).not.toBe(t.fields.periodTo);
    expect(t.historyFields.q).not.toBe(t.fields.q);
  });

  it('창고 조건 칸을 두지 않는다', () => {
    renderBar();

    expect(screen.queryByLabelText(t.fields.warehouse)).not.toBeInTheDocument();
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
  it('값 목록이 비어도 칸 아래에 안내문을 달지 않는다', () => {
    renderBar();

    expect(screen.queryByText(messages.pendingCode.note)).not.toBeInTheDocument();
  });

  it('비어 있어도 아무것도 잠그지 않는다', () => {
    renderBar({ appliedFilters: applied({ q: 'GI-2026' }) });

    expect(screen.getByRole('button', { name: messages.common.search })).toBeEnabled();
    expect(screen.getByRole('button', { name: messages.common.reset })).toBeEnabled();
  });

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

  it('값 목록이 차면 「전체」로 되돌릴 수 있다', () => {
    renderBar({ reasonOptions: [{ value: 'SAMPLE_GI_REASON_A', label: 'SAMPLE_GI_REASON_A' }] });

    expect(screen.getByLabelText(t.historyFields.reason)).toBeEnabled();
  });
});

describe('GiFilterBar — 조건 칩', () => {
  it('접힌 칸에 걸린 조건만 칩이 된다', () => {
    renderBar({
      appliedFilters: applied({
        from: '2026-08-01',
        to: '2026-08-05',
        status: 'SAMPLE_GI_STATUS_A',
        q: 'GI-2026',
      }),
    });

    expect(screen.getByText(t.historyFilters.chipStatus('SAMPLE_GI_STATUS_A'))).toBeInTheDocument();
    expect(screen.queryByText(t.historyFilters.chipQ('GI-2026'))).not.toBeInTheDocument();
    expect(
      screen.queryByText(t.historyFilters.chipPeriodBoth('2026-08-01', '2026-08-05')),
    ).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /조건 해제$/ })).toHaveLength(1);
  });

  it('×를 누르면 그 조건만 푼다', async () => {
    const { onRemoveFilter, user } = renderBar({
      appliedFilters: applied({ status: 'SAMPLE_GI_STATUS_A' }),
    });

    await user.click(screen.getByRole('button', { name: t.historyFilters.chipRemoveStatus }));

    expect(onRemoveFilter).toHaveBeenCalledWith('status');
  });

  it('출고 유형 · 상태는 「조건 더보기」에 접혀 있고, 펼치면 칩을 거둔다', async () => {
    const { user } = renderBar({ appliedFilters: applied({ status: 'SAMPLE_GI_STATUS_A' }) });
    const more = screen.getByRole('button', { name: messages.common.filterMore.open });

    expect(more).toHaveAttribute('aria-expanded', 'false');

    await user.click(more);

    expect(screen.getByLabelText(t.historyFields.issueType)).toBeVisible();
    expect(screen.getByLabelText(t.historyFields.status)).toBeVisible();
    expect(
      screen.queryByText(t.historyFilters.chipStatus('SAMPLE_GI_STATUS_A')),
    ).not.toBeInTheDocument();
  });

  it('조건이 없으면 칩도 없다', () => {
    renderBar();

    expect(screen.getByRole('button', { name: messages.common.search })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /조건 해제$/ })).not.toBeInTheDocument();
  });
});

describe('GiFilterBar — 주소가 정본이다', () => {
  it('내용이 같은 새 객체로 다시 그려도 치던 값이 남는다', async () => {
    const props = baseProps();
    const { rerender } = render(<GiFilterBar {...props} />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(t.historyFields.q), 'GI-2026');

    rerender(<GiFilterBar {...props} appliedFilters={{ ...DEFAULT_ISSUE_FILTERS }} />);

    expect(screen.getByLabelText(t.historyFields.q)).toHaveValue('GI-2026');
  });

  it('주소의 값이 실제로 바뀌면 그 값으로 되돌아간다', async () => {
    const props = baseProps();
    const { rerender } = render(<GiFilterBar {...props} />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(t.historyFields.q), 'GI-2026');

    rerender(<GiFilterBar {...props} appliedFilters={applied({ q: 'GI-9999' })} />);

    expect(screen.getByLabelText(t.historyFields.q)).toHaveValue('GI-9999');
  });
});
