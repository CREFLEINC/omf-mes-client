const ITEM_TYPES_BY_WAREHOUSE_TYPE: Record<string, readonly string[] | null> = {
  MATERIAL: ['RAW_MATERIAL', 'SUBSIDIARY_MATERIAL'],
  PRODUCT: ['FINISHED', 'SEMI_FINISHED', 'MERCHANDISE'],
  GENERAL: [],
  SPARE_PART: null,
};

export const itemTypesForWarehouse = (
  warehouseTypeCode: string | undefined,
): readonly string[] | null => {
  if (warehouseTypeCode === undefined) return [];
  const scope = ITEM_TYPES_BY_WAREHOUSE_TYPE[warehouseTypeCode];
  return scope === undefined ? [] : scope;
};
