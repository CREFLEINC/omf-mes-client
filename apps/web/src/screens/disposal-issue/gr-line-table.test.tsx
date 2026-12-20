import { messages } from '@omf-mes/i18n';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  describeDisposalSelection,
  toDisposalLineRows,
  type DisposalLineRow,
} from './disposal-selection';
import {
  balanceResponseFixturesByItem,
  INTERNAL_IDS,
  itemFixtures,
  locationFixtures,
  lotFixturesByItem,
  receiptLineFixtures,
  uomFixtures,
} from './fixtures';
import {
  buildGrLineColumns,
  GrLineTable,
  LINE_TABLE_MIN_WIDTH_PX,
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
import { toBalanceView, type ReceiptLineView } from './types';

vi.mock('../../patterns/item-text');

const t = messages.disposalIssue;

const LINE_A = 9401;
const LINE_B = 9402;
const LINE_C = 9403;

const ITEM_CODE = 'SAMPLE-ITEM-01';
const ITEM_NAME = '합성 자재 가';
const UOM_LABEL = 'SAMPLE-UOM-EA';
const LOCATION_LABEL = 'SAMPLE-LOC-01 · 합성 적치 가';

const source = (
  entries: ReferenceSource['entries'],
  overrides: Partial<ReferenceSource> = {},
): ReferenceSource => ({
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
  entries: Object.values(lotFixturesByItem)
    .flat()
    .map((lot) => ({
      value: String(lot.lotId),
      label: lot.lotNo,
      isActive: true,
      held: lot.held ?? false,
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
      entries: (balanceResponseFixturesByItem[9301] ?? []).map(toBalanceView),
      isLoading: false,
      isError: false,
      truncated: false,
      ...overrides,
    },
    {
      itemId: 9302,
      entries: (balanceResponseFixturesByItem[9302] ?? []).map(toBalanceView),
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
): DisposalLineRow[] => toDisposalLineRows(receiptLineFixtures, draft, balances);

const columnInput = () => ({
  itemNames: itemNames(),
  uomLookup: uomSource(),
  lotLookup: lotSource(),
  locationLookup: locationSource(),
  reasonIdPrefix: 'reason',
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
    selection: describeDisposalSelection(rows),
    onToggleSelect: vi.fn(),
    onChangeQty: vi.fn(),
    onRetryReferences: vi.fn(),
    onRetryBalances: vi.fn(),
    ...overrides,
  };
};

const renderTable = (overrides: Partial<GrLineTableProps> = {}) => {
  const props = baseProps(overrides);
  const { rerender } = render(<GrLineTable {...props} />);

  return { props, rerender, user: userEvent.setup() };
};

const qtyBox = (ordinal: number): HTMLElement =>
  screen.getByRole('textbox', { name: t.lineTable.disposalQtyLabel(ordinal) });

const selectBox = (ordinal: number): HTMLElement =>
  screen.getByRole('checkbox', { name: t.lineTable.selectLabel(ordinal) });

describe('buildGrLineColumns — 열 폭', () => {
  const columns = buildGrLineColumns(columnInput());

  it('열이 아홉이다(품목명 · 규격이 품목코드 뒤, 수량 세 열은 그다음)', () => {
    expect(columns.map((column) => column.key)).toEqual([
      'select',
      'item',
      'itemName',
      'itemSpec',
      'receiptQty',
      'onHandQty',
      'disposalQty',
      'lot',
      'location',
    ]);
  });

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
});

describe('GrLineTable — 이름과 값', () => {
  it('품목·LOT·보유 수량 열이 있다', () => {
    renderTable();

    for (const header of [t.lineTable.itemCode, t.lineTable.lot, t.lineTable.onHandQty]) {
      expect(screen.getByRole('columnheader', { name: header })).toBeInTheDocument();
    }
  });

  it('참조 넷을 이름으로 푼다', () => {
    renderTable();

    expect(screen.getAllByText(ITEM_CODE).length).toBeGreaterThan(0);
    expect(screen.queryByText(ITEM_NAME)).not.toBeInTheDocument();
    expect(screen.getByText('SAMPLE-LOT-0001')).toBeInTheDocument();
    expect(screen.getAllByText(LOCATION_LABEL).length).toBeGreaterThan(0);
    expect(screen.getByText(t.lineTable.receiptQtyPair(100, UOM_LABEL))).toBeInTheDocument();
  });

  it.each([
    ['미도착', { kind: 'loading' } as ReferenceState, t.values.referenceLoading],
    ['실패', { kind: 'failed' } as ReferenceState, t.values.referenceFailed],
    ['그 품목이 없음', { kind: 'unknown' } as ReferenceState, t.values.unknown],
  ])('품목 이름의 %s 갈래를 그 문구로 낸다', (_name, state, message) => {
    renderTable({ itemNames: itemNamesIn(state) });

    expect(screen.getAllByText(message).length).toBeGreaterThan(0);
    expect(screen.queryByText(ITEM_CODE)).not.toBeInTheDocument();
  });

  it('정상 갈래는 이름을 낸다', () => {
    renderTable();

    expect(screen.getAllByText(ITEM_CODE).length).toBeGreaterThan(0);
    for (const message of [t.values.referenceLoading, t.values.referenceFailed]) {
      expect(screen.queryByText(message)).not.toBeInTheDocument();
    }
  });

  it.each([
    ['정상', {}],
    ['이름 실패', { itemNames: itemNamesIn({ kind: 'failed' }) }],
    ['LOT 실패', { lotLookup: lotSource({ entries: [], isError: true }) }],
  ])('%s 갈래에도 내부 번호를 내지 않는다', (_name, overrides) => {
    renderTable(overrides);

    const table = screen.getByRole('table');

    expect(within(table).getAllByRole('row').length).toBe(receiptLineFixtures.length + 1);

    for (const id of INTERNAL_IDS) {
      expect(table.textContent ?? '').not.toContain(id);
    }
  });

  it('보류인 LOT에만 표식이 붙고 그 줄도 고를 수 있다', async () => {
    const { props } = renderTable();

    expect(screen.getAllByText(t.values.lotHeld)).toHaveLength(1);
    expect(screen.getByText(t.notes.lotHold)).toBeInTheDocument();

    const heldCheckbox = screen.getByRole('checkbox', { name: t.lineTable.selectLabel(2) });

    expect(heldCheckbox).toBeEnabled();

    const user = userEvent.setup();

    await user.click(heldCheckbox);
    expect(props.onToggleSelect).toHaveBeenCalledWith(LINE_B);
  });

  it('보류가 없으면 안내가 서지 않는다', () => {
    renderTable({ lotLookup: lotSource({ entries: [] }) });

    expect(screen.queryByText(t.notes.lotHold)).not.toBeInTheDocument();
  });
});

describe('GrLineTable — 폐기 수량 칸', () => {
  it('빈 칸으로 시작한다', () => {
    renderTable();

    for (const ordinal of [1, 2, 3]) {
      expect(
        screen.getByRole('textbox', { name: t.lineTable.disposalQtyLabel(ordinal) }),
      ).toHaveValue('');
    }
  });

  it('친 글자를 그대로 보이고 바뀌면 알린다', async () => {
    const draft = setDraftQty(EMPTY_LINE_DRAFT, LINE_A, '0.');
    const { props, user } = renderTable({ rows: rowsFrom(draft) });
    const input = screen.getByRole('textbox', { name: t.lineTable.disposalQtyLabel(1) });

    expect(input).toHaveValue('0.');

    await user.type(input, '5');
    expect(props.onChangeQty).toHaveBeenCalledWith(LINE_A, '0.5');
  });

  it.each([
    ['0', t.errors.qtyNotPositive],
    ['-1', t.errors.qtyNotPositive],
    ['Infinity', t.errors.qtyNotNumber],
    ['가나다', t.errors.qtyNotNumber],
    ['81', t.errors.qtyOverOnHand(80)],
  ])('폐기 수량 %j에 오류를 낸다', (text, message) => {
    const draft = setDraftQty(toggleLineSelection(EMPTY_LINE_DRAFT, LINE_A), LINE_A, text);

    renderTable({ rows: rowsFrom(draft) });

    expect(screen.getByText(message)).toBeInTheDocument();
  });

  it('상한 정확히는 오류를 내지 않는다', () => {
    const draft = setDraftQty(toggleLineSelection(EMPTY_LINE_DRAFT, LINE_A), LINE_A, '80');

    renderTable({ rows: rowsFrom(draft) });

    expect(screen.queryByText(t.errors.qtyOverOnHand(80))).not.toBeInTheDocument();
  });

  it('고를 수 없는 줄은 두 컨트롤이 한 사유를 가리킨다', () => {
    const broken = [{ ...receiptLineFixtures[0], itemId: 0 }] as typeof receiptLineFixtures;
    const rows = toDisposalLineRows(broken, EMPTY_LINE_DRAFT, balanceSource());

    renderTable({ rows, selection: describeDisposalSelection(rows) });

    const checkbox = screen.getByRole('checkbox', { name: t.lineTable.selectLabel(1) });
    const input = screen.getByRole('textbox', { name: t.lineTable.disposalQtyLabel(1) });

    expect(checkbox).toBeDisabled();
    expect(input).toBeDisabled();
    expect(screen.getByText(t.reasons.lineMissingValues)).toBeInTheDocument();
    expect(checkbox.getAttribute('aria-describedby')).toBe(input.getAttribute('aria-describedby'));
    expect(checkbox.getAttribute('aria-describedby')).not.toBeNull();
  });

  it('잠긴 줄이 둘이면 각 줄의 두 칸이 자기 줄의 사유를 가리킨다', () => {
    const rows = toDisposalLineRows(
      [
        { ...(receiptLineFixtures[0] as ReceiptLineView), goodsReceiptLineId: 9404, lotId: 0 },
        { ...(receiptLineFixtures[0] as ReceiptLineView), goodsReceiptLineId: 9405, receiptQty: 0 },
      ],
      EMPTY_LINE_DRAFT,
      balanceSource(),
    );

    renderTable({ rows, selection: describeDisposalSelection(rows) });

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

  it('앞 줄이 사라져도 치고 있던 칸의 포커스가 남는다', async () => {
    const lines = receiptLineFixtures.slice(0, 2);
    const { rerender, user } = renderTable({
      rows: toDisposalLineRows(lines, EMPTY_LINE_DRAFT, balanceSource()),
    });

    await user.click(qtyBox(2));

    expect(document.activeElement).toBe(qtyBox(2));

    rerender(
      <GrLineTable
        {...baseProps({
          rows: toDisposalLineRows(lines.slice(1), EMPTY_LINE_DRAFT, balanceSource()),
        })}
      />,
    );

    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(document.activeElement).toBe(qtyBox(1));
  });

  it('전체 잠금은 사유를 붙이지 않고 잠근다', () => {
    renderTable({ isLocked: true });

    const checkbox = screen.getByRole('checkbox', { name: t.lineTable.selectLabel(1) });

    expect(checkbox).toBeDisabled();
    expect(checkbox.getAttribute('aria-describedby')).toBeNull();
  });
});

describe('GrLineTable — 보유 수량과 요약', () => {
  it('보유 수량을 내고 가용 수량을 내지 않는다', () => {
    renderTable();

    expect(screen.getByText(t.lineTable.onHandQtyPair(80, UOM_LABEL))).toBeInTheDocument();
    expect(screen.queryByText(t.lineTable.onHandQtyPair(40, UOM_LABEL))).not.toBeInTheDocument();
  });

  it('보유가 0인 줄은 0으로 낸다', () => {
    renderTable();

    expect(screen.getByText(t.lineTable.onHandQtyPair(0, UOM_LABEL))).toBeInTheDocument();
  });

  it('확인하지 못한 줄에는 그 표식과 「막지 않는다」 안내가 함께 선다', () => {
    const rows = rowsFrom(EMPTY_LINE_DRAFT, {
      items: [
        { itemId: 9301, entries: [], isLoading: false, isError: true, truncated: false },
        { itemId: 9302, entries: [], isLoading: false, isError: false, truncated: false },
      ],
      isError: true,
      truncated: false,
    });

    renderTable({ rows, selection: describeDisposalSelection(rows), hasBalanceError: true });

    expect(screen.getAllByText(t.values.onHandUnknown).length).toBeGreaterThan(0);
    expect(screen.getByText(t.reasons.onHandUnknownNote)).toBeInTheDocument();
    expect(screen.getByText(t.reasons.balancesFailed)).toBeInTheDocument();
  });

  it.each([
    ['그 LOT을 못 찾음', { entries: [] }],
    ['목록이 잘림', { truncated: true }],
  ])('%s 갈래도 「확인하지 못함」으로 내고 막지 않는다', (_name, overrides) => {
    const rows = rowsFrom(
      setDraftQty(toggleLineSelection(EMPTY_LINE_DRAFT, LINE_A), LINE_A, '99999'),
      balanceSource(overrides),
    );

    renderTable({ rows, selection: describeDisposalSelection(rows) });

    expect(screen.getAllByText(t.values.onHandUnknown).length).toBeGreaterThan(0);
    expect(screen.getByText(t.reasons.onHandUnknownNote)).toBeInTheDocument();
    expect(screen.queryByText(t.reasons.selectQtyInvalid)).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: t.lineTable.disposalQtyLabel(1) })).toBeEnabled();
  });

  it('전부 확인됐으면 그 안내가 서지 않는다', () => {
    renderTable();

    expect(screen.queryByText(t.reasons.onHandUnknownNote)).not.toBeInTheDocument();
  });

  it('아무것도 고르지 않으면 요약도 사유도 내지 않는다', () => {
    renderTable();

    expect(screen.queryByText(t.selection.none)).not.toBeInTheDocument();
    expect(screen.queryByText(t.reasons.selectNone)).not.toBeInTheDocument();
  });

  it('고른 줄 수와 합계를 낸다', () => {
    const draft = setDraftQty(toggleLineSelection(EMPTY_LINE_DRAFT, LINE_A), LINE_A, '5');

    renderTable({ rows: rowsFrom(draft), selection: describeDisposalSelection(rowsFrom(draft)) });

    expect(screen.getByText(t.selection.summary(1, 5, UOM_LABEL))).toBeInTheDocument();
  });

  it('단위가 섞이면 합계를 내지 않는다', () => {
    let draft = setDraftQty(toggleLineSelection(EMPTY_LINE_DRAFT, LINE_A), LINE_A, '5');

    draft = setDraftQty(toggleLineSelection(draft, LINE_C), LINE_C, '2');

    const rows = rowsFrom(draft);

    renderTable({ rows, selection: describeDisposalSelection(rows) });

    expect(screen.getByText(t.selection.summaryMixedUom(2))).toBeInTheDocument();
    expect(screen.queryByText(t.selection.summary(2, 7, UOM_LABEL))).not.toBeInTheDocument();
  });
});

describe('GrLineTable — 빈 상태와 복구', () => {
  it('라인이 0건이면 표의 빈 상태가 맡는다', () => {
    const rows = toDisposalLineRows([], EMPTY_LINE_DRAFT, balanceSource());

    renderTable({ rows, selection: describeDisposalSelection(rows) });

    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText(t.empty.noLinesTitle)).toBeInTheDocument();
  });

  it('잔액 실패와 이름 실패가 각자의 복구 경로를 갖는다', async () => {
    const { props, user } = renderTable({
      hasBalanceError: true,
      itemNames: itemNamesIn({ kind: 'failed' }),
    });

    expect(screen.getByText(t.reasons.balancesFailed)).toBeInTheDocument();
    expect(screen.getByText(t.reasons.lineReferencesFailed)).toBeInTheDocument();

    const [retryBalances, retryReferences] = screen.getAllByRole('button', {
      name: messages.common.retry,
    });

    await user.click(retryBalances as HTMLElement);
    expect(props.onRetryBalances).toHaveBeenCalledTimes(1);

    await user.click(retryReferences as HTMLElement);
    expect(props.onRetryReferences).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['품목', { itemNames: itemNamesIn({ kind: 'failed' }) }],
    ['단위', { uomLookup: uomSource({ entries: [], isError: true }) }],
    ['자재 LOT', { lotLookup: lotSource({ entries: [], isError: true }) }],
    ['위치', { locationLookup: locationSource({ entries: [], isError: true }) }],
  ])('%s만 실패해도 안내와 복구 경로가 함께 선다', async (_name, overrides) => {
    const { props, user } = renderTable(overrides);

    expect(screen.getByText(t.reasons.lineReferencesFailed)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(props.onRetryReferences).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['단위', { uomLookup: uomSource({ truncated: true }) }],
    ['자재 LOT', { lotLookup: lotSource({ truncated: true }) }],
    ['위치', { locationLookup: locationSource({ truncated: true }) }],
  ])('%s만 잘려도 그 사실을 밝힌다', (_name, overrides) => {
    renderTable(overrides);

    expect(screen.getByText(t.reasons.lineReferencesTruncated)).toBeInTheDocument();
  });

  it('잘림은 사실만 밝히고 복구 버튼을 붙이지 않는다', () => {
    renderTable({
      hasBalanceTruncated: true,
      uomLookup: uomSource({ truncated: true }),
    });

    expect(screen.getByText(t.reasons.balancesTruncated)).toBeInTheDocument();
    expect(screen.getByText(t.reasons.lineReferencesTruncated)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: messages.common.retry })).not.toBeInTheDocument();
  });
});
