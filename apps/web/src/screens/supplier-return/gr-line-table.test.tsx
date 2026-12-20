import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  balanceFixtures,
  goodsReceiptLine,
  goodsReceiptLineFixtures,
  INTERNAL_IDS,
  itemFixtures,
  locationFixtures,
  lotFixtures,
  ON_HAND_9601,
  uomFixtures,
} from './fixtures';
import {
  buildGrLineColumns,
  LINE_TABLE_MIN_WIDTH_PX,
  GrLineTable,
  type GrLineTableProps,
} from './gr-line-table';
import { EMPTY_LINE_DRAFT, setDraftQty, toggleLineSelection, type LineDraft } from './line-draft';
import type {
  ItemNameLookup,
  LotReferenceSource,
  ReferenceSource,
  ReferenceState,
} from './lookups';
import type { BalanceSource, ItemBalance } from './on-hand';
import { describeReturnSelection, toReturnLineRows, type ReturnLineRow } from './return-selection';
import { toBalanceView } from './types';

vi.mock('../../patterns/item-text');

const t = messages.supplierReturn;

const ITEM_CODE = 'SAMPLE-ITEM-01';
const ITEM_NAME = '합성 품목 가';
const UOM_LABEL = 'SAMPLE-EA';
const LOCATION_LABEL = 'SAMPLE-LOC-A1 · 합성 열 가1';

const source = (entries: ReferenceSource['entries'], overrides: Partial<ReferenceSource> = {}) => ({
  entries,
  isError: false,
  isLoading: false,
  truncated: false,
  ...overrides,
});

const itemNames = (overrides: Partial<ItemNameLookup> = {}): ItemNameLookup => ({
  of: (itemId) => {
    const item = itemFixtures.find((each) => each.itemId === itemId);

    return item === undefined
      ? { kind: 'unknown' }
      : { kind: 'named', label: `${item.itemCode} · ${item.itemName}` };
  },
  isError: false,
  refetch: () => undefined,
  ...overrides,
});

const itemNamesIn = (state: ReferenceState): ItemNameLookup =>
  itemNames({ of: () => state, isError: state.kind === 'failed' });

const uomSource = (overrides: Partial<ReferenceSource> = {}): ReferenceSource =>
  source(
    uomFixtures.map((uom) => ({
      value: String(uom.uomId),
      label: uom.uomCode,
      isActive: uom.isActive,
    })),
    overrides,
  );

const locationSource = (overrides: Partial<ReferenceSource> = {}): ReferenceSource =>
  source(
    locationFixtures.map((location) => ({
      value: String(location.locationId),
      label: `${location.locationCode} · ${location.locationName}`,
      isActive: location.isActive,
    })),
    overrides,
  );

const lotSource = (overrides: Partial<LotReferenceSource> = {}): LotReferenceSource => ({
  entries: lotFixtures.map((lot) => ({
    value: String(lot.lotId),
    label: lot.lotNo,
    isActive: true,
    held: lot.held,
  })),
  isError: false,
  isLoading: false,
  truncated: false,
  ...overrides,
});

const balanceSource = (overrides: Partial<ItemBalance> = {}): BalanceSource => {
  const items: ItemBalance[] = [
    {
      itemId: 9301,
      entries: balanceFixtures.filter((row) => row.itemId === 9301).map(toBalanceView),
      isLoading: false,
      isError: false,
      truncated: false,
      ...overrides,
    },
    {
      itemId: 9302,
      entries: [],
      isLoading: false,
      isError: false,
      truncated: false,
    },
  ];

  return {
    items,
    isError: items.some((item) => item.isError),
    truncated: items.some((item) => item.truncated),
  };
};

const rowsFrom = (
  draft: LineDraft = EMPTY_LINE_DRAFT,
  balances = balanceSource(),
): ReturnLineRow[] => toReturnLineRows(goodsReceiptLineFixtures, draft, balances);

const columnInput = () => ({
  itemNames: itemNames(),
  uomLookup: uomSource(),
  lotLookup: lotSource(),
  locationLookup: locationSource(),
  reasonIdPrefix: 'test-reason',
  isLocked: false,
  onToggleSelect: vi.fn(),
  onChangeQty: vi.fn(),
});

