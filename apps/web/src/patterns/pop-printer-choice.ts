import { useSyncExternalStore } from 'react';

const KEY_PREFIX = 'omf-mes.pop.terminal-printer.';

let terminalCode: string | null = null;
const unsavedChoices = new Map<string, string>();
const listeners = new Set<() => void>();

export const terminalPrinterKey = (code: string): string => `${KEY_PREFIX}${code}`;

export const setPrinterTerminal = (code: string | null): void => {
  terminalCode = code;
};

export const terminalPrinterName = (): string | null => {
  if (terminalCode === null) return null;

  const unsaved = unsavedChoices.get(terminalCode) ?? null;
  if (unsaved !== null) return unsaved;

  try {
    const raw = globalThis.localStorage.getItem(terminalPrinterKey(terminalCode));

    return raw === null || raw.trim() === '' ? null : raw;
  } catch {
    return null;
  }
};

export const chooseTerminalPrinter = (name: string): void => {
  if (terminalCode !== null) {
    try {
      globalThis.localStorage.setItem(terminalPrinterKey(terminalCode), name);
      unsavedChoices.delete(terminalCode);
    } catch {
      unsavedChoices.set(terminalCode, name);
    }
  }
  listeners.forEach((listener) => {
    listener();
  });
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
