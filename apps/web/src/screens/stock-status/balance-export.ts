import { messages } from '@omf-mes/i18n';
import type { Workbook } from 'exceljs';

import { newWorkbook } from '../../patterns/xlsx-cell';
import { formatTransactionAt } from './as-of';
import { placeLocationLabelOf, warehouseLabelOf } from './balance-table';
import type { StockCodeNames } from './code-names';
import { describeReference, toReference, type ReferenceSource } from './lookups';
import type { BalanceView } from './types';
import type { ViewAxis } from './view-axis';
import { fillExportSheet, type ExportColumn } from './xlsx-download';

const t = messages.stockStatus;

export interface BalanceExportNames {
  uoms: ReferenceSource;
  warehouses: ReferenceSource;
  codeNames: StockCodeNames;
}

const balanceExportColumns = (
  view: ViewAxis,
  { uoms, warehouses, codeNames }: BalanceExportNames,
): ExportColumn<BalanceView>[] => {
  const nameOf = (code: string | null, name: (code: string) => string): string | null =>
    code === null || code === '' ? null : name(code);
  const places: ExportColumn<BalanceView>[] = [
    { header: t.table.warehouse, width: 24, value: (row) => warehouseLabelOf(row, warehouses) },
    { header: t.table.location, width: 28, value: (row) => placeLocationLabelOf(row) },
  ];

  return [
    { header: t.table.itemCode, width: 18, value: (row) => row.itemCode },
    { header: t.table.itemName, width: 36, value: (row) => row.itemName },
    { header: messages.common.itemSpec, width: 22, value: (row) => row.itemSpec ?? null },
    ...(view === 'item'
      ? []
      : [{ header: t.table.lot, width: 38, value: (row: BalanceView) => row.lotNo }, ...places]),
    {
      header: t.table.uom,
      width: 8,
      value: (row) => describeReference(toReference(uoms, row.uomId)),
    },
    { header: t.table.availableQty, width: 12, value: (row) => row.availableQty },
    { header: t.table.onHandQty, width: 12, value: (row) => row.onHandQty },
    {
      header: t.table.reservedAndPicked,
      width: 12,
      value: (row) => row.reservedQty + row.pickedQty,
    },
    { header: t.table.blockedQty, width: 12, value: (row) => row.blockedQty },
    { header: t.table.inTransitQty, width: 12, value: (row) => row.inTransitQty },
    {
      header: t.table.qualityStatus,
      width: 14,
      value: (row) => nameOf(row.qualityStatusCode, codeNames.quality),
    },
    ...(view === 'lot'
      ? [{ header: t.table.inboundLot, width: 22, value: (row: BalanceView) => row.inboundLotNo }]
      : []),
    {
      header: t.table.lastTransactionAt,
      width: 18,
      value: (row) => formatTransactionAt(row.lastTransactionAt),
    },
  ];
};

export const fillBalanceExport = (
  workbook: Workbook,
  rows: readonly BalanceView[],
  view: ViewAxis,
  names: BalanceExportNames,
): Workbook =>
  fillExportSheet(workbook, t.material.exportSheet, balanceExportColumns(view, names), rows);

export const balanceWorkbook = async (
  rows: readonly BalanceView[],
  view: ViewAxis,
  names: BalanceExportNames,
): Promise<Workbook> => fillBalanceExport(await newWorkbook(), rows, view, names);