const baseProps = (overrides: Partial<GrLineTableProps> = {}): GrLineTableProps => {
  const rows = overrides.rows ?? rowsFrom();

  return {
    rows,
    itemNames: itemNames(),
    uomLookup: uomSource(),
    lotLookup: lotSource(),
    locationLookup: locationSource(),
    hasBalanceError: false,
    hasBalanceTruncated: false,
    isLocked: false,
    selection: describeReturnSelection(rows),
    onToggleSelect: vi.fn(),
    onChangeQty: vi.fn(),
    onRetryReferences: vi.fn(),
    onRetryBalances: vi.fn(),
    ...overrides,
  };
};

const renderTable = (overrides: Partial<GrLineTableProps> = {}) => {
  const props = baseProps(overrides);
  const result = render(<GrLineTable {...props} />);

  return { ...props, ...result, user: userEvent.setup() };
};

const selectBox = (ordinal: number): HTMLElement =>
  screen.getByRole('checkbox', { name: t.lineTable.selectLabel(ordinal) });

const qtyBox = (ordinal: number): HTMLElement =>
  screen.getByRole('textbox', { name: t.lineTable.returnQtyLabel(ordinal) });

describe('buildGrLineColumns — 열 폭 예산', () => {
  const columns = buildGrLineColumns(columnInput());

  it('흡수 열이 정확히 하나다', () => {
    expect(columns.filter((column) => column.width === undefined)).toHaveLength(1);
  });

  it('지정 폭 합과 흡수 예산이 표 하한 안에 든다', () => {
    const fixed = columns.reduce(
      (sum, column) => sum + Number.parseInt(column.width ?? '0px', 10),
      0,
    );

    expect(fixed).toBe(1032);
    expect(LINE_TABLE_MIN_WIDTH_PX - fixed).toBe(256);
  });

  it('열이 아홉이고 차례가 정해져 있다', () => {
    expect(columns.map((column) => column.key)).toEqual([
      'select',
      'item',
      'itemName',
      'itemSpec',
      'receiptQty',
      'onHandQty',
      'returnQty',
      'lot',
      'location',
    ]);
  });

  it('줄번호 열이 없다', () => {
    expect(columns.map((column) => column.key)).not.toContain('lineNo');
  });
});

describe('GrLineTable — 참조 표기', () => {
  it('품목·LOT·위치를 이름으로 풀고 수량에 단위를 붙인다', () => {
    renderTable();

    expect(screen.getAllByText(ITEM_CODE).length).toBe(2);
    expect(screen.queryByText(ITEM_NAME)).not.toBeInTheDocument();
    expect(screen.getByText('LOT-2026-900010')).toBeInTheDocument();
    expect(screen.getByText(LOCATION_LABEL)).toBeInTheDocument();
    expect(screen.getByText(t.lineTable.receiptQtyPair(100, UOM_LABEL))).toBeInTheDocument();
  });

  it('수량이 소수여도 0이어도 그대로 낸다', () => {
    renderTable();

    expect(screen.getByText(t.lineTable.receiptQtyPair(12.5, UOM_LABEL))).toBeInTheDocument();

    const row = screen.getAllByRole('row')[3];

    if (row === undefined) throw new Error('9403의 줄이 없다');

    expect(within(row).getAllByRole('cell')[4]?.textContent).toBe(
      t.lineTable.receiptQtyPair(0, t.values.unknown),
    );
  });

  it('라인 표에 내부 번호가 없다', () => {
    const { container } = renderTable();

    expect(screen.getAllByText(ITEM_CODE).length).toBeGreaterThan(0);

    for (const id of INTERNAL_IDS) {
      expect(container.textContent ?? '').not.toContain(id);
    }
  });

  it('접근 이름과 id 속성에도 내부 번호가 없다', () => {
    const { container } = renderTable();

    for (const element of container.querySelectorAll('[aria-label], [id], [aria-describedby]')) {
      const attributes = [
        element.getAttribute('aria-label') ?? '',
        element.getAttribute('id') ?? '',
        element.getAttribute('aria-describedby') ?? '',
      ].join(' ');

      for (const id of INTERNAL_IDS) {
        expect(attributes).not.toContain(id);
      }
    }
  });

  it('참조가 아직 오지 않은 것과 목록에 없는 것을 가른다', () => {
    renderTable({ itemNames: itemNamesIn({ kind: 'loading' }) });

    expect(screen.getAllByText(t.values.referenceLoading).length).toBe(
      goodsReceiptLineFixtures.length,
    );
  });

  it('목록에 없는 LOT·위치는 알 수 없음으로 낸다', () => {
    renderTable();

    expect(screen.getAllByText(t.values.unknown).length).toBe(2);
  });
});

