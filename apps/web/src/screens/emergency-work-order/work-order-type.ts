export const EMERGENCY_WORK_ORDER_TYPE_CODE = 'EMERGENCY';

export const isEmergencyTypeCodeKnown = (code: string = EMERGENCY_WORK_ORDER_TYPE_CODE): boolean =>
  code.trim() !== '';
