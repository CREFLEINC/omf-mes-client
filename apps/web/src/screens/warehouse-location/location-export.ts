import { messages } from '@omf-mes/i18n';
import type { Workbook } from 'exceljs';

import { locationShownName } from '../../patterns/location-tree';
import { levelNameOf } from '../../patterns/location-tree-cell';
import { newWorkbook } from '../../patterns/xlsx-cell';
import { buildLeafLocationRows } from './leaf-rows';
import type { Location, Warehouse } from './types';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export const LOCATION_EXPORT_FIELDS = [
  'warehouseCode',
  'warehouseName',
  'locationCode',
  'aliasName',
  'parentPath',
  'locationLevel',
  'isActive',
] as const;

export type LocationExportField = (typeof LOCATION_EXPORT_FIELDS)[number];
export type LocationExportRow = Record<LocationExportField, string>;

const WIDTHS: Record<LocationExportField, number> = {
  warehouseCode: 12,
  warehouseName: 20,
  locationCode: 26,
  aliasName: 20,
  parentPath: 28,
  locationLevel: 8,
  isActive: 10,
};

export const buildLocationExportRows = (
  warehouse: Pick<Warehouse, 'warehouseCode' | 'warehouseName'>,
  items: readonly Location[],
  parentPathOf: (location: Location) => string,
): LocationExportRow[] =>
  buildLeafLocationRows(items).map(({ location }) => ({
    warehouseCode: warehouse.warehouseCode,
    warehouseName: warehouse.warehouseName,
    locationCode: location.locationCode,
    aliasName: locationShownName(location),
    parentPath: parentPathOf(location),
    locationLevel: levelNameOf(location) ?? '',
    isActive: location.isActive ? messages.common.usage.active : messages.common.usage.inactive,
  }));

export const fillLocationExport = (
  workbook: Workbook,
  rows: readonly LocationExportRow[],
): Workbook => {
  const t = messages.warehouseLocation.excel;
  const sheet = workbook.addWorksheet(t.sheet, { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = LOCATION_EXPORT_FIELDS.map((field) => ({
    header: t.headers[field],
    key: field,
    width: WIDTHS[field],
    style: { numFmt: '@' },
  }));
  sheet.getRow(1).font = { bold: true };
  sheet.addRows(rows.map((row) => ({ ...row })));
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheet.columnCount } };
  return workbook;
};

export const locationExportFileName = (warehouseCode: string, today: Date): string => {
  const pad = (value: number): string => String(value).padStart(2, '0');
  const stamp = `${String(today.getFullYear())}${pad(today.getMonth() + 1)}${pad(today.getDate())}`;
  return messages.warehouseLocation.excel.fileName(warehouseCode, stamp);
};

export const downloadLocationExport = async (
  warehouseCode: string,
  rows: readonly LocationExportRow[],
): Promise<void> => {
  const workbook = fillLocationExport(await newWorkbook(), rows);
  const blob = new Blob([await workbook.xlsx.writeBuffer()], { type: XLSX_TYPE });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = locationExportFileName(warehouseCode, new Date());
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};
