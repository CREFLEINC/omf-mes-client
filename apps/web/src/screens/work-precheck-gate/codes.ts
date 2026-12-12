
export type ControlLevelCode = 'BLOCK' | 'WARN' | 'OFF';

export type DecisionCode = 'PASSED' | 'BLOCKED' | 'WARNED' | 'OVERRIDDEN';

export type OverallResultCode = 'PASS' | 'FAIL';

export const PRECHECK_POLICY_CODE = 'PRECHECK_CONTROL_LEVEL';

export const UNRESOLVED_CONTROL_LEVEL: ControlLevelCode = 'WARN';

export const OVERRIDE_REASON_CODE = 'EMERGENCY_WORK_ORDER';

export const EMERGENCY_WORK_ORDER_TYPE_CODE = 'EMERGENCY';

export const INSPECTION_TYPE_CODE_GROUP = 'EQUIPMENT_INSPECTION_TYPE';

export type MatchedScopeCode = 'ITEM' | 'PROCESS' | 'PLANT' | 'BUSINESS_UNIT' | 'ALL';