describe('GrLineTable — LOT 보류 표식', () => {
  it('보류 중인 LOT에 표식이 붙는다', () => {
    renderTable();

    expect(screen.getByText(t.values.lotHeld)).toBeInTheDocument();
  });

  it('표식은 색이 아니라 글자다', () => {
    renderTable();

    expect(screen.getByText(t.values.lotHeld).textContent).toBe(t.values.lotHeld);
  });

  it('보류 중인 LOT의 줄도 고를 수 있다', () => {
    renderTable();

    expect(selectBox(2)).toBeEnabled();
  });

  it('보류가 아닌 LOT에는 표식이 없다', () => {
    renderTable({
      rows: toReturnLineRows([goodsReceiptLine()], EMPTY_LINE_DRAFT, balanceSource()),
    });

    expect(screen.queryByText(t.values.lotHeld)).not.toBeInTheDocument();
  });

  it('보류가 있으면 그 뜻과 여기서 풀 수 없다는 사실을 밝힌다', () => {
    renderTable();

    expect(screen.getByText(t.notes.lotHold)).toBeInTheDocument();
  });

  it('보류를 푸는 버튼이 없다', () => {
    renderTable();

    for (const button of screen.queryAllByRole('button')) {
      expect(button.textContent ?? '').not.toContain('해제');
    }
  });

  it('보류가 없으면 그 안내도 없다', () => {
    renderTable({
      rows: toReturnLineRows([goodsReceiptLine()], EMPTY_LINE_DRAFT, balanceSource()),
    });

    expect(screen.queryByText(t.notes.lotHold)).not.toBeInTheDocument();
  });
});

describe('GrLineTable — 줄 선택', () => {
  it('고를 수 있는 줄의 두 칸은 잠기지 않는다', () => {
    renderTable();

    expect(selectBox(1)).toBeEnabled();
    expect(selectBox(2)).toBeEnabled();
    expect(qtyBox(1)).toBeEnabled();
    expect(qtyBox(2)).toBeEnabled();
  });

  it('누르면 그 줄의 번호로 알린다', async () => {
    const { onToggleSelect, user } = renderTable();

    await user.click(selectBox(1));

    expect(onToggleSelect).toHaveBeenCalledExactlyOnceWith(9401);
  });

  it('골라진 줄의 칸이 켜져 있다', () => {
    renderTable({ rows: rowsFrom(toggleLineSelection(EMPTY_LINE_DRAFT, 9401)) });

    expect(selectBox(1)).toBeChecked();
    expect(selectBox(2)).not.toBeChecked();
  });

  it('고를 수 없는 줄은 사유와 함께 잠긴다', () => {
    renderTable();

    const box = selectBox(3);

    expect(box).toBeDisabled();
    expect(screen.getByText(t.reasons.lineQtyNotPositive)).toBeInTheDocument();

    const describedBy = box.getAttribute('aria-describedby');

    expect(describedBy).not.toBeNull();
    expect(document.getElementById(describedBy ?? '')?.textContent).toBe(
      t.reasons.lineQtyNotPositive,
    );
  });

  it('고를 수 없는 줄은 초안에 있어도 체크되지 않고 요약에도 들지 않는다', () => {
    const draft = setDraftQty(
      toggleLineSelection(toggleLineSelection(EMPTY_LINE_DRAFT, 9401), 9403),
      9401,
      '10',
    );

    renderTable({ rows: rowsFrom(draft) });

    expect(selectBox(3)).not.toBeChecked();
    expect(selectBox(1)).toBeChecked();
    expect(screen.getByText(t.selection.summary(1, 10, UOM_LABEL))).toBeInTheDocument();
  });

  it('고를 수 있는 줄에는 사유가 붙지 않는다', () => {
    renderTable();

    expect(selectBox(1).getAttribute('aria-describedby')).toBeNull();
    expect(screen.queryByText(t.reasons.lineMissingValues)).not.toBeInTheDocument();
  });

  it('잠긴 줄이 둘이면 각 줄의 두 칸이 자기 줄의 사유를 가리킨다', () => {
    const rows = toReturnLineRows(
      [
        goodsReceiptLine({ goodsReceiptLineId: 9404, lotId: 0 }),
        goodsReceiptLine({ goodsReceiptLineId: 9405, receiptQty: 0 }),
      ],
      EMPTY_LINE_DRAFT,
      balanceSource(),
    );

    renderTable({ rows });

    const firstId = selectBox(1).getAttribute('aria-describedby') ?? '';
    const secondId = selectBox(2).getAttribute('aria-describedby') ?? '';

    expect(firstId).not.toBe('');
    expect(firstId).not.toBe(secondId);

    for (const id of [firstId, secondId]) {
      expect([...document.querySelectorAll('[id]')].filter((node) => node.id === id)).toHaveLength(
        1,
      );
    }

    expect(document.getElementById(firstId)?.textContent).toBe(t.reasons.lineMissingValues);
    expect(document.getElementById(secondId)?.textContent).toBe(t.reasons.lineQtyNotPositive);

    expect(qtyBox(1).getAttribute('aria-describedby')).toContain(firstId);
    expect(qtyBox(2).getAttribute('aria-describedby')).toContain(secondId);
  });

  it('값이 빠진 줄은 그 사유로 잠긴다', () => {
    renderTable({
      rows: toReturnLineRows([goodsReceiptLine({ lotId: 0 })], EMPTY_LINE_DRAFT, balanceSource()),
    });

    expect(selectBox(1)).toBeDisabled();
    expect(screen.getByText(t.reasons.lineMissingValues)).toBeInTheDocument();
  });
});

