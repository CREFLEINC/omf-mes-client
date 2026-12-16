import type { components } from '@omf-mes/api-client';

export type CodeGroup = components['schemas']['CodeGroup'];
export type Department = components['schemas']['Department'];
export type Worker = components['schemas']['Worker'];
export type Partner = components['schemas']['Partner'];
export type PartnerRole = components['schemas']['PartnerRole'];
export type PageMeta = components['schemas']['PageMeta'];

export interface DepartmentRow {
  departmentId: number;
  departmentCode: string;
  departmentName: string;
  parentDepartmentId: number | null;
  businessUnitId: number | null;
  isActive: boolean;
}

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
  plantId?: number;
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface CodeGroupFilters {
  q: string;
  includeInactive: boolean;
}

export interface PartnerFilters {
  q: string;
  includeInactive: boolean;
}

export interface CodeGroupFormValues {
  groupCode: string;
  groupName: string;
  description: string;
}

export interface ScopedFilters {
  q: string;
  scopeId: string;
  includeInactive: boolean;
}

export interface DepartmentFormValues {
  departmentCode: string;
  departmentName: string;
  parentDepartmentId: string;
  businessUnitId: string;
}
