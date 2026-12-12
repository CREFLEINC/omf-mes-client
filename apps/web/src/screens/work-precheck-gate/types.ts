import type { components, paths } from '@omf-mes/api-client';

export type OperationPolicyEffective = components['schemas']['OperationPolicyEffective'];

export type EquipmentInspectionItemAssignmentsResponse =
  components['schemas']['EquipmentInspectionItemAssignmentsResponse'];
export type InspectionItemAssignment = components['schemas']['InspectionItemAssignment'];

export type InspectionListResponse =
  paths['/maintenance/inspections']['get']['responses']['200']['content']['application/json'];
export type Inspection = components['schemas']['Inspection'];

export type BreakdownListResponse =
  paths['/maintenance/breakdowns']['get']['responses']['200']['content']['application/json'];

export type PrecheckDecision = components['schemas']['PrecheckDecision'];
export type PrecheckDecisionCreate = components['schemas']['PrecheckDecisionCreate'];

export type WorkSessionCreate = components['schemas']['WorkSessionCreate'];
export type ControlOverride = components['schemas']['ControlOverride'];
