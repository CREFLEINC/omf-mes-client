import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  describeDisposalSelection,
  toDisposalLineRows,
  type DisposalLineRow,
} from './disposal-selection';
import {
  balancesOfLot,
  itemFixtures,
  locationFixtures,
  lotFixtures,
  receiptLineFixtures,
  uomFixtures,
} from './fixtures';
import { GrLineTable, type GrLineTableProps } from './gr-line-table';
import { EMPTY_LINE_DRAFT, setDraftQty, type LineDraft } from './line-draft';
import type {
  ItemNameLookup,
  LotReferenceSource,
  ReferenceSource,
  ReferenceState,
} from './lookups';
import type { BalanceSource, LotBalance } from './on-hand';
import { toBalanceView } from './types';

vi.mock('../../patterns/item-text');

const t = messages.disposalIssue;

const LINE_A = 9401;
const LINE_B = 9402;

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
  entries: lotFixtures.map((lot) => ({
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

const balanceSource = (overrides: Partial<LotBalance> = {}): BalanceSource => {
  const items: LotBalance[] = [
    {
      lotId: 9601,
      entries: balancesOfLot(9601).map(toBalanceView),
      isLoading: false,
      isError: false,
      truncated: false,
      ...overrides,
    },
    {
      lotId: 9602,
      entries: balancesOfLot(9602).map(toBalanceView),
      isLoading: false,
      isError: false,
      truncated: false,
      ...overrides,
    },
    {
      lotId: 9603,
      entries: balancesOfLot(9603).map(toBalanceView),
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

describe('GrLineTable — 이름과 값', () => {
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
});

describe('GrLineTable — 폐기 수량 칸', () => {
  it('친 글자를 그대로 보이고 바뀌면 알린다', async () => {
    const draft = setDraftQty(EMPTY_LINE_DRAFT, LINE_A, '0.');
    const { props, user } = renderTable({ rows: rowsFrom(draft) });
    const input = screen.getByRole('textbox', { name: t.lineTable.disposalQtyLabel(1) });

    expect(input).toHaveValue('0.');

    await user.type(input, '5');
    expect(props.onChangeQty).toHaveBeenCalledWith(LINE_A, '0.5');
  });
});

describe('GrLineTable — 빈 상태와 복구', () => {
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
});
