import { messages } from '@omf-mes/i18n';

import type { LookupEntry, UserRole } from './types';

const t = messages.usersRoles;

export interface RolesPayload {
  roleIds: number[];
}

export interface RoleChoice {
  roleId: number;
  label: string;
  code: string;
  isSelected: boolean;
  isLocked: boolean;
}

export const toRoleAssignDraft = (items: readonly UserRole[]): number[] =>
  items.map((item) => item.roleId);

export const toggleRoleId = (selected: readonly number[], roleId: number): number[] =>
  selected.includes(roleId)
    ? selected.filter((current) => current !== roleId)
    : [...selected, roleId];

export const isSameRoleSelection = (a: readonly number[], b: readonly number[]): boolean => {
  const left = new Set(a);
  const right = new Set(b);

  return left.size === right.size && [...left].every((roleId) => right.has(roleId));
};

export const roleCatalogOrder = (entries: readonly LookupEntry[]): number[] =>
  entries.map((entry) => Number(entry.value));

export const toRoleChoices = (
  entries: readonly LookupEntry[],
  selected: readonly number[],
): RoleChoice[] => {
  const chosen = new Set(selected);

  return entries
    .map((entry) => {
      const roleId = Number(entry.value);

      return {
        roleId,
        label: entry.isActive ? entry.label : `${entry.label}${t.values.inactiveSuffix}`,
        code: entry.code ?? '',
        isSelected: chosen.has(roleId),
        isLocked: !entry.isActive,
      };
    })
    .filter((choice) => !choice.isLocked || choice.isSelected);
};

export const toRolesPayload = (
  selectedRoleIds: readonly number[],
  catalogOrder: readonly number[],
): RolesPayload => {
  const selected = new Set(selectedRoleIds);
  const emitted = new Set<number>();
  const roleIds: number[] = [];

  const push = (roleId: number): void => {
    if (emitted.has(roleId)) return;

    emitted.add(roleId);
    roleIds.push(roleId);
  };

  for (const roleId of catalogOrder) {
    if (selected.has(roleId)) push(roleId);
  }

  for (const roleId of selectedRoleIds) push(roleId);

  return { roleIds };
};