describe('GrLineTable — 반품 수량 입력', () => {
  it('수량 칸이 빈 칸으로 시작한다', () => {
    renderTable();

    expect(qtyBox(1)).toHaveValue('');
    expect(qtyBox(2)).toHaveValue('');
  });

  it('치면 그 줄의 번호와 친 글자를 알린다', async () => {
    const { onChangeQty, user } = renderTable();

    await user.type(qtyBox(1), '7');

    expect(onChangeQty).toHaveBeenCalledExactlyOnceWith(9401, '7');
  });

  it('친 글자를 그대로 보인다', () => {
    renderTable({ rows: rowsFrom(setDraftQty(EMPTY_LINE_DRAFT, 9401, '0.')) });

    expect(qtyBox(1)).toHaveValue('0.');
  });

  it('고를 수 없는 줄의 수량 칸은 사유와 함께 잠긴다', () => {
    renderTable();

    const box = qtyBox(3);

    expect(box).toBeDisabled();

    const describedBy = box.getAttribute('aria-describedby') ?? '';

    expect(
      describedBy
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent)
        .filter((text) => text === t.reasons.lineQtyNotPositive),
    ).toHaveLength(1);
  });

  it('오류를 부품이 다시 판정하지 않고 받은 것을 낸다', () => {
    const [row] = rowsFrom(setDraftQty(EMPTY_LINE_DRAFT, 9401, '50'));

    if (row === undefined) throw new Error('줄이 없다');

    renderTable({ rows: [{ ...row, error: '합성 오류 문구' }] });

    expect(screen.getByText('합성 오류 문구')).toBeInTheDocument();
  });

  it('오류가 없으면 오류 표시가 서지 않는다', () => {
    renderTable({ rows: rowsFrom(setDraftQty(EMPTY_LINE_DRAFT, 9401, '50')) });

    expect(qtyBox(1)).not.toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(t.errors.qtyOverOnHand(ON_HAND_9601))).not.toBeInTheDocument();
  });

  it('상한을 넘긴 줄에 그 사유가 붙는다', () => {
    renderTable({ rows: rowsFrom(setDraftQty(EMPTY_LINE_DRAFT, 9401, '121')) });

    expect(screen.getByText(t.errors.qtyOverOnHand(ON_HAND_9601))).toBeInTheDocument();
    expect(qtyBox(1)).toHaveAttribute('aria-invalid', 'true');
  });

  it('앞 줄이 사라져도 치고 있던 칸의 포커스가 남는다', async () => {
    const lines = goodsReceiptLineFixtures.slice(0, 2);
    const { rerender, user } = renderTable({
      rows: toReturnLineRows(lines, EMPTY_LINE_DRAFT, balanceSource()),
    });

    await user.click(qtyBox(2));

    expect(document.activeElement).toBe(qtyBox(2));

    rerender(
      <GrLineTable
        {...baseProps({
          rows: toReturnLineRows(lines.slice(1), EMPTY_LINE_DRAFT, balanceSource()),
        })}
      />,
    );

    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(document.activeElement).toBe(qtyBox(1));
  });
});

