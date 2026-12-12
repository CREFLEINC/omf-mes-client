import { terminalPrinterName } from '../../patterns/pop-printer-choice';
import { toHeadPrinter, type PrinterView } from './types';

export const PRINTER_STORAGE_KEY = 'omf-mes.pop-material-lot-label.printer';

export const storedPrinterName = (key: string = PRINTER_STORAGE_KEY): string | null => {
  try {
    const raw = globalThis.localStorage.getItem(key);

    return raw === null || raw.trim() === '' ? null : raw;
  } catch {
    return null;
  }
};

export const rememberPrinterName = (name: string, key: string = PRINTER_STORAGE_KEY): void => {
  try {
    globalThis.localStorage.setItem(key, name);
  } catch {
  }
};

export interface PrinterChoice {
  printer: PrinterView | null;
  missingStoredName: string | null;
}

export const choosePrinter = (
  printers: readonly PrinterView[],
  picked: string | null,
  stored: string | null,
): PrinterChoice => {
  const byName = (name: string | null) =>
    name === null ? undefined : printers.find((printer) => printer.printerName === name);
  const fallback = toHeadPrinter([...printers]);

  const chosen = byName(picked) ?? byName(terminalPrinterName()) ?? byName(stored);
  if (chosen !== undefined) return { printer: chosen, missingStoredName: null };

  return {
    printer: fallback,
    missingStoredName: stored !== null && printers.length > 0 ? stored : null,
  };
};
