import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { goodsIssueFixtures, warehouseFixtures } from './fixtures';
import { GiTable, type GiTableProps } from './gi-table';
import type { ReferenceSource } from './lookups';

const t = messages.disposalIssue;

const warehouseSource = (overrides: Partial<ReferenceSource> = {}): ReferenceSource => ({
  entries: warehouseFixtures.map((warehouse) => ({
    value: String(warehouse.warehouseId),
    label: `${warehouse.warehouseCode} · ${warehouse.warehouseName}`,
    isActive: warehouse.isActive,
  })),
  isError: false,
  isLoading: false,
  truncated: false,
  ...overrides,
});

const baseProps = (overrides: Partial<GiTableProps> = {}): GiTableProps => ({
  rows: goodsIssueFixtures,
  isLoading: false,
  isBeyondLast: false,
  selectedIssueId: null,
  warehouseLookup: warehouseSource(),
  onFirstPage: vi.fn(),
  onToggleSelect: vi.fn(),
  onRetryReferences: vi.fn(),
  ...overrides,
});

const renderTable = (overrides: Partial<GiTableProps> = {}) => {
  const props = baseProps(overrides);
  const result = render(<GiTable {...props} />);

  return { ...props, ...result, user: userEvent.setup() };
};

describe('GiTable — 행 표기', () => {
  it('참조 실패는 사유와 복구 경로를 함께 낸다', async () => {
    const { onRetryReferences, user } = renderTable({
      warehouseLookup: warehouseSource({ entries: [], isError: true }),
    });

    expect(screen.getAllByText(t.values.referenceFailed).length).toBe(goodsIssueFixtures.length);

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetryReferences).toHaveBeenCalledTimes(1);
  });
});

describe('GiTable — 고르기', () => {
  it('행 아무 곳이나 누르면 그 품의를 고른다 — 행 이름이 어느 건인지 밝힌다', async () => {
    const { onToggleSelect, user } = renderTable();

    await user.click(
      screen.getByRole('button', { name: t.actions.selectIssueRow('GI-2026-950001') }),
    );

    expect(onToggleSelect).toHaveBeenCalledWith(9501);
  });
});

describe('GiTable — 빈 상태와 불러오는 중', () => {
  it('쪽 밖은 다른 안내와 첫 쪽 경로를 낸다', async () => {
    const { onFirstPage, user } = renderTable({ rows: [], isBeyondLast: true });

    expect(screen.getByText(t.empty.historyBeyondLastTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.historyNoResultTitle)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));

    expect(onFirstPage).toHaveBeenCalledTimes(1);
  });
});
