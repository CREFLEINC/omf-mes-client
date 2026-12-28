export const isWarehouseChoice = (
  warehouse: { value: string; isActive: boolean },
  selected: string,
): boolean => warehouse.isActive || warehouse.value === selected;
