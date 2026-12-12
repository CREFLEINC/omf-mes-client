import { messages } from '@omf-mes/i18n';

import type { Permission } from './types';

const t = messages.usersRoles;

export interface PermissionColumn {
  code: string;
  label: string;
  isGranted: boolean;
  isUnlisted: boolean;
}

export interface PermissionGroup {
  key: string;
  label: string;
  columns: PermissionColumn[];
}

const UNGROUPED_KEY = '';

const UNLISTED_GROUP_KEY = 'unlisted';

const groupLabelOf = (groupCode: string): string => {
  if (groupCode === UNGROUPED_KEY) return t.permission.groups.ungrouped;

  return t.permission.groups.byCode[groupCode] ?? groupCode;
};

export const toPermissionGroups = (
  candidates: readonly Permission[],
  selected: readonly string[],
  serverGranted: readonly string[] = selected,
): PermissionGroup[] => {
  const grantedCodes = new Set(selected);
  const groups: PermissionGroup[] = [];
  const byKey = new Map<string, PermissionGroup>();
  const listed = new Set<string>();

  const groupFor = (key: string): PermissionGroup => {
    const found = byKey.get(key);

    if (found !== undefined) return found;

    const created: PermissionGroup = { key, label: groupLabelOf(key), columns: [] };

    byKey.set(key, created);
    groups.push(created);

    return created;
  };

  for (const candidate of candidates) {
    if (listed.has(candidate.code)) continue;

    listed.add(candidate.code);
    groupFor(candidate.groupCode ?? UNGROUPED_KEY).columns.push({
      code: candidate.code,
      label: candidate.name,
      isGranted: grantedCodes.has(candidate.code),
      isUnlisted: false,
    });
  }

  const unlisted: PermissionGroup = {
    key: UNLISTED_GROUP_KEY,
    label: t.permission.groups.unlisted,
    columns: [],
  };

  for (const code of serverGranted) {
    if (listed.has(code)) continue;

    listed.add(code);
    unlisted.columns.push({
      code,
      label: code,
      isGranted: grantedCodes.has(code),
      isUnlisted: true,
    });
  }

  return unlisted.columns.length === 0 ? groups : [...groups, unlisted];
};

export const flattenPermissionColumns = (groups: readonly PermissionGroup[]): PermissionColumn[] =>
  groups.flatMap((group) => group.columns);

export interface PermissionRow extends PermissionColumn {
  groupKey: string;
  groupLabel: string;
}

export const toPermissionRows = (groups: readonly PermissionGroup[]): PermissionRow[] =>
  groups.flatMap((group) =>
    group.columns.map((column) => ({
      ...column,
      groupKey: group.key,
      groupLabel: group.label,
    })),
  );
