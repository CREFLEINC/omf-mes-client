import { parseQtyInput } from '../../patterns/package-qty';
import type { LotTypeCode, Registration, RegistrationCreate } from './types';

export const REMARKS_MAX = 500;

export interface Draft {
  lotTypeCode: LotTypeCode | '';
  itemId: string;
  warehouseId: string;
  locationId: string;
  targetRoutingOperationId: string;
  quantity: string;
  manufacturedOn: string;
  packageUomId: string;
  packageCount: string;
  reasonCode: string;
  remarks: string;
}

export const EMPTY_DRAFT: Draft = {
  lotTypeCode: '',
  itemId: '',
  warehouseId: '',
  locationId: '',
  targetRoutingOperationId: '',
  quantity: '',
  manufacturedOn: '',
  packageUomId: '',
  packageCount: '',
  reasonCode: '',
  remarks: '',
};

export type DraftField =
  | 'lotTypeCode'
  | 'itemId'
  | 'warehouseId'
  | 'locationId'
  | 'plantId'
  | 'targetRoutingOperationId'
  | 'quantity'
  | 'packageUomId'
  | 'packageCount'
  | 'reasonCode'
  | 'remarks';

export type DraftErrors = Partial<Record<DraftField, string>>;

export interface ErrorText {
  lotType: string;
  item: string;
  warehouse: string;
  location: string;
  plant: string;
  targetOperation: string;
  quantity: string;
  packageUom: string;
  packageCount: string;
  packageIndivisible: string;
  reason: string;
  remarks: (max: number) => string;
}

const round6 = (value: number): number => Math.round(value * 1e6) / 1e6;

export const qtyPerPackageOf = (draft: Pick<Draft, 'quantity' | 'packageCount'>): number | null => {
  const qty = parseQtyInput(draft.quantity);
  const count = parseQtyInput(draft.packageCount);
  if (qty === null || !(qty > 0) || count === null || !Number.isInteger(count) || count < 1) {
    return null;
  }
  return round6(qty / count);
};

export const divides = (qty: number, count: number): boolean => {
  const micro = Math.round(qty * 1e6);
  return Math.round(micro / count) * count === micro;
};

const packageTouched = (draft: Draft): boolean =>
  draft.lotTypeCode === 'MATERIAL' && (draft.packageUomId !== '' || draft.packageCount !== '');

export const validateDraft = (
  draft: Draft,
  plantId: number | null,
  text: ErrorText,
): DraftErrors => {
  const errors: DraftErrors = {};
  if (draft.lotTypeCode === '') errors.lotTypeCode = text.lotType;
  if (draft.itemId === '') errors.itemId = text.item;
  if (draft.lotTypeCode === 'WIP') {
    if (plantId === null) errors.plantId = text.plant;
    if (draft.targetRoutingOperationId === '') {
      errors.targetRoutingOperationId = text.targetOperation;
    }
  } else if (draft.lotTypeCode !== '') {
    if (draft.warehouseId === '') errors.warehouseId = text.warehouse;
    if (draft.locationId === '') errors.locationId = text.location;
  }
  const qty = parseQtyInput(draft.quantity);
  if (qty === null || !(qty > 0)) errors.quantity = text.quantity;
  if (packageTouched(draft)) {
    if (draft.packageUomId === '') errors.packageUomId = text.packageUom;
    const count = parseQtyInput(draft.packageCount);
    if (count === null || !Number.isInteger(count) || count < 1) {
      errors.packageCount = text.packageCount;
    } else if (qty !== null && qty > 0 && !divides(qty, count)) {
      errors.packageCount = text.packageIndivisible;
    }
  }
  if (draft.reasonCode === '') errors.reasonCode = text.reason;
  if (draft.remarks.trim().length > REMARKS_MAX) errors.remarks = text.remarks(REMARKS_MAX);
  return errors;
};

export const requiredFilled = (draft: Draft, plantId: number | null): boolean => {
  if (
    draft.lotTypeCode === '' ||
    draft.itemId === '' ||
    draft.quantity.trim() === '' ||
    draft.reasonCode === ''
  ) {
    return false;
  }
  if (draft.lotTypeCode === 'WIP') return plantId !== null && draft.targetRoutingOperationId !== '';
  return draft.warehouseId !== '' && draft.locationId !== '';
};

export const hasErrors = (errors: DraftErrors): boolean => Object.keys(errors).length > 0;

export const toBody = (draft: Draft, plantId: number | null): RegistrationCreate => {
  const lotTypeCode = draft.lotTypeCode as LotTypeCode;
  const remarks = draft.remarks.trim();
  const qtyPerPackage = qtyPerPackageOf(draft);
  return {
    lotTypeCode,
    itemId: Number(draft.itemId),
    quantity: parseQtyInput(draft.quantity) ?? 0,
    ...(lotTypeCode === 'WIP'
      ? {
          plantId,
          targetRoutingOperationId: Number(draft.targetRoutingOperationId),
        }
      : { warehouseId: Number(draft.warehouseId), locationId: Number(draft.locationId) }),
    ...(draft.manufacturedOn === '' ? {} : { manufacturedOn: draft.manufacturedOn }),
    ...(packageTouched(draft) && qtyPerPackage !== null
      ? {
          packageUomId: Number(draft.packageUomId),
          packageCount: parseQtyInput(draft.packageCount),
          qtyPerPackage,
        }
      : {}),
    reasonCode: draft.reasonCode,
    ...(remarks === '' ? {} : { remarks }),
  };
};

const idText = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(value);

export const draftFromRow = (row: Registration): Draft => ({
  lotTypeCode: (row.lotTypeCode as LotTypeCode | undefined) ?? '',
  itemId: String(row.itemId),
  warehouseId: idText(row.warehouseId),
  locationId: idText(row.locationId),
  targetRoutingOperationId: idText(row.targetRoutingOperationId),
  quantity: String(row.quantity),
  manufacturedOn: row.manufacturedOn ?? '',
  packageUomId: idText(row.packageUomId),
  packageCount: idText(row.packageCount),
  reasonCode: row.reasonCode,
  remarks: row.remarks ?? '',
});
