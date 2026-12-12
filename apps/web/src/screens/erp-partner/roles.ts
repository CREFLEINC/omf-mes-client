import { messages } from '@omf-mes/i18n';

import type { PartnerRole, PartnerRoleCode } from './queries';

const t = messages.erpPartner;

const ROLE_KEY_BY_CODE: Record<PartnerRoleCode, keyof typeof t.roleNames> = {
  CUSTOMER: 'customer',
  SUPPLIER: 'supplier',
  SUBCONTRACTOR: 'subcontractor',
  DISPOSAL: 'disposal',
  OTHER: 'other',
};

export const ROLE_CODES: readonly PartnerRoleCode[] = [
  'CUSTOMER',
  'SUPPLIER',
  'SUBCONTRACTOR',
  'DISPOSAL',
  'OTHER',
];

const KEY_BY_CODE = new Map<string, keyof typeof t.roleNames>(Object.entries(ROLE_KEY_BY_CODE));

export const isRoleCode = (code: string): code is PartnerRoleCode => KEY_BY_CODE.has(code);

export const roleLabel = (code: string, roleTypeName?: string | null): string => {
  const key = KEY_BY_CODE.get(code);
  if (key !== undefined) return t.roleNames[key];
  return roleTypeName === null || roleTypeName === undefined || roleTypeName.trim() === ''
    ? code
    : roleTypeName;
};

const orderOf = (code: string): number => {
  const index = ROLE_CODES.indexOf(code as PartnerRoleCode);
  return index === -1 ? ROLE_CODES.length : index;
};

export const formatRoles = (roles: readonly PartnerRole[]): string => {
  const seen = new Set<string>();
  return [...roles]
    .sort((a, b) => orderOf(a.roleTypeCode) - orderOf(b.roleTypeCode))
    .filter((role) => {
      if (seen.has(role.roleTypeCode)) return false;
      seen.add(role.roleTypeCode);
      return true;
    })
    .map((role) => roleLabel(role.roleTypeCode, role.roleTypeName))
    .join(t.values.roleSeparator);
};
