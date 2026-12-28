import type { DocumentProgressLine } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { Workbook } from 'exceljs';

import { locationOptionLabel } from '../../patterns/location-label';
import { localName } from '../../patterns/master-name';
import { warehouseLocalName } from '../../patterns/warehouse-name';
import type { ExportColumn } from '../stock-status/xlsx-download';
import type { CodeNameOf } from './queries';

const t = messages.documentProgress;

const SHIPMENT = 'SHIPMENT';

export type LineDocumentType = 'GOODS_RECEIPT' | 'GOODS_ISSUE';

export interface LineExportNames {
  statusName: CodeNameOf;
  subTypeName: CodeNameOf;
}

const warehouseText = (warehouse: { code: string; name: string }): string =>
  `${warehouse.code} ${warehouseLocalName(warehouse.name)}`;

const productionLineText = ({ productionLines }: DocumentProgressLine): string | null => {
  const [first, ...rest] = productionLines;
  if (first === undefined) return null;

  const name = localName(first.lineName, first.nameVi);

  return rest.length === 0 ? name : t.excel.more(name, rest.length);
};

const isShipment = (line: DocumentProgressLine): boolean => line.documentSubTypeCode === SHIPMENT;

export const lineExportColumns = (
  documentType: LineDocumentType,
  lines: readonly DocumentProgressLine[],
  { statusName, subTypeName }: LineExportNames,
): ExportColumn<DocumentProgressLine>[] => {
  const h = t.excel.headers;
  const isReceipt = documentType === 'GOODS_RECEIPT';
  const parties: ExportColumn<DocumentProgressLine>[] = isReceipt
    ? [{ header: h.supplier, width: 22, value: (line) => line.supplier?.name ?? null }]
    : [
        ...(lines.some((line) => !isShipment(line))
          ? [{ header: h.productionLine, width: 20, value: productionLineText }]
          : []),
        ...(lines.some(isShipment)
          ? [
              {
                header: h.customer,
                width: 22,
                value: (line: DocumentProgressLine) => line.customer?.name ?? null,
              },
            ]
          : []),
        ...(lines.some((line) => !isShipment(line))
          ? [
              {
                header: h.toWarehouse,
                width: 24,
                value: (line: DocumentProgressLine) =>
                  line.toWarehouse === null ? null : warehouseText(line.toWarehouse),
              },
            ]
          : []),
      ];

  return [
    { header: t.table.documentDate, width: 12, value: (line) => line.documentDate },
    { header: t.table.documentNo, width: 18, value: (line) => line.documentNo },
    { header: t.table.itemCode, width: 18, value: (line) => line.itemCode },
    { header: t.items.itemName, width: 28, value: (line) => line.itemName },
    { header: h.itemSpec, width: 22, value: (line) => line.spec },
    { header: t.table.processedQty, width: 12, value: (line) => line.processedQty },
    { header: t.items.unit, width: 8, value: (line) => line.unitCode },
    { header: t.table.status, width: 11, value: (line) => statusName(line.statusCode) },
    ...parties,
    { header: h.lotNo, width: 38, value: (line) => line.lotNo },
    {
      header: h.location,
      width: 22,
      value: ({ location }) =>
        locationOptionLabel({
          locationCode: location.code,
          locationName: location.name,
          aliasName: location.alias,
        }),
    },
    {
      header: t.table.subType,
      width: 14,
      value: (line) => subTypeName(line.documentSubTypeCode),
    },
    { header: t.table.plannedQty, width: 12, value: (line) => line.plannedQty },
    {
      header: isReceipt ? h.receiptWarehouse : h.fromWarehouse,
      width: 24,
      value: (line) => warehouseText(line.warehouse),
    },
  ];
};

export const fillLineExport = (
  workbook: Workbook,
  documentType: LineDocumentType,
  lines: readonly DocumentProgressLine[],
  names: LineExportNames,
): Workbook => {
  const columns = lineExportColumns(documentType, lines, names);
  const sheet = workbook.addWorksheet(t.excel.sheet[documentType], {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }],
    pageSetup: {
      orientation: 'landscape',
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  sheet.columns = columns.map(({ width }) => ({ width }));
  sheet.addRow(columns.map(({ header }) => header)).eachCell((cell) => {
    cell.font = { bold: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EDF3' } };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FF9AA5B1' } } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  for (const line of lines) {
    sheet.addRow(columns.map(({ value }) => value(line))).eachCell((cell) => {
      if (typeof cell.value !== 'number') return;
      cell.numFmt = Number.isInteger(cell.value) ? '#,##0' : '#,##0.######';
      cell.alignment = { horizontal: 'right' };
    });
  }
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };

  return workbook;
};

export const lineExportFileName = (
  documentType: LineDocumentType,
  warehouseCode: string,
  period: { from?: string; to?: string },
  today: string,
): string => {
  const range =
    period.from === undefined && period.to === undefined
      ? today
      : `${period.from ?? ''}_${period.to ?? today}`;

  return `${t.excel.fileName[documentType]}_${warehouseCode}_${range}.xlsx`.replace(/_{2,}/g, '_');
};
