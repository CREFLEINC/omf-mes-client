import { messages } from '@omf-mes/i18n';

const t = messages.erpProductionOrder;

export const displayOr = (value: string | null | undefined): string =>
  value === null || value === undefined || value.trim() === '' ? t.values.missing : value;

export const formatQty = (value: number): string => value.toLocaleString('ko-KR');

export const reworkLabel = (flag: string | undefined): string => {
  if (flag === undefined || flag.trim() === '') return t.values.missing;
  const normalized = flag.trim().toUpperCase();
  if (normalized === 'Y') return t.values.reworkYes;
  if (normalized === 'N') return t.values.reworkNo;
  return flag;
};
