import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { goodsReceiptFixtures, INTERNAL_IDS, warehouseFixtures } from './fixtures';
import { buildGrColumns, GrTable, TABLE_MIN_WIDTH_PX, type GrTableProps } from './gr-table';
import type { ReferenceSource } from './lookups';

const t = messages.supplierReturn;

const WAREHOUSE_LABEL = 'SAMPLE-WH-01 · 합성 창고 가';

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

describe('buildGrColumns — 열 폭 예산', () => {
  const columns = buildGrColumns({ warehouseLookup: warehouseSource() });

  it('흡수 열이 정확히 하나다', () => {
    expect(columns.filter((column) => column.width === undefined)).toHaveLength(1);
  });

  it('지정 폭 합과 흡수 예산이 표 하한 안에 든다', () => {
    const fixed = columns.reduce(
      (sum, column) => sum + Number.parseInt(column.width ?? '0px', 10),
      0,
    );

    expect(fixed).toBe(592);
    expect(TABLE_MIN_WIDTH_PX - fixed).toBeGreaterThanOrEqual(200);
  });

  it('열이 다섯이다 — 선택 열 없이 행을 눌러 고른다', () => {
    expect(columns.map((column) => column.key)).toEqual([
      'goodsReceiptNo',
      'warehouse',
      'receiptTypeCode',
      'receiptDatetime',
      'statusCode',
    ]);
  });
});

describe('GrTable — 행 표기', () => {
  it('입고번호와 일시를 읽을 수 있게 낸다', () => {
    renderTable();

    expect(screen.getByText('GR-2026-900001')).toBeInTheDocument();
    expect(screen.getAllByText('2026-08-06 07:12')).toHaveLength(2);
    expect(screen.getByText('2026-08-07 08:05')).toBeInTheDocument();
  });

  it('창고를 이름으로 풀고 번호를 내지 않는다', () => {
    const { container } = renderTable();

    expect(screen.getAllByText(WAREHOUSE_LABEL).length).toBeGreaterThan(0);

    for (const id of INTERNAL_IDS) {
      expect(container.textContent ?? '').not.toContain(id);
    }
  });

  it('목록에 없는 창고는 알 수 없음으로 낸다', () => {
    const { container } = renderTable();

    expect(screen.getByText(t.values.unknown)).toBeInTheDocument();
    expect(container.textContent ?? '').not.toContain('9799');
  });

  it('참조가 아직 오지 않은 것과 목록에 없는 것을 가른다', () => {
    renderTable({ warehouseLookup: warehouseSource({ entries: [], isLoading: true }) });

    expect(screen.getAllByText(t.values.referenceLoading).length).toBe(goodsReceiptFixtures.length);
    expect(screen.queryByText(t.values.unknown)).not.toBeInTheDocument();
  });
});

describe('GrTable — 고르기', () => {
  it('행 아무 곳이나 누르면 그 전표를 고른다 — 행 이름이 어느 건인지 밝힌다', async () => {
    const { onToggleSelect, user } = renderTable();

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('GR-2026-900001') }));

    expect(onToggleSelect).toHaveBeenCalledWith(9001);
  });

  it('고른 행은 강조되고 이름이 해제로 바뀐다', () => {
    renderTable({ selectedReceiptId: 9001 });

    expect(
      screen.getByRole('button', { name: t.actions.deselectRow('GR-2026-900001') }),
    ).toHaveAttribute('aria-current', 'true');
  });
});

describe('GrTable — 빈 상태와 실패', () => {
  it('결과가 없으면 표의 빈 상태가 맡는다', () => {
    renderTable({ rows: [] });

    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText(t.empty.noResultTitle)).toBeInTheDocument();
  });

  it('쪽 밖이면 첫 쪽으로 가는 길을 낸다', async () => {
    const { onFirstPage, user } = renderTable({ rows: [], isBeyondLast: true });

    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
    expect(screen.getByText(t.empty.beyondLastTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));

    expect(onFirstPage).toHaveBeenCalledTimes(1);
  });

  it('불러오는 중에는 골격을 낸다', () => {
    renderTable({ isLoading: true });

    expect(screen.getByRole('status', { name: t.loading.goodsReceipts })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('참조 실패에는 사유와 다시 시도를 함께 낸다', async () => {
    const { onRetryReferences, user } = renderTable({
      warehouseLookup: warehouseSource({ isError: true }),
    });

    expect(screen.getByText(t.reasons.referencesFailed)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetryReferences).toHaveBeenCalledTimes(1);
  });

  it('참조가 정상이면 실패 안내가 없다', () => {
    renderTable();

    expect(screen.queryByText(t.reasons.referencesFailed)).not.toBeInTheDocument();
  });
});

describe('GrTable — 표 구조', () => {
  it('머리글 한 줄과 행 세 줄을 그린다', () => {
    renderTable();

    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(
      goodsReceiptFixtures.length + 1,
    );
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

  it('전송 중에는 「첫 쪽으로」도 잠긴다', () => {
    renderTable({ rows: [], isBeyondLast: true, isLocked: true });

    expect(screen.getByRole('button', { name: t.actions.goFirstPage })).toBeDisabled();
  });
});