describe('GrLineTable — 보유 수량', () => {
  it('확인한 줄에 수량과 단위를 함께 낸다', () => {
    renderTable();

    expect(
      screen.getAllByText(t.lineTable.onHandQtyPair(ON_HAND_9601, UOM_LABEL)).length,
    ).toBeGreaterThan(0);
  });

  it('그 LOT의 잔액이 없으면 확인하지 못함으로 낸다', () => {
    renderTable();

    expect(screen.getByText(t.values.onHandUnknown)).toBeInTheDocument();
  });

  it('아직 오지 않았으면 불러오는 중으로 낸다', () => {
    renderTable({ rows: rowsFrom(EMPTY_LINE_DRAFT, balanceSource({ isLoading: true })) });

    expect(screen.getAllByText(t.values.onHandLoading).length).toBeGreaterThan(0);
  });

  it('확인하지 못한 줄이 있으면 막지 않는다는 사실을 밝힌다', () => {
    renderTable();

    expect(screen.getByText(t.reasons.onHandUnknownNote)).toBeInTheDocument();
  });

  it('전부 확인했으면 그 안내를 내지 않는다', () => {
    renderTable({ rows: rowsFrom().filter((row) => row.onHand.kind === 'known') });

    expect(screen.queryByText(t.reasons.onHandUnknownNote)).not.toBeInTheDocument();
  });

  it('잔액 조회가 실패하면 사유와 복구 경로를 낸다', async () => {
    const { onRetryBalances, user } = renderTable({ hasBalanceError: true });

    expect(screen.getByText(t.reasons.balancesFailed)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetryBalances).toHaveBeenCalledTimes(1);
  });

  it('잔액 목록이 잘리면 사실만 밝힌다', () => {
    renderTable({ hasBalanceTruncated: true });

    expect(screen.getByText(t.reasons.balancesTruncated)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });

  it('정상이면 잔액 실패·잘림 안내가 없다', () => {
    renderTable();

    expect(screen.queryByText(t.reasons.balancesFailed)).not.toBeInTheDocument();
    expect(screen.queryByText(t.reasons.balancesTruncated)).not.toBeInTheDocument();
  });
});

describe('GrLineTable — 고른 줄 요약', () => {
  it('고른 줄 수와 합계를 낸다', () => {
    const draft = setDraftQty(toggleLineSelection(EMPTY_LINE_DRAFT, 9401), 9401, '10');

    renderTable({ rows: rowsFrom(draft) });

    expect(screen.getByText(t.selection.summary(1, 10, UOM_LABEL))).toBeInTheDocument();
  });

  it('아무 줄도 고르지 않았으면 요약도 사유도 내지 않는다', () => {
    renderTable();

    expect(screen.queryByText(t.selection.none)).not.toBeInTheDocument();
    expect(screen.queryByText(t.reasons.selectNone)).not.toBeInTheDocument();
  });

  it('고른 줄의 수량이 비어도 사유를 표 아래에 내지 않는다', () => {
    renderTable({ rows: rowsFrom(toggleLineSelection(EMPTY_LINE_DRAFT, 9401)) });

    expect(screen.queryByText(t.reasons.selectQtyMissing)).not.toBeInTheDocument();
  });

  it('갖춰지면 사유를 거둔다', () => {
    const draft = setDraftQty(toggleLineSelection(EMPTY_LINE_DRAFT, 9401), 9401, '10');

    renderTable({ rows: rowsFrom(draft) });

    for (const reason of [
      t.reasons.selectNone,
      t.reasons.selectQtyMissing,
      t.reasons.selectQtyInvalid,
    ]) {
      expect(screen.queryByText(reason)).not.toBeInTheDocument();
    }
  });

  it('단위가 섞이면 합계 대신 그 사실을 낸다', () => {
    const lines = [goodsReceiptLine(), goodsReceiptLine({ goodsReceiptLineId: 9402, uomId: 9599 })];
    const draft = setDraftQty(
      setDraftQty(
        toggleLineSelection(toggleLineSelection(EMPTY_LINE_DRAFT, 9401), 9402),
        9401,
        '10',
      ),
      9402,
      '5',
    );

    renderTable({ rows: toReturnLineRows(lines, draft, balanceSource()) });

    expect(screen.getByText(t.selection.summaryMixedUom(2))).toBeInTheDocument();
  });

  it('요약을 부품이 다시 세지 않고 받은 줄에서 낸다', () => {
    const draft = setDraftQty(toggleLineSelection(EMPTY_LINE_DRAFT, 9401), 9401, '10');
    const rows = rowsFrom(draft).map((row) => ({ ...row, isSelected: false }));

    renderTable({ rows });

    expect(screen.queryByText(t.selection.summary(1, 10, UOM_LABEL))).not.toBeInTheDocument();
  });
});

describe('GrLineTable — 빈 상태와 실패', () => {
  it('라인이 없으면 표의 빈 상태가 맡는다', () => {
    renderTable({ rows: [] });

    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText(t.empty.noLinesTitle)).toBeInTheDocument();
  });

  const eachReference: [string, () => Partial<GrLineTableProps>][] = [
    ['품목', () => ({ itemNames: itemNamesIn({ kind: 'failed' }) })],
    ['단위', () => ({ uomLookup: uomSource({ isError: true }) })],
    ['자재 LOT', () => ({ lotLookup: lotSource({ isError: true }) })],
    ['위치', () => ({ locationLookup: locationSource({ isError: true }) })],
  ];

  it.each(eachReference)('%s 참조만 실패해도 사유와 다시 시도를 낸다', async (_name, overrides) => {
    const { onRetryReferences, user } = renderTable(overrides());

    expect(screen.getByText(t.reasons.lineReferencesFailed)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetryReferences).toHaveBeenCalledTimes(1);
  });

  const eachTruncated: [string, () => Partial<GrLineTableProps>][] = [
    ['단위', () => ({ uomLookup: uomSource({ truncated: true }) })],
    ['자재 LOT', () => ({ lotLookup: lotSource({ truncated: true }) })],
    ['위치', () => ({ locationLookup: locationSource({ truncated: true }) })],
  ];

  it.each(eachTruncated)(
    '%s 목록만 잘려도 사실을 밝히고 복구 버튼을 붙이지 않는다',
    (_name, overrides) => {
      renderTable(overrides());

      expect(screen.getByText(t.reasons.lineReferencesTruncated)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
    },
  );

  it('정상이면 실패·잘림 안내가 없다', () => {
    renderTable();

    expect(screen.queryByText(t.reasons.lineReferencesFailed)).not.toBeInTheDocument();
    expect(screen.queryByText(t.reasons.lineReferencesTruncated)).not.toBeInTheDocument();
  });
});

describe('GrLineTable — 이 회차의 경계', () => {
  it('표 안에 버튼이 없다', () => {
    renderTable();

    expect(within(screen.getByRole('table')).queryAllByRole('button')).toHaveLength(0);
  });
});

describe('GrLineTable — 전송 중 잠금', () => {
  it('전송 중에는 선택칸과 수량칸이 모두 잠긴다', () => {
    renderTable({ isLocked: true });

    for (const ordinal of [1, 2, 3]) {
      expect(selectBox(ordinal)).toBeDisabled();
      expect(qtyBox(ordinal)).toBeDisabled();
    }
  });

  it('전송 중이 아니면 고를 수 있는 줄이 열려 있다', () => {
    renderTable();

    expect(selectBox(1)).not.toBeDisabled();
    expect(qtyBox(1)).not.toBeDisabled();
  });

  it('전송 중이어도 고를 수 없는 줄의 사유가 그대로 붙는다', () => {
    renderTable({ isLocked: true });

    expect(selectBox(3)).toHaveAccessibleDescription(t.reasons.lineQtyNotPositive);
  });

  it('요약과 사유가 받은 판정에서 나온다', () => {
    const rows = rowsFrom();

    renderTable({
      rows,
      selection: { ...describeReturnSelection(rows), count: 7, totalQty: 70, totalUomId: 9501 },
    });

    expect(screen.getByText(t.selection.summary(7, 70, UOM_LABEL))).toBeInTheDocument();
  });
});
