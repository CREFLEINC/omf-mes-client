import {
  PARTNER_ROLE_CODES,
  PARTNER_ROLE_ORDER,
  isKnownPartnerRole,
  partnerRoleLabel,
  sortPartnerRoles,
  type PartnerRoleCode,
} from './partner-role-vocab';

export interface PartnerRoleRow {
  roleTypeCode: string;
  roleTypeName?: string | null;
}

export interface PartnerRolesPayload {
  roleTypeCodes: PartnerRoleCode[];
}

export interface PartnerRoleOption {
  roleTypeCode: string;
  label: string;
  isKnown: boolean;
}

export interface PartnerRoleChoice extends PartnerRoleOption {
  isSelected: boolean;
}

const VOCABULARY_ROLES: readonly PartnerRoleRow[] = PARTNER_ROLE_ORDER.map((key) => ({
  roleTypeCode: PARTNER_ROLE_CODES[key],
}));

const dedupeByCode = (roles: readonly PartnerRoleRow[]): PartnerRoleRow[] => {
  const seen = new Set<string>();

  return roles.filter((role) => {
    if (seen.has(role.roleTypeCode)) return false;

    seen.add(role.roleTypeCode);

    return true;
  });
};

export const toPartnerRoleDraft = (roles: readonly PartnerRoleRow[]): string[] =>
  dedupeByCode(roles).map((role) => role.roleTypeCode);

export const togglePartnerRole = (selected: readonly string[], roleTypeCode: string): string[] =>
  selected.includes(roleTypeCode)
    ? selected.filter((current) => current !== roleTypeCode)
    : [...selected, roleTypeCode];

export const isSamePartnerRoleSelection = (a: readonly string[], b: readonly string[]): boolean => {
  const left = new Set(a);
  const right = new Set(b);

  return left.size === right.size && [...left].every((code) => right.has(code));
};

export const toPartnerRoleOptions = (baseline: readonly PartnerRoleRow[]): PartnerRoleOption[] =>
  sortPartnerRoles(dedupeByCode([...baseline, ...VOCABULARY_ROLES])).map((role) => ({
    roleTypeCode: role.roleTypeCode,
    label: partnerRoleLabel(role.roleTypeCode, role.roleTypeName),
    isKnown: isKnownPartnerRole(role.roleTypeCode),
  }));

export const toPartnerRoleChoices = (
  baseline: readonly PartnerRoleRow[],
  selected: readonly string[],
): PartnerRoleChoice[] => {
  const chosen = new Set(selected);

  return toPartnerRoleOptions(baseline).map((option) => ({
    ...option,
    isSelected: chosen.has(option.roleTypeCode),
  }));
};

export const releasedPartnerRoles = (
  baseline: readonly PartnerRoleRow[],
  selected: readonly string[],
): PartnerRoleOption[] => {
  const attached = new Set(baseline.map((role) => role.roleTypeCode));
  const chosen = new Set(selected);

  return toPartnerRoleOptions(baseline).filter(
    (option) =>
      attached.has(option.roleTypeCode) && !(chosen.has(option.roleTypeCode) && option.isKnown),
  );
};

export const toPartnerRolesPayload = (
  baseline: readonly PartnerRoleRow[],
  selected: readonly string[],
): PartnerRolesPayload => {
  const chosen = new Set(selected);

  return {
    roleTypeCodes: toPartnerRoleOptions(baseline)
      .filter((option) => chosen.has(option.roleTypeCode))
      .map((option) => option.roleTypeCode)
      .filter(isKnownPartnerRole),
  };
};
