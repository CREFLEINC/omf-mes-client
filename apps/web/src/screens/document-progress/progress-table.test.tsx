import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { declaredColWidth } from '../../test/col-width';
import { documentProgress, documentProgressFixtures } from './fixtures';
import {
  buildProgressColumns,
  ProgressTable,
  readEmptyReason,
  type ProgressTableProps,
} from './progress-table';

vi.mock('../../patterns/item-text');

const t = messages.documentProgress;

const baseProps = (overrides: Partial<ProgressTableProps> = {}): ProgressTableProps => ({
  rows: documentProgressFixtures,
  isLoading: false,
  isTypeListPending: false,
  hasDocumentType: true,
  isBeyondLast: false,
  onFirstPage: vi.fn(),
  selectedDocumentId: null,
  isLocked: false,
  onSelect: vi.fn(),
  statusName: (code) => code,
  subTypeName: (code) => code,
  ...overrides,
});

const renderTable = (overrides: Partial<ProgressTableProps> = {}) => {
  const props = baseProps(overrides);
  const result = render(<ProgressTable {...props} />);

  return { ...props, ...result, user: userEvent.setup() };
};

const SUB_TYPE_CELL = 4;
const PLANNED_QTY_CELL = 6;
const PROCESSED_QTY_CELL = 7;
const REMAINING_QTY_CELL = 8;
const SUCCESSOR_COUNT_CELL = 9;

const rowOf = (documentNo: string): HTMLElement =>
  screen
    .getByRole('button', { name: t.actions.selectRow(documentNo) })
    .closest('tr') as HTMLElement;

const cellTextsOf = (documentNo: string): string[] =>
  [...rowOf(documentNo).querySelectorAll('td')].map((cell) => cell.textContent ?? '');

describe('buildProgressColumns — 열 구성과 폭 예산', () => {
  const columns = buildProgressColumns({
    statusName: (code) => code,
    subTypeName: (code) => code,
  });

  it('열한 열이고 문서번호 · 유형 · 선택 열이 없다', () => {
    expect(columns.map((column) => column.key)).toEqual([
      'documentDate',
      'itemCode',
      'itemName',
      'itemSpec',
      'documentSubTypeCode',
      'statusCode',
      'plannedQty',
      'processedQty',
      'remainingQty',
      'successorCount',
      'cancelAvailability',
    ]);
    expect(columns.map((column) => column.key)).not.toContain('documentTypeCode');
  });

  it('후속 건수와 취소 가능이 열로 있다', () => {
    const keys = columns.map((column) => column.key);

    expect(keys).toContain('successorCount');
    expect(keys).toContain('cancelAvailability');
  });

  it('품목코드 열만 남는 폭을 받는다', () => {
    expect(
      columns.filter((column) => column.width === undefined).map((column) => column.key),
    ).toEqual(['itemCode']);
  });

  it('선언한 폭이 렌더 산출물의 열 폭과 같다', () => {
    const { container } = render(<ProgressTable {...baseProps()} />);
    const rendered = [...container.querySelectorAll('col')].map((col) =>
      declaredColWidth(col.style.width),
    );
    const declared = columns.map((column) => column.width ?? '');

    expect(rendered).toEqual(declared);
  });

  it('수량과 후속 건수는 우측 정렬이다', () => {
    const aligned = columns.filter((column) => column.align === 'end').map((column) => column.key);

    expect(aligned).toEqual(['plannedQty', 'processedQty', 'remainingQty', 'successorCount']);
  });
});

describe('ProgressTable — 행 그리기', () => {
  it('응답의 값을 그대로 낸다', () => {
    renderTable({ rows: [documentProgress()] });

    const row = rowOf('SYN-GR-2026-0001');

    expect(within(row).getByText('2026-08-06')).toBeInTheDocument();
    expect(within(row).getByText('SYN_SUB_A')).toBeInTheDocument();
    expect(within(row).getByText('SYN_STATUS_A')).toBeInTheDocument();
  });

  it('후속 건수를 응답 값 그대로 낸다', () => {
    renderTable({
      rows: [
        documentProgress({ successorCount: 0 }),
        documentProgress({
          documentId: 9002,
          documentNo: 'SYN-GR-2026-0002',
          successorCount: 2,
        }),
      ],
    });

    expect(cellTextsOf('SYN-GR-2026-0001')[SUCCESSOR_COUNT_CELL]).toBe('0');
    expect(cellTextsOf('SYN-GR-2026-0002')[SUCCESSOR_COUNT_CELL]).toBe('2');
  });

  it('수량 셋을 각각 낸다', () => {
    renderTable({
      rows: [documentProgress({ plannedQty: 1200, processedQty: 800, remainingQty: 400 })],
    });

    const cells = cellTextsOf('SYN-GR-2026-0001');

    expect(cells[PLANNED_QTY_CELL]).toBe('1200');
    expect(cells[PROCESSED_QTY_CELL]).toBe('800');
    expect(cells[REMAINING_QTY_CELL]).toBe('400');
  });

  it('세부구분이 없으면 값 없음 표식을 낸다', () => {
    renderTable({ rows: [documentProgress({ documentSubTypeCode: null })] });

    expect(cellTextsOf('SYN-GR-2026-0001')[SUB_TYPE_CELL]).toBe(t.values.empty);
  });
});

