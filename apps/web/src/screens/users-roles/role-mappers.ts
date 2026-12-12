import type { components } from '@omf-mes/api-client';

import type { Role, RoleFormValues } from './types';

type RoleCreate = components['schemas']['RoleCreate'];
type RoleUpdate = components['schemas']['RoleUpdate'];

const trimmed = (value: string): string => value.trim();

const orNull = (value: string): string | null => (trimmed(value) === '' ? null : trimmed(value));

export const roleToFormValues = (role: Role): RoleFormValues => ({
  roleCode: role.roleCode,
  roleName: role.roleName,
  description: role.description ?? '',
});

export const emptyRoleFormValues = (): RoleFormValues => ({
  roleCode: '',
  roleName: '',
  description: '',
});

export const toRoleUpdate = (values: RoleFormValues): RoleUpdate => ({
  roleCode: trimmed(values.roleCode),
  roleName: trimmed(values.roleName),
  description: orNull(values.description),
});

export const toRoleCreate = (values: RoleFormValues): RoleCreate => ({
  roleCode: trimmed(values.roleCode),
  roleName: trimmed(values.roleName),
  description: orNull(values.description),
});

export const isSameRoleValues = (a: RoleFormValues, b: RoleFormValues): boolean =>
  a.roleCode === b.roleCode && a.roleName === b.roleName && a.description === b.description;
