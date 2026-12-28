const RECEIPT_WAREHOUSE_CODES: readonly string[] = ['WH20', 'S510'];

export const defaultReceiptWarehouse = <Row>(
  rows: readonly Row[],
  codeOf: (row: Row) => string,
): Row | undefined => rows.find((row) => RECEIPT_WAREHOUSE_CODES.includes(codeOf(row)));

export const goesToInProcessWarehouse = (itemTypeCode: string | undefined): boolean =>
  itemTypeCode === 'SEMI_FINISHED';

export const isInProcessWarehouse = (warehouse: {
  isActive: boolean;
  warehouseTypeCode: string;
}): boolean => warehouse.isActive && warehouse.warehouseTypeCode === 'IN_PROCESS';
