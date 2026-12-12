import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { goodsIssueFixtures, INTERNAL_IDS, warehouseFixtures } from './fixtures';
import { buildGiColumns, GiTable, HISTORY_TABLE_MIN_WIDTH_PX, type GiTableProps } from './gi-table';
import type { ReferenceSource } from './lookups';

const t = messages.disposalIssue;

const WAREHOUSE_LABEL = 'SAMPLE-WH-01 · 합성 폐기창고 가';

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

describe('buildGiColumns — 열 폭 예산', () => {
  const columns = buildGiColumns({ warehouseLookup: warehouseSource() });

  it('흡수 열이 정확히 하나다', () => {
    expect(columns.filter((column) => column.width === undefined)).toHaveLength(1);
  });

  it('지정 폭 합과 흡수 예산이 표 하한 안에 든다', () => {
    const fixed = columns.reduce(
      (sum, column) => sum + Number.parseInt(column.width ?? '0px', 10),
      0,
    );

    expect(fixed).toBe(592);
    expect(HISTORY_TABLE_MIN_WIDTH_PX - fixed).toBe(336);
    expect(HISTORY_TABLE_MIN_WIDTH_PX - fixed).toBeGreaterThanOrEqual(200);
  });

  it('열이 다섯이다 — 선택 열 없이 행을 눌러 고른다', () => {
    expect(columns.map((column) => column.key)).toEqual([
      'goodsIssueNo',
      'warehouse',
      'reasonCode',
      'issuedAt',
      'statusCode',
    ]);
  });
});

describe('GiTable — 행 표기', () => {
  it('출고번호와 일시를 읽을 수 있게 낸다', () => {
    renderTable();

    expect(screen.getByText('GI-2026-950001')).toBeInTheDocument();
    expect(screen.getByText('2026-08-08 12:20')).toBeInTheDocument();
    expect(screen.getByText('2026-08-09 08:05')).toBeInTheDocument();
  });

  it('창고를 이름으로 풀고 번호를 내지 않는다', () => {
    const { container } = renderTable();

    expect(screen.getAllByText(WAREHOUSE_LABEL).length).toBeGreaterThan(0);

    for (const id of INTERNAL_IDS) {
      expect(container.textContent ?? '').not.toContain(id);
    }
  });

  it('목록에 없는 창고는 알 수 없음으로 낸다', () => {
    renderTable();

    expect(screen.getByText(t.values.unknown)).toBeInTheDocument();
  });

  it('참조가 아직 오지 않았으면 그 사실을 낸다', () => {
    renderTable({ warehouseLookup: warehouseSource({ entries: [], isLoading: true }) });

    expect(screen.getAllByText(t.values.referenceLoading).length).toBe(goodsIssueFixtures.length);
    expect(screen.queryByText(t.values.unknown)).not.toBeInTheDocument();
  });

  it('참조 실패는 사유와 복구 경로를 함께 낸다', async () => {
    const { onRetryReferences, user } = renderTable({
      warehouseLookup: warehouseSource({ entries: [], isError: true }),
    });

    expect(screen.getAllByText(t.values.referenceFailed).length).toBe(goodsIssueFixtures.length);

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetryReferences).toHaveBeenCalledTimes(1);
  });

  it('상태 코드가 행마다 그려진다', () => {
    renderTable();

    const rowOf = (goodsIssueNo: string): HTMLElement => {
      const row = screen.getByText(goodsIssueNo).closest('tr');

      if (row === null) throw new Error('행을 찾지 못했다');

      return row;
    };

    expect(within(rowOf('GI-2026-950001')).getByText('SAMPLE_GI_STATUS_A')).toBeInTheDocument();
    expect(within(rowOf('GI-2026-950002')).getByText('SAMPLE_GI_STATUS_B')).toBeInTheDocument();
  });

  it('사유 코드가 없으면 그 사실을 적는다', () => {
    renderTable();

    expect(screen.getByText('SAMPLE_GI_REASON_A')).toBeInTheDocument();
    expect(screen.getByText(t.values.noReasonCode)).toBeInTheDocument();
  });
});

describe('GiTable — 미상신 표식', () => {
  const rowOf = (goodsIssueNo: string): HTMLElement => {
    const cell = screen.getByText(goodsIssueNo);
    const row = cell.closest('tr');

    if (row === null) throw new Error('행을 찾지 못했다');

    return row;
  };

  it('상신되지 않은 전표에만 표식이 붙는다', () => {
    renderTable();

    expect(within(rowOf('GI-2026-950002')).getByText(t.values.notSubmitted)).toBeInTheDocument();
    expect(
      within(rowOf('GI-2026-950001')).queryByText(t.values.notSubmitted),
    ).not.toBeInTheDocument();
  });

  it('표식이 미상신 건수만큼만 뜬다', () => {
    renderTable();

    expect(screen.getAllByText(t.values.notSubmitted)).toHaveLength(1);
  });

  it('표식이 글자다', () => {
    renderTable();

    expect(screen.getByText(t.values.notSubmitted).textContent).toBe('미요청');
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

  it('고른 행은 강조되고 이름이 해제로 바뀐다', () => {
    renderTable({ selectedIssueId: 9501 });

    expect(
      screen.getByRole('button', { name: t.actions.deselectIssueRow('GI-2026-950001') }),
    ).toHaveAttribute('aria-current', 'true');
    expect(
      screen.getByRole('button', { name: t.actions.selectIssueRow('GI-2026-950002') }),
    ).toBeInTheDocument();
  });

  it('행 이름에 내부 번호가 없다', () => {
    renderTable();

    for (const row of [...screen.getAllByRole('row'), ...screen.getAllByRole('button')]) {
      for (const id of INTERNAL_IDS) {
        expect(row.getAttribute('aria-label') ?? '').not.toContain(id);
      }
    }
  });
});

describe('GiTable — 빈 상태와 불러오는 중', () => {
  it('결과가 없으면 표의 빈 자리가 그 사실을 맡는다', () => {
    renderTable({ rows: [] });

    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText(t.empty.historyNoResultTitle)).toBeInTheDocument();
  });

  it('쪽 밖은 다른 안내와 첫 쪽 경로를 낸다', async () => {
    const { onFirstPage, user } = renderTable({ rows: [], isBeyondLast: true });

    expect(screen.getByText(t.empty.historyBeyondLastTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.historyNoResultTitle)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));

    expect(onFirstPage).toHaveBeenCalledTimes(1);
  });

  it('대상 목록의 빈 상태 문구와 다르다', () => {
    expect(t.empty.historyNoResultTitle).not.toBe(t.empty.noResultTitle);
    expect(t.empty.historyNoSelectionTitle).not.toBe(t.empty.noSelectionTitle);
  });

  it('불러오는 중에는 뼈대가 서고 표가 없다', () => {
    renderTable({ isLoading: true });

    expect(screen.getByRole('status', { name: t.loading.goodsIssues })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
