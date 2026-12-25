import { messages } from '@omf-mes/i18n';

import type { LookupSource } from '../../patterns/lookup-display';
import type { DispositionLookup } from './lookups';

export interface CodeOption {
  value: string;
  label: string;
}

export interface DispositionOption extends CodeOption {
  lockReason?: string;
}

export const DISPOSITION_TYPE_CODES = ['REWORK', 'SCRAP', 'NORMAL', 'SORT', 'RETURN'] as const;
export type DispositionTypeCode = (typeof DISPOSITION_TYPE_CODES)[number];

export const SUPPLIER_RETURN_DISPOSITION = 'RETURN';

export const SELECTABLE_DISPOSITION_TYPE_CODES: readonly string[] = [
  'SCRAP',
  'SORT',
  SUPPLIER_RETURN_DISPOSITION,
];

export const selectableDispositionCodes = (
  codes: readonly string[],
  isIqcNonconformance: boolean,
): string[] =>
  codes.filter(
    (code) =>
      SELECTABLE_DISPOSITION_TYPE_CODES.includes(code) &&
      (isIqcNonconformance || code !== SUPPLIER_RETURN_DISPOSITION),
  );

export const CONCESSION_DISPOSITION = 'CONCESSION';
type LabeledDispositionCode = DispositionTypeCode | typeof CONCESSION_DISPOSITION;
const LABELED_CODES: readonly string[] = [...DISPOSITION_TYPE_CODES, CONCESSION_DISPOSITION];

export const dispositionTypeLabel = (code: string): string =>
  LABELED_CODES.includes(code)
    ? messages.dispositionDecision.values.dispositionType[code as LabeledDispositionCode]
    : code;

export const dispositionTypeOptions = (codes: readonly string[]): CodeOption[] =>
  codes.map((code) => ({ value: code, label: dispositionTypeLabel(code) }));

export const SEVERITY_CODE_GROUP = 'NONCONFORMANCE_SEVERITY';
export const NONCONFORMANCE_STATUS_CODE_GROUP = 'NONCONFORMANCE_STATUS';

export const codeOptionsOf = (lookup: LookupSource): CodeOption[] =>
  lookup.entries
    .filter((entry) => entry.isActive)
    .map((entry) => ({ value: entry.value, label: entry.label }));

export const codeLockReason = (lookup: DispositionLookup): string | undefined => {
  const t = messages.dispositionDecision.codeLock;

  if (lookup.isError) return t.failed;
  if (lookup.isLoading) return t.loading;

  return codeOptionsOf(lookup).length === 0 ? t.empty : undefined;
};

export const codeTruncatedNote = (lookup: DispositionLookup): string | undefined =>
  lookup.truncated ? messages.dispositionDecision.codeTruncated : undefined;

export const codeValueLabel = (lookup: LookupSource, code: string): string =>
  lookup.entries.find((entry) => entry.value === code)?.label ?? code;

export const SOURCE_CODES = ['PRODUCT', 'RETURN'] as const;

export const sourceCodeOptions = (): CodeOption[] =>
  SOURCE_CODES.map((code) => ({
    value: code,
    label: messages.dispositionDecision.values.sourceCode[code],
  }));

export const dispositionLockReason = (codes: readonly string[]): string | undefined =>
  codes.length === 0 ? messages.dispositionDecision.dispositionPending : undefined;

const CLOSED_STATUS_CODES: readonly string[] = ['DECIDED', 'CLOSED', 'CANCELLED'];

export const isClosedNonconformance = (statusCode: string, isSettled: boolean): boolean =>
  isSettled || CLOSED_STATUS_CODES.includes(statusCode);

export interface DispositionOptionContext {
  isClosed: boolean;
  inboundLotNo: string | null | undefined;
  lotCount: number;
  decisionCount: number;
  isSortedOff: boolean;
  hasOpenConcession?: boolean;
}

export const dispositionOptionLock = (
  code: string,
  context: DispositionOptionContext,
): string | undefined => {
  const t = messages.dispositionDecision.form.typeLock;

  if (context.isClosed) return t.closed;
  if (code === 'SORT') {
    if (context.inboundLotNo === null || context.inboundLotNo === undefined) {
      return t.sortNoInboundLot;
    }
    if (context.lotCount < 2) return t.sortSingleLot;
    if (context.decisionCount > 0) return t.sortNotFirst;
    if (context.hasOpenConcession === true) return t.sortConcession;
  }
  if (code === 'NORMAL' && context.isSortedOff) return t.normalSorted;
  return undefined;
};
