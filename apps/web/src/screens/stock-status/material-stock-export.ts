import type { MaterialStock } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { Workbook } from 'exceljs';

import { newWorkbook } from '../../patterns/xlsx-cell';
import { formatTransactionAt } from './as-of';
import { afterRequestQty, materialStockState } from './material-stock';
import { dateStamp, fillExportSheet, saveWorkbook, type ExportColumn } from './xlsx-download';

const t = messages.stockStatus;
const tm = t.material;

const exportColumns = (hasFinishedItem: boolean): ExportColumn<MaterialStock>[] => [
  { header: t.table.itemCode, width: 18, value: (row) => row.itemCode },
  { header: t.table.itemName, width: 36, value: (row) => row.itemName },
  { header: messages.common.itemSpec, width: 22, value: (row) => row.itemSpec },
  { header: t.table.uom, width: 8, value: (row) => row.uomCode },
  ...(hasFinishedItem
    ? [
        {
          header: tm.table.unitRequiredQty,
          width: 12,
          value: (row: MaterialStock) => row.unitRequiredQty,
        },
        { header: tm.table.requiredQty, width: 12, value: (row: MaterialStock) => row.requiredQty },
      ]
    : []),
  { header: t.table.onHandQty, width: 12, value: (row) => row.onHandQty },
  { header: t.table.availableQty, width: 12, value: (row) => row.availableQty },
  {
    header: tm.table.unpickedRequestQty,
    width: 12,
    value: (row) => row.unpickedRequestQty ?? null,
  },
  { header: tm.table.afterRequestQty, width: 14, value: (row) => afterRequestQty(row) },
  ...(hasFinishedItem
    ? [
        {
          header: tm.figures.regrind,
          width: 12,
          value: (row: MaterialStock) => row.regrindQty,
        },
        { header: tm.table.shortageQty, width: 12, value: (row: MaterialStock) => row.shortageQty },
      ]
    : []),
  { header: t.table.inTransitQty, width: 12, value: (row) => row.inTransitQty },
  { header: tm.table.openPurchaseQty, width: 12, value: (row) => row.openPurchaseQty },
  ...(hasFinishedItem
    ? [
        {
          header: tm.table.producibleQty,
          width: 12,
          value: (row: MaterialStock) => row.producibleQty,
        },
      ]
    : []),
  {
    header: tm.table.status,
    width: 12,
    value: (row) => tm.status[materialStockState(row, hasFinishedItem)],
  },
  {
    header: t.table.lastTransactionAt,
    width: 18,
    value: (row) => formatTransactionAt(row.lastTransactionAt),
  },
];

export const fillMaterialStockExport = (
  workbook: Workbook,
  rows: readonly MaterialStock[],
  hasFinishedItem: boolean,
): Workbook => fillExportSheet(workbook, tm.exportSheet, exportColumns(hasFinishedItem), rows);

export const downloadMaterialStocks = async (
  rows: readonly MaterialStock[],
  hasFinishedItem: boolean,
  today: Date,
): Promise<void> => {
  await saveWorkbook(
    fillMaterialStockExport(await newWorkbook(), rows, hasFinishedItem),
    tm.exportFileName(dateStamp(today)),
  );
};
