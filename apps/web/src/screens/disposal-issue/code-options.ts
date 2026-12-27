import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { codeValueName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';

import type { DisposalCodeKey, SelectOption, WarehouseEntry } from './types';

const t = messages.disposalIssue;

export type DisposalIssueCodeKey = DisposalCodeKey | 'receiptType' | 'status' | 'issueStatus';

export const REQUIRED_CODE_KEYS: readonly DisposalCodeKey[] = [
  'issueType',
  'sourceDocumentType',
  'reason',
];

export type CodeValueLists = Record<DisposalIssueCodeKey, readonly string[]>;

export type CodeOptionSets = Record<DisposalIssueCodeKey, SelectOption[]>;

export const PLACEHOLDER_DISPOSAL_ISSUE_CODES: CodeValueLists = {
  issueType: [],
  sourceDocumentType: ['GOODS_RECEIPT'],
  reason: [],
  receiptType: [],
  status: [],
  issueStatus: [],
};

export const DEFECT_WAREHOUSE_TYPE_CODES: readonly string[] = [];

type PartnerRoleCode = components['schemas']['PartnerRole']['roleTypeCode'];

type PartnerRoleIsNarrowed = string extends PartnerRoleCode ? never : true;

const PARTNER_ROLE_IS_NARROWED: PartnerRoleIsNarrowed = true;

export type DisposalPartnerRoleCode = PartnerRoleCode | '';

export const DISPOSAL_PARTNER_ROLE_CODE: DisposalPartnerRoleCode = 'DISPOSAL';

export type CodeNames = Record<DisposalIssueCodeKey, ReadonlyMap<string, string>>;

const NO_NAMES: CodeNames = {
  issueType: new Map(),
  sourceDocumentType: new Map(),
  reason: new Map(),
  receiptType: new Map(),
  status: new Map(),
  issueStatus: new Map(),
};

const toOptions = (
  values: readonly string[],
  names: ReadonlyMap<string, string> = new Map(),
): SelectOption[] => values.map((code) => ({ value: code, label: names.get(code) ?? code }));

export const toCodeOptionSets = (
  values: CodeValueLists,
  names: CodeNames = NO_NAMES,
): CodeOptionSets => ({
  issueType: toOptions(values.issueType, names.issueType),
  sourceDocumentType: toOptions(values.sourceDocumentType, names.sourceDocumentType),
  reason: toOptions(values.reason, names.reason),
  receiptType: toOptions(values.receiptType, names.receiptType),
  status: toOptions(values.status, names.status),
  issueStatus: toOptions(values.issueStatus, names.issueStatus),
});

export const DISPOSAL_CODE_GROUPS: Partial<Record<DisposalIssueCodeKey, string>> = {
  issueType: 'ISSUE_TYPE',
  reason: 'GOODS_ISSUE_REASON',
  receiptType: 'RECEIPT_TYPE',
  status: 'LOGISTICS_DOCUMENT_STATUS',
  issueStatus: 'LOGISTICS_DOCUMENT_STATUS',
};

export const DISPOSAL_FORM_ISSUE_TYPE_CODES: readonly string[] = ['OTHER'];

interface CodeGroupList {
  values: string[];
  names: Map<string, string>;
}

const useCodeGroup = (groupCode: string) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['disposal-issue-lookups', 'code-values', groupCode],
    queryFn: async ({ signal }): Promise<CodeGroupList> => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode: groupCode, includeInactive: true, size: 100 } },
          signal,
        }),
      );

      return {
        values: data.items.filter((item) => item.isActive).map((item) => item.code),
        names: new Map(data.items.map((item) => [item.code, codeValueName(groupCode, item)])),
      };
    },
  });
};

export interface DisposalCodeLists {
  values: CodeValueLists;
  names: CodeNames;
  historyIssueTypes: readonly string[];
}

