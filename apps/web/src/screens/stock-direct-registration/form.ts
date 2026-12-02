import { parseQtyInput } from '../../patterns/package-qty';
import type { LotTypeCode, Registration, RegistrationCreate } from './types';

/** 비고 최대 글자 수(서버 계약). */
export const REMARKS_MAX = 500;

/** 팝업 입력 — 글 그대로 둔다(빈 칸 · 쓰는 중인 값을 지우지 않는다). */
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

/** 포장당 수량 = 수량 ÷ 포장 수. 둘 중 하나라도 맞지 않으면 null. */
export const qtyPerPackageOf = (draft: Pick<Draft, 'quantity' | 'packageCount'>): number | null => {
  const qty = parseQtyInput(draft.quantity);
  const count = parseQtyInput(draft.packageCount);
  if (qty === null || !(qty > 0) || count === null || !Number.isInteger(count) || count < 1) {
    return null;
  }
  return round6(qty / count);
};

/** 포장당 수량(소수 6자리) × 포장 수가 수량과 딱 맞나 — 백만분의 일 단위 정수로 견준다(부동소수 오차 없이). */
const divides = (qty: number, count: number): boolean => {
  const micro = Math.round(qty * 1e6);
  return Math.round(micro / count) * count === micro;
};

/** 포장은 자재만, 포장 단위 · 포장 수 중 하나라도 넣었으면 셋 다 보낸다. */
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
      /* 서버는 포장 수 × 포장당 수량(소수 6자리)이 수량과 정확히 같아야 받는다 — LOT 의 포장 칸이 그 곱을 요구한다. */
      errors.packageCount = text.packageIndivisible;
    }
  }
  if (draft.reasonCode === '') errors.reasonCode = text.reason;
  if (draft.remarks.trim().length > REMARKS_MAX) errors.remarks = text.remarks(REMARKS_MAX);
  return errors;
};

/**
 * 필수 칸(*)이 다 찼는지 — [등록 · 결재 상신]은 이때만 켠다(사용자 지시 2026-12-02). 값의 옳고 그름(수량 0 · 포장 수 형식
 * 등)은 누를 때 `validateDraft` 가 칸 아래에 알린다.
 */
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

/** 등록 · 다시 상신 본문 — 검사를 통과한 값만 받는다. 종류에 맞지 않는 칸은 싣지 않는다. */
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

/** 반려된 등록 건으로 팝업을 채운다(고쳐서 다시 상신). */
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
