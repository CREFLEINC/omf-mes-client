import { messages } from '@omf-mes/i18n';

import type { PartnerRole } from './types';

const t = messages.commonCode.partnerRole;

export type PartnerRoleCode = PartnerRole['roleTypeCode'];

type PartnerRoleIsNarrowed = string extends PartnerRoleCode ? never : true;

const PARTNER_ROLE_IS_NARROWED: PartnerRoleIsNarrowed = true;

export const PARTNER_ROLE_CODES = {
  customer: 'CUSTOMER',
  supplier: 'SUPPLIER',
  subcontractor: 'SUBCONTRACTOR',
  disposal: 'DISPOSAL',
  other: 'OTHER',
} as const satisfies Record<string, PartnerRoleCode>;

export type PartnerRoleKey = keyof typeof PARTNER_ROLE_CODES;

export const PARTNER_ROLE_ORDER: readonly PartnerRoleKey[] = [
  'customer',
  'supplier',
  'subcontractor',
  'disposal',
  'other',
];

const PARTNER_ROLE_KEY_BY_CODE: Record<PartnerRoleCode, PartnerRoleKey> = {
  [PARTNER_ROLE_CODES.customer]: 'customer',
  [PARTNER_ROLE_CODES.supplier]: 'supplier',
  [PARTNER_ROLE_CODES.subcontractor]: 'subcontractor',
  [PARTNER_ROLE_CODES.disposal]: 'disposal',
  [PARTNER_ROLE_CODES.other]: 'other',
};

const KEY_BY_CODE = new Map<string, PartnerRoleKey>(Object.entries(PARTNER_ROLE_KEY_BY_CODE));

export const isKnownPartnerRole = (code: string): code is PartnerRoleCode => KEY_BY_CODE.has(code);

export const partnerRoleLabel = (code: string, roleTypeName?: string | null): string => {
  const key = KEY_BY_CODE.get(code);

  if (key !== undefined) return t.names[key];

  return roleTypeName === null || roleTypeName === undefined || roleTypeName.trim() === ''
    ? code
    : roleTypeName;
};

export const partnerRoleKeyOf = (code: string): PartnerRoleKey | undefined => KEY_BY_CODE.get(code);

const orderIndexOf = (code: string): number => {
  const key = KEY_BY_CODE.get(code);

  return key === undefined ? PARTNER_ROLE_ORDER.length : PARTNER_ROLE_ORDER.indexOf(key);
};

export const sortPartnerRoles = <T extends { roleTypeCode: string }>(roles: readonly T[]): T[] =>
  [...roles].sort((a, b) => orderIndexOf(a.roleTypeCode) - orderIndexOf(b.roleTypeCode));
