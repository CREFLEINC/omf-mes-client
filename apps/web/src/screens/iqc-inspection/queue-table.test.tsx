import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';
import { queueItems } from './fixtures';
import { QueueTable } from './queue-table';
import type { ItemNameLookup, NameLookup } from './reference-lookup';
import { toInspectionQueueRow } from './types';

const t = messages.iqcInspection.queue;
const rows = queueItems.map(toInspectionQueueRow);

const LOT_IDS = [
  ...new Set(rows.map((row) => row.lotId).filter((lotId): lotId is number => lotId !== null)),
];

const LOT_LABELS = new Map<number, string>(
  LOT_IDS.map((lotId, index) => [lotId, `SAMPLE-LOT|${'ABCDEFGH'[index] ?? 'Z'}|CCC`]),
);

const LOT_NO = (lotId: number) => LOT_LABELS.get(lotId) ?? 'SAMPLE-LOT|Z|CCC';

const ITEM_NAME = '합성 품목 가';
const ITEM_CODE = 'SAMPLE-ITEM-AA';

const itemNames: ItemNameLookup = {
  labelOf: () => `${ITEM_CODE} · ${ITEM_NAME}`,
  partsOf: () => ({ code: ITEM_CODE, name: ITEM_NAME }),
};

const lotNumbers: NameLookup = {
  labelOf: (id) => (id === null || id === undefined ? '—' : LOT_NO(id)),
};

const suppliers: NameLookup = {
  labelOf: (id) => (id === null || id === undefined ? '—' : '(주)합성공급'),
};

const renderTable = (overrides: Partial<Parameters<typeof QueueTable>[0]> = {}) => {
  const onSelect = vi.fn();

  renderWithProviders(
    <QueueTable
      rows={rows}
      itemNames={itemNames}
      lotNumbers={lotNumbers}
      suppliers={suppliers}
      selectedId={null}
      onSelect={onSelect}
      empty={<p>{t.empty}</p>}
      {...overrides}
    />,
  );

  return onSelect;
};

const openButton = (inspectionRequestNo: string) =>
  screen.getByRole('button', {
    name: t.openRow(`${ITEM_NAME} ${ITEM_CODE}`, inspectionRequestNo),
  });

describe('QueueTable', () => {
  it('품목 칸을 누르면 그 의뢰를 고른다 — 첫 칸이 곧 「이 줄을 연다」다', async () => {
    const onSelect = renderTable();

    await userEvent.click(openButton('IR-2026-0002'));

    expect(onSelect).toHaveBeenCalledWith(1002);
  });

  it('줄의 다른 칸을 눌러도 그 의뢰를 고른다', async () => {
    const onSelect = renderTable();
    const row = openButton('IR-2026-0002').closest('tr') as HTMLElement;

    await userEvent.click(within(row).getAllByRole('cell')[1] as HTMLElement);

    expect(onSelect).toHaveBeenCalledWith(1002);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});
