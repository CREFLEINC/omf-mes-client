import type {
  StockDirectRegistration,
  StockDirectRegistrationCreate,
  components,
} from '@omf-mes/api-client';

/** W-01-17 재고 직접 등록(omf-all-around#376) — 서버 계약에서 뽑은 타입의 별칭. */
export type Registration = StockDirectRegistration;
export type RegistrationCreate = StockDirectRegistrationCreate;
export type LotTypeCode = RegistrationCreate['lotTypeCode'];
export type Location = components['schemas']['Location'];
export type Warehouse = components['schemas']['Warehouse'];
export type RoutingOperation = components['schemas']['RoutingOperation'];
export type PageMeta = components['schemas']['PageMeta'];

export const LOT_TYPES: readonly LotTypeCode[] = ['MATERIAL', 'PRODUCTION', 'WIP'];

export const isLotType = (value: string | null | undefined): value is LotTypeCode =>
  LOT_TYPES.includes(value as LotTypeCode);

/** LOT 종류마다 고를 수 있는 품목 유형(서버 검증과 같은 묶음). */
export const ITEM_TYPES_BY_LOT_TYPE: Record<LotTypeCode, readonly string[]> = {
  MATERIAL: ['RAW_MATERIAL', 'SUBSIDIARY_MATERIAL', 'MERCHANDISE'],
  PRODUCTION: ['FINISHED', 'SEMI_FINISHED'],
  WIP: ['FINISHED', 'SEMI_FINISHED'],
};

/** 목록 상태 — 반영(POSTED)이 먼저, 아니면 가장 최근 결재 상태. */
export type RowStatus = 'POSTED' | 'PENDING' | 'APPROVED' | 'REJECTED';

export const rowStatusOf = (
  row: Pick<Registration, 'statusCode' | 'approvalStatusCode'>,
): RowStatus | null => {
  if (row.statusCode === 'POSTED') return 'POSTED';
  switch (row.approvalStatusCode) {
    case 'PENDING':
    case 'APPROVED':
    case 'REJECTED':
      return row.approvalStatusCode;
    default:
      return null;
  }
};

export interface SelectOption {
  value: string;
  label: string;
}
