export const SENT_DEFECTS_STORAGE_KEY = 'omf-mes.production-result.sent-defects';

const MAX_LOTS = 30;

export interface SentDefect {
  label: string;
  qty: string;
}

type Stored = Record<string, SentDefect[]>;

const readAll = (): Stored => {
  try {
    const raw = globalThis.localStorage.getItem(SENT_DEFECTS_STORAGE_KEY);
    if (raw === null) return {};
    const parsed: unknown = JSON.parse(raw);

    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Stored)
      : {};
  } catch {
    return {};
  }
};

const writeAll = (stored: Stored): void => {
  try {
    globalThis.localStorage.setItem(SENT_DEFECTS_STORAGE_KEY, JSON.stringify(stored));
  } catch {
  }
};

const isSentDefect = (value: unknown): value is SentDefect =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as SentDefect).label === 'string' &&
  typeof (value as SentDefect).qty === 'string';

export const storedSentDefects = (lotId: number): SentDefect[] | null => {
  const rows = readAll()[String(lotId)];

  return Array.isArray(rows) && rows.every(isSentDefect) ? rows : null;
};

export const rememberSentDefects = (lotId: number, rows: SentDefect[]): void => {
  const stored = readAll();
  stored[String(lotId)] = rows;
  const keys = Object.keys(stored);
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_LOTS))) delete stored[key];
  writeAll(stored);
};

export const forgetSentDefects = (lotId: number): void => {
  const stored = readAll();
  if (!(String(lotId) in stored)) return;
  delete stored[String(lotId)];
  writeAll(stored);
};
