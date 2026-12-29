import type { components } from '@omf-mes/api-client';

import type { Item, ItemAttrsFormValues } from './types';

type ItemUpdate = components['schemas']['ItemUpdate'];

export const isMaterialItemType = (itemTypeCode: string): boolean =>
  itemTypeCode === 'RAW_MATERIAL' || itemTypeCode === 'SUBSIDIARY_MATERIAL';

export const isReceivedAsLotItemType = (itemTypeCode: string): boolean =>
  isMaterialItemType(itemTypeCode) || itemTypeCode === 'SEMI_FINISHED';

export const itemToAttrsFormValues = (item: Item): ItemAttrsFormValues => ({
  nameKo: item.nameKo ?? '',
  nameVi: item.nameVi ?? '',
  developmentItem: item.developmentItem ?? false,
  lotControlled: item.lotControlled,
  defaultLotStorageUomId:
    item.defaultLotStorageUomId === null || item.defaultLotStorageUomId === undefined
      ? ''
      : String(item.defaultLotStorageUomId),
  defaultProductionLotSize:
    item.defaultProductionLotSize === null || item.defaultProductionLotSize === undefined
      ? ''
      : String(item.defaultProductionLotSize),
  defaultPackageUomId:
    item.defaultPackageUomId === null || item.defaultPackageUomId === undefined
      ? ''
      : String(item.defaultPackageUomId),
  defaultPackageCount:
    item.defaultPackageCount === null || item.defaultPackageCount === undefined
      ? ''
      : String(item.defaultPackageCount),
  boxNumbered: item.boxNumbered ?? false,
  cartLoadQty:
    item.cartLoadQty === null || item.cartLoadQty === undefined ? '' : String(item.cartLoadQty),
  serialControlTypeCode: item.serialControlTypeCode,
  shelfLifeManaged: item.shelfLifeDays !== null && item.shelfLifeDays !== undefined,
  shelfLifeDays:
    item.shelfLifeDays === null || item.shelfLifeDays === undefined
      ? ''
      : String(item.shelfLifeDays),
  inspectionRequired: item.inspectionRequired,
  fifoPolicyCode: item.fifoPolicyCode,
  negativeStockAllowed: item.negativeStockAllowed,
  storageConditionCode: item.storageConditionCode ?? '',
  openedShelfLifeHours:
    item.openedShelfLifeHours === null || item.openedShelfLifeHours === undefined
      ? ''
      : String(item.openedShelfLifeHours),
});

export const toItemUpdate = (values: ItemAttrsFormValues, source: Item): ItemUpdate => {
  const nameKo = values.nameKo.trim();
  const nameVi = values.nameVi.trim();
  const defaultLotStorageUomId = values.defaultLotStorageUomId.trim();
  const defaultProductionLotSize = values.defaultProductionLotSize.trim();
  const defaultPackageUomId = values.defaultPackageUomId.trim();
  const defaultPackageCount = values.defaultPackageCount.trim();
  const cartLoadQty = values.cartLoadQty.trim();
  const storageConditionCode = values.storageConditionCode.trim();
  const openedShelfLifeHours = values.openedShelfLifeHours.trim();

  return {
    nameKo: nameKo === '' ? null : nameKo,
    nameVi: nameVi === '' ? null : nameVi,
    developmentItem: values.developmentItem,
    lotControlled: values.lotControlled,
    defaultLotStorageUomId: defaultLotStorageUomId === '' ? null : Number(defaultLotStorageUomId),
    defaultProductionLotSize:
      defaultProductionLotSize === '' ? null : Number(defaultProductionLotSize),
    defaultPackageUomId: defaultPackageUomId === '' ? null : Number(defaultPackageUomId),
    defaultPackageCount: defaultPackageCount === '' ? null : Number(defaultPackageCount),
    ...(isReceivedAsLotItemType(source.itemTypeCode) ? { boxNumbered: values.boxNumbered } : {}),
    ...(source.cartLoadQty === undefined
      ? {}
      : { cartLoadQty: cartLoadQty === '' ? null : Number(cartLoadQty) }),
    serialControlTypeCode: values.serialControlTypeCode.trim(),
    shelfLifeDays: values.shelfLifeManaged ? Number(values.shelfLifeDays.trim()) : null,
    inspectionRequired: values.inspectionRequired,
    fifoPolicyCode: values.fifoPolicyCode.trim(),
    negativeStockAllowed: values.negativeStockAllowed,
    storageConditionCode: storageConditionCode === '' ? null : storageConditionCode,
    openedShelfLifeHours: openedShelfLifeHours === '' ? null : Number(openedShelfLifeHours),
    isActive: source.isActive,
  };
};

export const isSameItemAttrsValues = (a: ItemAttrsFormValues, b: ItemAttrsFormValues): boolean =>
  a.nameKo === b.nameKo &&
  a.nameVi === b.nameVi &&
  a.developmentItem === b.developmentItem &&
  a.lotControlled === b.lotControlled &&
  a.defaultLotStorageUomId === b.defaultLotStorageUomId &&
  a.defaultProductionLotSize === b.defaultProductionLotSize &&
  a.defaultPackageUomId === b.defaultPackageUomId &&
  a.defaultPackageCount === b.defaultPackageCount &&
  a.boxNumbered === b.boxNumbered &&
  a.cartLoadQty === b.cartLoadQty &&
  a.serialControlTypeCode === b.serialControlTypeCode &&
  a.shelfLifeManaged === b.shelfLifeManaged &&
  a.shelfLifeDays === b.shelfLifeDays &&
  a.inspectionRequired === b.inspectionRequired &&
  a.fifoPolicyCode === b.fifoPolicyCode &&
  a.negativeStockAllowed === b.negativeStockAllowed &&
  a.storageConditionCode === b.storageConditionCode &&
  a.openedShelfLifeHours === b.openedShelfLifeHours;
