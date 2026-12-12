import type { components } from '@omf-mes/api-client';

export type ApprovalRoute = components['schemas']['ApprovalRoute'];
export type ApprovalRouteStep = components['schemas']['ApprovalRouteStep'];
export type ApprovalRouteStepInput = components['schemas']['ApprovalRouteStepInput'];
export type ApprovalRouteStepsReplace = components['schemas']['ApprovalRouteStepsReplace'];
export type AppUser = components['schemas']['AppUser'];
export type PageMeta = components['schemas']['PageMeta'];

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface RouteFilters {
  approvalTypeCode: string;
  businessUnitId: string;
  includeInactive: boolean;
  q: string;
}

export interface RouteFormValues {
  approvalTypeCode: string;
  businessUnitId: string;
  minValue: string;
  maxValue: string;
}

export interface RouteView {
  approvalRouteId: number;
  approvalTypeCode: string;
  businessUnitId: number | null;
  minValue: number | null;
  maxValue: number | null;
  isActive: boolean;
  stepCount: number;
  inProgressCount: number;
}

const toNullable = (value: number | null | undefined): number | null => value ?? null;

export const toRouteView = (route: ApprovalRoute): RouteView => ({
  approvalRouteId: route.approvalRouteId,
  approvalTypeCode: route.approvalTypeCode,
  businessUnitId: toNullable(route.businessUnitId),
  minValue: toNullable(route.minValue),
  maxValue: toNullable(route.maxValue),
  isActive: route.isActive,
  stepCount: route.stepCount,
  inProgressCount: route.inProgressCount,
});

export interface ApproverDisplay {
  approverName: string | null;
  approverDepartmentName: string | null;
}
