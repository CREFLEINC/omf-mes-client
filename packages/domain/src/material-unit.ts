export type MaterialUnit = 'box' | 'smallPack';

const INBOUND_NO = /^[^|]+\|[^|]+\|\d{6}\|[^|]+\|\d{4}(-S\d+)*$/u;
const SMALL_PACK_TAIL = /-S\d+$/u;
const MATERIAL_ITEM_TYPES: readonly string[] = ['RAW_MATERIAL', 'SUBSIDIARY_MATERIAL'];

export const isInboundMaterialNo = (lotNo: string): boolean => INBOUND_NO.test(lotNo);

export const isMaterialItemType = (itemTypeCode: string | null | undefined): boolean =>
  itemTypeCode != null && MATERIAL_ITEM_TYPES.includes(itemTypeCode);

export const materialUnitOf = (lotNo: string, isMaterial = false): MaterialUnit | null => {
  if (!isMaterial && !isInboundMaterialNo(lotNo)) return null;

  return SMALL_PACK_TAIL.test(lotNo) ? 'smallPack' : 'box';
};
