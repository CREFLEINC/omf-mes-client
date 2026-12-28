import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  balanceFixtures,
  goodsReceiptLineFixtures,
  itemFixtures,
  locationFixtures,
  lotFixtures,
  uomFixtures,
} from './fixtures';
import { GrLineTable, type GrLineTableProps } from './gr-line-table';
import { EMPTY_LINE_DRAFT, type LineDraft } from './line-draft';
import type {
  ItemNameLookup,
  LotReferenceSource,
  ReferenceSource,
  ReferenceState,
} from './lookups';
import type { BalanceSource, LotBalance } from './on-hand';
import { describeReturnSelection, toReturnLineRows, type ReturnLineRow } from './return-selection';
import { toBalanceView } from './types';

vi.mock('../../patterns/item-text');

const t = messages.supplierReturn;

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

const balanceSource = (overrides: Partial<LotBalance> = {}): BalanceSource => {
  const items: LotBalance[] = [
    {
      lotId: 9601,
      entries: balanceFixtures.filter((row) => row.lotId === 9601).map(toBalanceView),
      isLoading: false,
      isError: false,
      truncated: false,
      ...overrides,
    },
    {
      lotId: 9603,
      entries: balanceFixtures.filter((row) => row.lotId === 9603).map(toBalanceView),
      isLoading: false,
      isError: false,
      truncated: false,
      ...overrides,
    },
    {
      lotId: 9602,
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
    hasPendingError: false,
    isLocked: false,
    selection: describeReturnSelection(rows),
    onToggleSelect: vi.fn(),
    onChangeQty: vi.fn(),
    onRetryReferences: vi.fn(),
    onRetryBalances: vi.fn(),
    onRetryPending: vi.fn(),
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

describe('GrLineTable — 줄 선택', () => {
  it('누르면 그 줄의 번호로 알린다', async () => {
    const { onToggleSelect, user } = renderTable();

    await user.click(selectBox(1));

    expect(onToggleSelect).toHaveBeenCalledExactlyOnceWith(9401);
  });
});

describe('GrLineTable — 반품 수량 입력', () => {
  it('치면 그 줄의 번호와 친 글자를 알린다', async () => {
    const { onChangeQty, user } = renderTable();

    await user.type(qtyBox(1), '7');

    expect(onChangeQty).toHaveBeenCalledExactlyOnceWith(9401, '7');
  });
});

describe('GrLineTable — 보유 수량', () => {
  it('잔액 조회가 실패하면 사유와 복구 경로를 낸다', async () => {
    const { onRetryBalances, user } = renderTable({ hasBalanceError: true });

    expect(screen.getByText(t.reasons.balancesFailed)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetryBalances).toHaveBeenCalledTimes(1);
  });
});

describe('GrLineTable — 빈 상태와 실패', () => {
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
});
