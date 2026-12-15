import { messages } from '@omf-mes/i18n';

import type { IntegrationMessageRow } from './types';

const labels = messages.integrationSync.labels;

const lookup = (table: Readonly<Record<string, string>>, code: string): string =>
  table[code] ?? code;

export const directionName = (code: string): string => lookup(labels.directions, code);

export const statusName = (code: string): string => lookup(labels.statuses, code);

export const interfaceName = (code: string): string => lookup(labels.interfaces, code);

type DocumentNoSource = Pick<IntegrationMessageRow, 'messageKey' | 'interfaceCode' | 'documentNo'>;

export const documentNoOf = (row: DocumentNoSource) => {
  if (row.documentNo) return row.documentNo;
  const prefix = `${row.interfaceCode}:`;

  return row.messageKey.startsWith(prefix) ? row.messageKey.slice(prefix.length) : row.messageKey;
};

export const messageTitleOf = (row: DocumentNoSource) =>
  `${interfaceName(row.interfaceCode)} ${documentNoOf(row)}`;
