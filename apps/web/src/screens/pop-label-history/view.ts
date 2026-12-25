import { messages } from '@omf-mes/i18n';

import { LABEL_TYPES, type DocumentIssue, type LabelType } from './queries';

const t = messages.popLabelHistory;

const isLabelType = (code: string): code is LabelType =>
  (LABEL_TYPES as readonly string[]).includes(code);

export const labelTypeText = (code: string): string => (isLabelType(code) ? t.types[code] : code);

const aliasOf = (row: DocumentIssue): string | null =>
  row.label && 'aliasName' in row.label ? (row.label.aliasName ?? null) : null;

export const nameOf = (row: DocumentIssue): { code: string; name: string } =>
  row.itemName == null
    ? {
        code: aliasOf(row) === null ? '' : row.target.displayName,
        name: aliasOf(row) ?? row.target.displayName,
      }
    : { code: row.itemCode ?? '', name: row.itemName };
