import { messages } from '@omf-mes/i18n';

import { type StatusWords, statusWord } from '../../patterns/status-words';

const t = messages.erpProductionOrder;

export const displayOr = (value: string | null | undefined): string =>
  value === null || value === undefined || value.trim() === '' ? t.values.missing : value;

export const formatQty = (value: number): string => value.toLocaleString();

const REWORK_WORDS = { Y: 'Y', N: 'N' } as const satisfies StatusWords;

export const reworkLabel = (flag: string | undefined): string => {
  if (flag === undefined || flag.trim() === '') return t.values.missing;
  return statusWord(REWORK_WORDS, flag.trim().toUpperCase(), flag);
};