describe('ProgressTable — 품목코드 열', () => {
  const ITEM_CELL = 1;

  it('품목이 하나면 품목코드만 낸다', () => {
    renderTable({ rows: [documentProgress({ itemCode: 'SYN-ITEM-001', itemCount: 1 })] });

    expect(cellTextsOf('SYN-GR-2026-0001')[ITEM_CELL]).toBe('SYN-ITEM-001');
  });

  it('품목이 여럿이면 「외 n」 을 붙인다', () => {
    renderTable({ rows: [documentProgress({ itemCode: 'SYN-ITEM-001', itemCount: 3 })] });

    expect(cellTextsOf('SYN-GR-2026-0001')[ITEM_CELL]).toBe(t.items.more('SYN-ITEM-001', 2));
  });

  it('품목 줄이 없으면 값 없음 표식을 낸다', () => {
    renderTable({ rows: [documentProgress({ itemCode: null, itemCount: 0 })] });

    expect(cellTextsOf('SYN-GR-2026-0001')[ITEM_CELL]).toBe(t.values.empty);
  });
});

describe('ProgressTable — 취소 가능 열', () => {
  const CANCEL_CELL = 10;

  it('취소할 수 있으면 Y 다', () => {
    renderTable({ rows: [documentProgress({ cancellable: true })] });

    expect(cellTextsOf('SYN-GR-2026-0001')[CANCEL_CELL]).toBe('Y');
  });

  it('막혔으면 사유 코드와 상관없이 N 이고 사유 문면은 내지 않는다', () => {
    renderTable({
      rows: [
        documentProgress({ cancellable: false, cancelBlockedReasonCode: 'SUCCESSOR_EXISTS' }),
        documentProgress({
          documentId: 9002,
          documentNo: 'SYN-GR-2026-0002',
          cancellable: false,
          cancelBlockedReasonCode: 'SYN_UNKNOWN_BLOCK_REASON',
        }),
        documentProgress({
          documentId: 9003,
          documentNo: 'SYN-GR-2026-0003',
          cancellable: false,
          cancelBlockedReasonCode: null,
        }),
      ],
    });

    expect(cellTextsOf('SYN-GR-2026-0001')[CANCEL_CELL]).toBe('N');
    expect(cellTextsOf('SYN-GR-2026-0002')[CANCEL_CELL]).toBe('N');
    expect(cellTextsOf('SYN-GR-2026-0003')[CANCEL_CELL]).toBe('N');
    expect(screen.queryByText(t.blockReasons.SUCCESSOR_EXISTS)).not.toBeInTheDocument();
    expect(screen.queryByText('SYN_UNKNOWN_BLOCK_REASON')).not.toBeInTheDocument();
  });
});

