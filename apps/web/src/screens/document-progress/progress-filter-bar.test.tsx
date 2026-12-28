import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { pickDate, pickDateRange } from '../../test/date-picker';
import { toDocumentTypeOptions } from './document-types';
import { DEFAULT_PROGRESS_FILTERS, type ProgressFilters } from './filters';
import { documentTypeFixtures } from './fixtures';
import { ProgressFilterBar, type ProgressFilterBarProps } from './progress-filter-bar';

const t = messages.documentProgress;

const baseProps = (overrides: Partial<ProgressFilterBarProps> = {}): ProgressFilterBarProps => ({
  appliedFilters: DEFAULT_PROGRESS_FILTERS,
  documentTypeOptions: [],
  statusOptions: [],
  warehouseOptions: [],
  onSearch: vi.fn(),
  onRemoveFilter: vi.fn(),
  onReset: vi.fn(),
  ...overrides,
});

const renderBar = (overrides: Partial<ProgressFilterBarProps> = {}) => {
  const props = baseProps(overrides);
  const result = render(<ProgressFilterBar {...props} />);

  return { ...props, ...result, user: userEvent.setup() };
};

const startTrigger = (): HTMLElement => screen.getByLabelText(t.fields.periodFrom);
const endTrigger = (): HTMLElement => screen.getByLabelText(t.fields.periodTo);

const openMore = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.click(screen.getByRole('button', { name: messages.common.filterMore.open }));
};

const applied = (overrides: Partial<ProgressFilters> = {}): ProgressFilters => ({
  ...DEFAULT_PROGRESS_FILTERS,
  ...overrides,
});

describe('ProgressFilterBar — 모아서 적용', () => {
  it('입력만으로는 조회하지 않는다', async () => {
    const { onSearch, user } = renderBar();

    await user.type(screen.getByLabelText(t.fields.q), 'SY');

    expect(onSearch).not.toHaveBeenCalled();
  });

  it('조회를 누르면 지금 고친 조건이 통째로 나간다', async () => {
    const { onSearch, user } = renderBar();

    await user.type(screen.getByLabelText(t.fields.q), 'SYN-GR');
    await openMore(user);
    await user.click(screen.getByRole('checkbox', { name: t.fields.cancellableOnly }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith(applied({ q: 'SYN-GR', cancellableOnly: true }));
  });

  it('검색칸에서 엔터로도 조회된다', async () => {
    const { onSearch, user } = renderBar();

    await user.type(screen.getByLabelText(t.fields.q), 'SYN-GR{Enter}');

    expect(onSearch).toHaveBeenCalledWith(applied({ q: 'SYN-GR' }));
  });
});

describe('ProgressFilterBar — 기간은 시작일 · 종료일 두 칸이다', () => {
  it('시작·종료를 함께 고르면 두 값이 함께 나간다', async () => {
    const { onSearch, user } = renderBar();

    await pickDateRange(user, startTrigger(), endTrigger(), '2026-08-01', '2026-08-05');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith(applied({ from: '2026-08-01', to: '2026-08-05' }));
  });

  it('시작일만 고르면 시작일만 조건에 실린다', async () => {
    const { onSearch, user } = renderBar();

    await pickDate(user, startTrigger(), '2026-08-01');
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith(applied({ from: '2026-08-01' }));
  });
});

describe('ProgressFilterBar — 취소 가능 조건', () => {
  it('끈 상태로 조회하면 꺼진 채 나간다', async () => {
    const { onSearch, user } = renderBar();

    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith(applied({ cancellableOnly: false }));
  });

  it('켜면 켜진 채 나간다', async () => {
    const { onSearch, user } = renderBar();

    await openMore(user);
    await user.click(screen.getByRole('checkbox', { name: t.fields.cancellableOnly }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith(applied({ cancellableOnly: true }));
  });
});

describe('ProgressFilterBar — 초기화', () => {
  it('초기화가 자기 편집 상태까지 비운다', async () => {
    const { onReset, onSearch, user } = renderBar();

    await user.type(screen.getByLabelText(t.fields.q), 'SYN-GR');
    await pickDateRange(user, startTrigger(), endTrigger(), '2026-08-01', '2026-08-05');
    await openMore(user);
    await user.click(screen.getByRole('checkbox', { name: t.fields.cancellableOnly }));
    await user.click(screen.getByRole('button', { name: messages.common.reset }));

    expect(onReset).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenLastCalledWith(DEFAULT_PROGRESS_FILTERS);
  });
});

describe('ProgressFilterBar — 선택지', () => {
  it('유형을 고르면 조회에 실린다', async () => {
    const { onSearch, user } = renderBar({
      documentTypeOptions: toDocumentTypeOptions(documentTypeFixtures),
    });

    await user.click(screen.getByLabelText(t.fields.documentType));
    await user.click(screen.getByRole('option', { name: '합성 유형 나' }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith(applied({ documentType: 'GOODS_ISSUE' }));
  });

  it('상태 선택지는 「전체」 다음에 코드가 온다', async () => {
    const { onSearch, user } = renderBar({
      statusOptions: [{ value: 'SYN_STATUS_A', label: '합성 상태 가' }],
    });

    await openMore(user);
    await user.click(screen.getByLabelText(t.fields.status));

    const options = screen.getAllByRole('option');

    expect(options).toHaveLength(2);
    expect(options[0]).toHaveTextContent(t.filters.all);

    await user.click(screen.getByRole('option', { name: '합성 상태 가' }));
    await user.click(screen.getByRole('button', { name: messages.common.search }));

    expect(onSearch).toHaveBeenCalledWith(applied({ status: 'SYN_STATUS_A' }));
  });
});

describe('ProgressFilterBar — 접힌 조건 칩', () => {
  const STATUS_OPTIONS = [{ value: 'SYN_STATUS_A', label: '합성 상태 가' }];

  it('접힌 상태 · 지금 취소 가능한 것만에 걸린 값이 이름으로 칩이 되고, ×가 그 조건만 푼다', async () => {
    const { onRemoveFilter, user } = renderBar({
      statusOptions: STATUS_OPTIONS,
      appliedFilters: applied({ status: 'SYN_STATUS_A', cancellableOnly: true, q: 'SYN-GR' }),
    });

    expect(screen.getByText(t.filters.chipStatus('합성 상태 가'))).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: t.filters.chipRemoveCancellableOnly }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /조건 제거$/u })).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: t.filters.chipRemoveStatus }));

    expect(onRemoveFilter).toHaveBeenCalledWith('status');
  });
});
