import { messages } from '@omf-mes/i18n';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { transactionLineFixtures } from './fixtures';
import type { ReferenceSource } from './lookups';
import { TransactionLineTable, type TransactionLineTableProps } from './transaction-line-table';

vi.mock('../../patterns/item-text');

const t = messages.stockStatus;

const source = (values: [number, string][], overrides: Partial<ReferenceSource> = {}) =>
  ({
    entries: values.map(([id, label]) => ({ value: String(id), label, isActive: true })),
    isError: false,
    isLoading: false,
    ...overrides,
  }) satisfies ReferenceSource;

const ITEMS = source([[9301, 'SAMPLE-ITEM-01 · 합성 품목 가']]);
const LOTS = source([[9401, 'SAMPLE-LOT-0001']]);
const WAREHOUSES = source([
  [9101, 'SAMPLE-WH-01 · 합성 자재창고 가'],
  [9102, 'SAMPLE-WH-02 · 합성 자재창고 나'],
]);
const LOCATIONS = source([[9201, 'SAMPLE-LOC-01 · 합성 위치 가']]);
const UOMS = source([[9501, 'SAMPLE-EA']]);

const LOOKUPS = {
  itemLookup: ITEMS,
  itemNames: new Map<number, ReferenceSource>(),
  lotLookup: LOTS,
  warehouseLookup: WAREHOUSES,
  locationLookup: LOCATIONS,
  uomLookup: UOMS,
};

const SCOPE_WAREHOUSE_ID = 9101;

const renderTable = (overrides: Partial<TransactionLineTableProps> = {}) => {
  const onRetryReferences = vi.fn<() => void>();

  render(
    <TransactionLineTable
      lines={transactionLineFixtures().lines}
      scopeWarehouseId={SCOPE_WAREHOUSE_ID}
      onRetryReferences={onRetryReferences}
      {...LOOKUPS}
      {...overrides}
    />,
  );

  return { onRetryReferences, user: userEvent.setup() };
};

const table = (): HTMLElement => screen.getByRole('table');

describe('TransactionLineTable — 값 표기', () => {
  it('내부 번호를 화면에 내지 않는다', () => {
    renderTable();

    const body = table().textContent ?? '';

    for (const id of ['9301', '9401', '9101', '9201', '9501', '9951']) {
      expect(body).not.toContain(id);
    }
  });
});

describe('TransactionLineTable — 빈 상태와 참조 실패', () => {
  it('이름을 못 불러오면 안내와 다시 시도를 낸다', async () => {
    const { onRetryReferences, user } = renderTable({
      locationLookup: source([], { isError: true }),
    });

    expect(screen.getByText(t.history.lines.referencesFailed)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    expect(onRetryReferences).toHaveBeenCalledTimes(1);
  });
});
