import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { goodsReceiptFixtures, warehouseFixtures } from './fixtures';
import { GrTable, type GrTableProps } from './gr-table';
import type { ReferenceSource } from './lookups';

const t = messages.supplierReturn;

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

const baseProps = (overrides: Partial<GrTableProps> = {}): GrTableProps => ({
  rows: goodsReceiptFixtures,
  isLoading: false,
  isBeyondLast: false,
  selectedReceiptId: null,
  warehouseLookup: warehouseSource(),
  isLocked: false,
  onFirstPage: vi.fn(),
  onToggleSelect: vi.fn(),
  onRetryReferences: vi.fn(),
  ...overrides,
});

const renderTable = (overrides: Partial<GrTableProps> = {}) => {
  const props = baseProps(overrides);
  const result = render(<GrTable {...props} />);

  return { ...props, ...result, user: userEvent.setup() };
};

describe('GrTable — 고르기', () => {
  it('행 아무 곳이나 누르면 그 전표를 고른다 — 행 이름이 어느 건인지 밝힌다', async () => {
    const { onToggleSelect, user } = renderTable();

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900001') }));

    expect(onToggleSelect).toHaveBeenCalledWith(9001);
  });
});

describe('GrTable — 빈 상태와 실패', () => {
  it('쪽 밖이면 첫 쪽으로 가는 길을 낸다', async () => {
    const { onFirstPage, user } = renderTable({ rows: [], isBeyondLast: true });

    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
    expect(screen.getByText(t.empty.beyondLastTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));

    expect(onFirstPage).toHaveBeenCalledTimes(1);
  });

  it('참조 실패에는 사유와 다시 시도를 함께 낸다', async () => {
    const { onRetryReferences, user } = renderTable({
      warehouseLookup: warehouseSource({ isError: true }),
    });

    expect(screen.getByText(t.reasons.referencesFailed)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetryReferences).toHaveBeenCalledTimes(1);
  });
});

describe('GrTable — 전송 중 잠금', () => {
  it('전송 중에는 행을 눌러도 고르지 않는다', async () => {
    const { onToggleSelect, user } = renderTable({ isLocked: true });

    for (const row of goodsReceiptFixtures) {
      await user.click(
        screen.getByRole('button', { name: t.actions.selectRow(row.goodsReceiptNo) }),
      );
    }
    expect(onToggleSelect).not.toHaveBeenCalled();
  });

  it('전송 중이 아니면 행을 눌러 고른다', async () => {
    const { onToggleSelect, user } = renderTable();

    for (const row of goodsReceiptFixtures) {
      await user.click(
        screen.getByRole('button', { name: t.actions.selectRow(row.goodsReceiptNo) }),
      );
    }
    expect(onToggleSelect).toHaveBeenCalledTimes(goodsReceiptFixtures.length);
  });
});
