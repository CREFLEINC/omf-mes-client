import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  goodsIssueLineFixtures,
  itemFixtures,
  locationFixtures,
  lotFixturesByItem,
  uomFixtures,
} from './fixtures';
import { IssueLineTable, type IssueLineTableProps } from './issue-line-table';
import type { ItemNameLookup, LotReferenceSource, ReferenceSource } from './lookups';

vi.mock('../../patterns/item-text');

const t = messages.disposalIssue;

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

const uomSource = (overrides: Partial<ReferenceSource> = {}): ReferenceSource =>
  source(
    uomFixtures.map((uom) => ({
      value: String(uom.uomId),
      label: `${uom.uomCode} · ${uom.uomName}`,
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
      held: lot.lotId === 9603,
    })),
  isError: false,
  isLoading: false,
  truncated: false,
  ...overrides,
});

const baseProps = (overrides: Partial<IssueLineTableProps> = {}): IssueLineTableProps => ({
  rows: goodsIssueLineFixtures,
  itemNames: itemNames(),
  uomLookup: uomSource(),
  lotLookup: lotSource(),
  locationLookup: locationSource(),
  hasReferenceError: false,
  onRetryReferences: vi.fn(),
  ...overrides,
});

const renderTable = (overrides: Partial<IssueLineTableProps> = {}) => {
  const props = baseProps(overrides);
  const result = render(<IssueLineTable {...props} />);

  return { ...props, ...result, user: userEvent.setup() };
};

describe('IssueLineTable — 행 표기', () => {
  it('참조 실패는 사유와 복구 경로를 함께 낸다', async () => {
    const { onRetryReferences, user } = renderTable({ hasReferenceError: true });

    expect(screen.getByText(t.reasons.lineReferencesFailed)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetryReferences).toHaveBeenCalledTimes(1);
  });
});
