export const EMERGENCY_WORK_ORDER_TYPE_CODE = 'EMERGENCY';

export const isEmergencyTypeCode = (code: string | null | undefined): boolean =>
  (code ?? '').trim() === EMERGENCY_WORK_ORDER_TYPE_CODE;
