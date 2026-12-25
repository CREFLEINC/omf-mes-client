import { messages } from '@omf-mes/i18n';

import { LABEL_TYPES, type DocumentIssue, type LabelType } from './queries';

const t = messages.popLabelHistory;

const isLabelType = (code: string): code is LabelType =>
  (LABEL_TYPES as readonly string[]).includes(code);

export const labelTypeText = (code: string): string => (isLabelType(code) ? t.types[code] : code);

const isLocationLabel = (row: DocumentIssue): boolean => row.documentTypeCode === 'LOCATION_LABEL';

const aliasOf = (row: DocumentIssue): string =>
  row.label && 'aliasName' in row.label ? (row.label.aliasName?.trim() ?? '') : '';

export const nameOf = (row: DocumentIssue): { code: string; name: string } =>
  row.itemName == null
    ? { code: '', name: aliasOf(row) || row.target.displayName }
    : { code: row.itemCode ?? '', name: row.itemName };

export const numberOf = (row: DocumentIssue): string =>
  row.lotNo ?? (isLocationLabel(row) ? '' : row.target.displayName);

export const titleOf = (row: DocumentIssue): string => numberOf(row) || nameOf(row).name;
