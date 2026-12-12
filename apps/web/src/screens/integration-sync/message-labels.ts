import { messages } from '@omf-mes/i18n';

import type { IntegrationMessageRow } from './types';

const labels = messages.integrationSync.labels;

const lookup = (table: Readonly<Record<string, string>>, code: string): string =>
  table[code] ?? code;

export const directionName = (code: string): string => lookup(labels.directions, code);

export const statusName = (code: string): string => lookup(labels.statuses, code);

export const interfaceName = (code: string): string => lookup(labels.interfaces, code);

export const documentNoOf = (row: Pick<IntegrationMessageRow, 'messageKey' | 'interfaceCode'>) => {
  const prefix = `${row.interfaceCode}:`;

  return row.messageKey.startsWith(prefix) ? row.messageKey.slice(prefix.length) : row.messageKey;
};

export const messageTitleOf = (row: Pick<IntegrationMessageRow, 'messageKey' | 'interfaceCode'>) =>
  `${interfaceName(row.interfaceCode)} ${documentNoOf(row)}`;
