import type { MaterialStock } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { Workbook } from 'exceljs';

import { newWorkbook } from '../../patterns/xlsx-cell';
import { formatTransactionAt } from './as-of';
import { materialStockState } from './material-stock';

const t = messages.stockStatus;
const tm = t.material;

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

interface ExportColumn {
  header: string;
  width: number;
  value: (row: MaterialStock) => string | number | null;
}

const exportColumns = (hasFinishedItem: boolean): ExportColumn[] => [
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
): Workbook => {
  const columns = exportColumns(hasFinishedItem);
  const sheet = workbook.addWorksheet(tm.exportSheet, { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.addRow(columns.map((column) => column.header));
  sheet.getRow(1).font = { bold: true };
  for (const row of rows) sheet.addRow(columns.map((column) => column.value(row)));
  columns.forEach((column, index) => {
    sheet.getColumn(index + 1).width = column.width;
  });
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return workbook;
};

export const downloadMaterialStocks = async (
  rows: readonly MaterialStock[],
  hasFinishedItem: boolean,
  today: Date,
): Promise<void> => {
  const pad = (value: number): string => String(value).padStart(2, '0');
  const stamp = `${String(today.getFullYear())}${pad(today.getMonth() + 1)}${pad(today.getDate())}`;
  const workbook = fillMaterialStockExport(await newWorkbook(), rows, hasFinishedItem);
  const blob = new Blob([await workbook.xlsx.writeBuffer()], { type: XLSX_TYPE });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = tm.exportFileName(stamp);
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};
