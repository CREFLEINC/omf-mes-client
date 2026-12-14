import { messages } from '@omf-mes/i18n';
import type { components } from '@omf-mes/api-client';

import { codeValueName } from '../../patterns/master-name';
import type { ReturnCodeKey, SelectOption } from './types';

export type SupplierReturnCodeKey = ReturnCodeKey | 'receiptType' | 'status';

export const REQUIRED_CODE_KEYS: readonly ReturnCodeKey[] = [
  'issueType',
  'sourceDocumentType',
  'destinationType',
  'reason',
];

export type CodeValueLists = Record<SupplierReturnCodeKey, readonly string[]>;

export type CodeOptionSets = Record<SupplierReturnCodeKey, SelectOption[]>;
type CodeValue = components['schemas']['CodeValue'];

export const SUPPLIER_RETURN_CODE_GROUPS = {
  issueType: 'ISSUE_TYPE',
  reason: 'GOODS_ISSUE_REASON',
  receiptType: 'RECEIPT_TYPE',
  status: 'LOGISTICS_DOCUMENT_STATUS',
} as const;

export const PLACEHOLDER_SUPPLIER_RETURN_CODES: CodeValueLists = {
  issueType: [],
  sourceDocumentType: ['GOODS_RECEIPT'],
  destinationType: ['PARTNER'],
  reason: [],
  receiptType: [],
  status: [],
};

const activeCodes = (values: readonly CodeValue[] | undefined): string[] =>
  (values ?? [])
    .filter((value) => value.isActive)
    .slice()
    .sort((left, right) => left.displayOrder - right.displayOrder)
    .map((value) => value.code);

export interface RuntimeCodeValues {
  issueType?: readonly CodeValue[];
  reason?: readonly CodeValue[];
  receiptType?: readonly CodeValue[];
  status?: readonly CodeValue[];
}

export const withRuntimeSupplierReturnCodes = (values: RuntimeCodeValues): CodeValueLists => ({
  ...PLACEHOLDER_SUPPLIER_RETURN_CODES,
  issueType: activeCodes(values.issueType),
  reason: activeCodes(values.reason),
  receiptType: activeCodes(values.receiptType),
  status: activeCodes(values.status),
});

export type CodeNames = Record<SupplierReturnCodeKey, ReadonlyMap<string, string>>;

const namesOf = (group: string, values: readonly CodeValue[] | undefined): Map<string, string> =>
  new Map((values ?? []).map((value) => [value.code, codeValueName(group, value)]));

export const toSupplierReturnCodeNames = (values: RuntimeCodeValues): CodeNames => ({
  issueType: namesOf(SUPPLIER_RETURN_CODE_GROUPS.issueType, values.issueType),
  sourceDocumentType: new Map(Object.entries(messages.supplierReturn.codeNames.sourceDocumentType)),
  destinationType: new Map(Object.entries(messages.supplierReturn.codeNames.destinationType)),
  reason: namesOf(SUPPLIER_RETURN_CODE_GROUPS.reason, values.reason),
  receiptType: namesOf(SUPPLIER_RETURN_CODE_GROUPS.receiptType, values.receiptType),
  status: namesOf(SUPPLIER_RETURN_CODE_GROUPS.status, values.status),
});

const NO_NAMES: CodeNames = {
  issueType: new Map(),
  sourceDocumentType: new Map(),
  destinationType: new Map(),
  reason: new Map(),
  receiptType: new Map(),
  status: new Map(),
};

export const codeNameOf = (names: ReadonlyMap<string, string>, code: string): string =>
  names.get(code) ?? code;

const toOptions = (values: readonly string[], names: ReadonlyMap<string, string>): SelectOption[] =>
  values.map((code) => ({ value: code, label: codeNameOf(names, code) }));

export const toCodeOptionSets = (
  values: CodeValueLists,
  names: CodeNames = NO_NAMES,
): CodeOptionSets => ({
  issueType: toOptions(values.issueType, names.issueType),
  sourceDocumentType: toOptions(values.sourceDocumentType, names.sourceDocumentType),
  destinationType: toOptions(values.destinationType, names.destinationType),
  reason: toOptions(values.reason, names.reason),
  receiptType: toOptions(values.receiptType, names.receiptType),
  status: toOptions(values.status, names.status),
});

export const isRequiredCodeListPending = (sets: CodeOptionSets): boolean =>
  REQUIRED_CODE_KEYS.some((key) => sets[key].length === 0);

export const codeNote = (options: readonly SelectOption[]): string | undefined =>
  options.length === 0 ? messages.pendingCode.note : undefined;

export const codePlaceholder = (): string => messages.pendingCode.placeholder;
