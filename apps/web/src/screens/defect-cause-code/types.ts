import type { components } from '@omf-mes/api-client';

export type DefectCode = components['schemas']['DefectCode'];
export type PageMeta = components['schemas']['PageMeta'];
export type Editability = components['schemas']['Editability'];

export type CodeKind = 'defect';

export interface HierarchyCode {
  id: number;
  code: string;
  name: string;
  parentId: number | null;
  isActive: boolean;
  nameKo?: string | null;
  nameVi?: string | null;
  processId?: number | null;
}

export interface CodeFilters {
  q: string;
  includeInactive: boolean;
  inactiveOnly: boolean;
  processId: string;
  page: number;
  size: number;
}

export interface CodeFormValues {
  code: string;
  name: string;
  nameKo: string;
  nameVi: string;
  parentId: string;
}

export interface ServerFieldNames {
  code: string;
  name: string;
  parentId: string;
}

export interface CodeListResult {
  items: HierarchyCode[];
  page: PageMeta;
}

export interface CodeDetailResult {
  code: HierarchyCode;
  editability: Editability;
  processId: number | null;
}

export interface CodeOption {
  value: string;
  label: string;
}