export const useDisposalCodeLists = (): DisposalCodeLists => {
  const fallback = PLACEHOLDER_DISPOSAL_ISSUE_CODES;
  const issueType = useCodeGroup('ISSUE_TYPE');
  const reason = useCodeGroup('GOODS_ISSUE_REASON');
  const receiptType = useCodeGroup('RECEIPT_TYPE');
  const documentStatus = useCodeGroup('LOGISTICS_DOCUMENT_STATUS');
  const allIssueTypes = issueType.data?.values ?? fallback.issueType;

  return {
    values: {
      issueType:
        issueType.data === undefined
          ? fallback.issueType
          : issueType.data.values.filter((code) => DISPOSAL_FORM_ISSUE_TYPE_CODES.includes(code)),
      sourceDocumentType: fallback.sourceDocumentType,
      reason: reason.data?.values ?? fallback.reason,
      receiptType: receiptType.data?.values ?? fallback.receiptType,
      status: documentStatus.data?.values ?? fallback.status,
      issueStatus: documentStatus.data?.values ?? fallback.issueStatus,
    },
    names: {
      issueType: issueType.data?.names ?? NO_NAMES.issueType,
      sourceDocumentType: NO_NAMES.sourceDocumentType,
      reason: reason.data?.names ?? NO_NAMES.reason,
      receiptType: receiptType.data?.names ?? NO_NAMES.receiptType,
      status: documentStatus.data?.names ?? NO_NAMES.status,
      issueStatus: documentStatus.data?.names ?? NO_NAMES.issueStatus,
    },
    historyIssueTypes: allIssueTypes,
  };
};

export type CodeNameOf = (key: DisposalIssueCodeKey, code: string) => string;

export const identityCodeName: CodeNameOf = (_key, code) => code;

export const toCodeNameOf =
  (names: CodeNames): CodeNameOf =>
  (key, code) =>
    names[key].get(code) ?? code;

export const isRequiredCodeListPending = (sets: CodeOptionSets): boolean =>
  REQUIRED_CODE_KEYS.some((key) => sets[key].length === 0);

export const codeNote = (options: readonly SelectOption[]): string | undefined =>
  options.length === 0 ? messages.pendingCode.note : undefined;

export const codePlaceholder = (): string => messages.pendingCode.placeholder;

export type DisposalPartnerCondition =
  'rolePending' | 'failed' | 'loading' | 'empty' | 'truncated' | 'ready';

export const readDisposalPartnerCondition = (
  lookup: {
    entries: readonly SelectOption[];
    isError: boolean;
    isLoading: boolean;
    truncated: boolean;
  },
  isRolePending: boolean,
): DisposalPartnerCondition => {
  if (isRolePending) return 'rolePending';
  if (lookup.isError) return 'failed';
  if (lookup.isLoading) return 'loading';
  if (lookup.entries.length === 0) return 'empty';

  return lookup.truncated ? 'truncated' : 'ready';
};

const DISPOSAL_PARTNER_SURFACES: Record<
  DisposalPartnerCondition,
  { note?: string; placeholder?: string; canChoose: boolean }
> = {
  rolePending: {
    note: messages.pendingCode.note,
    placeholder: messages.pendingCode.placeholder,
    canChoose: false,
  },
  failed: {
    note: t.form.partnerFailedNote,
    placeholder: t.form.partnerFailedPlaceholder,
    canChoose: false,
  },
  loading: { placeholder: t.values.referenceLoading, canChoose: false },
  empty: { placeholder: t.form.partnerEmptyPlaceholder, canChoose: false },
  truncated: { note: t.form.partnerTruncatedNote, canChoose: true },
  ready: { canChoose: true },
};

export const disposalPartnerNote = (condition: DisposalPartnerCondition): string | undefined =>
  DISPOSAL_PARTNER_SURFACES[condition].note;

export const disposalPartnerPlaceholder = (
  condition: DisposalPartnerCondition,
): string | undefined => DISPOSAL_PARTNER_SURFACES[condition].placeholder;

export const canChooseDisposalPartner = (condition: DisposalPartnerCondition): boolean =>
  DISPOSAL_PARTNER_SURFACES[condition].canChoose;

export const isDisposalPartnerRolePending = (roleTypeCode: string): roleTypeCode is '' =>
  roleTypeCode.trim() === '';

export const narrowToDefectWarehouses = (
  entries: readonly WarehouseEntry[],
  typeCodes: readonly string[],
): WarehouseEntry[] =>
  typeCodes.length === 0
    ? [...entries]
    : entries.filter((entry) => typeCodes.includes(entry.warehouseTypeCode));