describe('ProgressTable — 줄 고르기', () => {
  it('일자 칸이 문서번호가 담긴 고르기 단추다', () => {
    renderTable({ rows: [documentProgress()] });

    expect(
      screen.getByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0001') }),
    ).toHaveTextContent('2026-08-06');
    expect(
      screen.queryByRole('columnheader', { name: t.table.documentNo }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /9001/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: '선택' })).not.toBeInTheDocument();
  });

  it('누르면 그 문서의 번호를 화면에 넘긴다', async () => {
    const { onSelect, user } = renderTable({
      rows: [
        documentProgress(),
        documentProgress({ documentId: 9002, documentNo: 'SYN-GR-2026-0002' }),
      ],
    });

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0002') }));

    expect(onSelect).toHaveBeenCalledWith(9002);
  });

  it('줄의 다른 칸을 눌러도 고른다', async () => {
    const { onSelect, user } = renderTable({
      rows: [documentProgress({ documentId: 9002, documentNo: 'SYN-GR-2026-0002' })],
    });

    await user.click(within(rowOf('SYN-GR-2026-0002')).getByText('SYN_STATUS_A'));

    expect(onSelect).toHaveBeenCalledWith(9002);
  });

  it('고른 줄만 현재 줄로 표시된다', () => {
    renderTable({
      rows: [
        documentProgress(),
        documentProgress({ documentId: 9002, documentNo: 'SYN-GR-2026-0002' }),
      ],
      selectedDocumentId: 9002,
    });

    expect(
      screen.getByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0002') }),
    ).toHaveAttribute('aria-current', 'true');
    expect(
      screen.getByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0001') }),
    ).not.toHaveAttribute('aria-current');
  });

  it('나가는 중에는 눌러도 고르지 않는다', async () => {
    const { onSelect, user } = renderTable({ isLocked: true });

    await user.click(screen.getByRole('button', { name: t.actions.selectRow('SYN-GR-2026-0002') }));

    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe('readEmptyReason — 빈 표의 사유', () => {
  it('값 목록이 오지 않은 것을 가장 먼저 판정한다', () => {
    expect(
      readEmptyReason({ isTypeListPending: true, hasDocumentType: false, isBeyondLast: true }),
    ).toBe('typesPending');
  });

  it('유형을 고르지 않았으면 그 사실을 낸다', () => {
    expect(
      readEmptyReason({ isTypeListPending: false, hasDocumentType: false, isBeyondLast: false }),
    ).toBe('noDocumentType');
  });

  it('쪽 밖과 결과 없음을 가른다', () => {
    expect(
      readEmptyReason({ isTypeListPending: false, hasDocumentType: true, isBeyondLast: true }),
    ).toBe('beyondLast');
    expect(
      readEmptyReason({ isTypeListPending: false, hasDocumentType: true, isBeyondLast: false }),
    ).toBe('noResult');
  });
});

describe('ProgressTable — 빈 상태와 로딩', () => {
  it('불러오는 동안 표 대신 뼈대를 낸다', () => {
    renderTable({ isLoading: true });

    expect(screen.getByRole('status', { name: t.loading.list })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('값 목록이 오지 않았으면 준비 중 안내를 낸다', () => {
    renderTable({ rows: [], isTypeListPending: true, hasDocumentType: false });

    expect(screen.getByText(t.empty.typesPendingTitle)).toBeInTheDocument();
    expect(screen.queryByText(t.empty.noResultTitle)).not.toBeInTheDocument();
  });

  it('유형을 고르기 전에는 고르라고 안내한다', () => {
    renderTable({ rows: [], hasDocumentType: false });

    expect(screen.getByText(t.empty.noDocumentTypeTitle)).toBeInTheDocument();
  });

  it('0건이면 빈 상태 문구를 내고 자료 행이 없다', () => {
    renderTable({ rows: [] });

    expect(screen.getByText(t.empty.noResultTitle)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /SYN-GR-2026-/u })).not.toBeInTheDocument();
  });

  it('쪽 밖이면 첫 쪽으로 갈 수단을 함께 낸다', async () => {
    const { onFirstPage, user } = renderTable({ rows: [], isBeyondLast: true });

    expect(screen.getByText(t.empty.beyondLastTitle)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: t.actions.goFirstPage }));
    expect(onFirstPage).toHaveBeenCalledTimes(1);
  });
});

describe('ProgressTable — 행 식별자', () => {
  it('앞 줄이 사라져도 뒤 줄의 노드가 그대로 남는다', () => {
    const first = documentProgress({ documentId: 9001, documentNo: 'SYN-GR-2026-0001' });
    const second = documentProgress({ documentId: 9002, documentNo: 'SYN-GR-2026-0002' });

    const { rerender } = render(<ProgressTable {...baseProps({ rows: [first, second] })} />);

    const before = rowOf('SYN-GR-2026-0002');

    rerender(<ProgressTable {...baseProps({ rows: [second] })} />);

    expect(rowOf('SYN-GR-2026-0002')).toBe(before);
  });

  it('내부 번호와 문서번호가 같아도 유형이 다르면 다른 행으로 본다', () => {
    const shared = { documentId: 9001, documentNo: 'SYN-DOC-2026-0001' };
    const typeA = documentProgress({
      ...shared,
      documentTypeCode: 'GOODS_RECEIPT',
      statusCode: 'SYN_STATUS_A',
    });
    const typeB = documentProgress({
      ...shared,
      documentTypeCode: 'GOODS_ISSUE',
      statusCode: 'SYN_STATUS_B',
    });

    const { rerender } = render(<ProgressTable {...baseProps({ rows: [typeA] })} />);

    const before = screen.getByRole('row', { name: /SYN_STATUS_A/ });

    rerender(<ProgressTable {...baseProps({ rows: [typeB] })} />);

    expect(screen.getByRole('row', { name: /SYN_STATUS_B/ })).not.toBe(before);
  });
});
