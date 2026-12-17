import { useSyncExternalStore } from 'react';

import { printerShell } from './pop-terminal-printers';

const KEY_PREFIX = 'omf-mes.pop.terminal-printer.';
export const PC_PRINTER_KEY = 'omf-mes.pop.printer';

let terminalCode: string | null = null;
let unsavedChoice: string | null = null;
const listeners = new Set<() => void>();

export const terminalPrinterKey = (code: string): string => `${KEY_PREFIX}${code}`;

export const setPrinterTerminal = (code: string | null): void => {
  terminalCode = code;
};

const readKey = (key: string): string | null => {
  try {
    const raw = globalThis.localStorage.getItem(key);

    return raw === null || raw.trim() === '' ? null : raw;
  } catch {
    return null;
  }
};

export const terminalPrinterName = (): string | null =>
  unsavedChoice ??
  readKey(PC_PRINTER_KEY) ??
  (terminalCode === null ? null : readKey(terminalPrinterKey(terminalCode)));

export type OsDefaultResult = 'set' | 'unsupported' | 'failed';

const setOsDefaultPrinter = async (name: string): Promise<OsDefaultResult> => {
  const setDefault = printerShell()?.setDefault;

  if (setDefault === undefined) return 'unsupported';

  try {
    const { applied } = await setDefault(name);

    return applied ? 'set' : 'unsupported';
  } catch {
    return 'failed';
  }
};

export const chooseTerminalPrinter = (name: string): Promise<OsDefaultResult> => {
  try {
    globalThis.localStorage.setItem(PC_PRINTER_KEY, name);
    unsavedChoice = null;
  } catch {
    unsavedChoice = name;
  }
  listeners.forEach((listener) => {
    listener();
  });

  return setOsDefaultPrinter(name);
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  globalThis.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    globalThis.removeEventListener('storage', listener);
  };
};

export const useTerminalPrinterName = (): string | null =>
  useSyncExternalStore(subscribe, terminalPrinterName, terminalPrinterName);

export const preferPrinter = <T extends { printerName: string; isDefault: boolean }>(
  printers: readonly T[],
  chosen: string | null = terminalPrinterName(),
): T | null =>
  (chosen === null ? undefined : printers.find((printer) => printer.printerName === chosen)) ??
  printers.find((printer) => printer.isDefault) ??
  printers[0] ??
  null;
