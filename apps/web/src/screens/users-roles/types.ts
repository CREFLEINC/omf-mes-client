import type { components } from '@omf-mes/api-client';

export type AppUser = components['schemas']['AppUser'];
export type PageMeta = components['schemas']['PageMeta'];
export type Role = components['schemas']['Role'];
export type UserRole = components['schemas']['UserRole'];
export type UserDataScope = components['schemas']['UserDataScope'];
export type RolePermission = components['schemas']['RolePermission'];
export type Permission = components['schemas']['Permission'];

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
  code?: string;
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface UserFilters {
  q: string;
  departmentId: string;
  statusCode: string;
  includeInactive: boolean;
}

export interface RoleFilters {
  q: string;
  includeInactive: boolean;
  status: RoleStatus;
}

export type RoleStatus = '' | 'active' | 'inactive';

export interface UserFormValues {
  loginId: string;
  password: string;
  userName: string;
  departmentId: string;
  plantId: string;
  email: string;
  phoneNumber: string;
  statusCode: string;
}

export interface RoleFormValues {
  roleCode: string;
  roleName: string;
  description: string;
}
