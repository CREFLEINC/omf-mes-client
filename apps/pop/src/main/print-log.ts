
import { appendFileSync, statSync, writeFileSync } from 'node:fs';

export const PRINT_LOG_MAX_BYTES = 1024 * 1024;

export function appendPrintLog(
  path: string,
  line: string,
  max: number = PRINT_LOG_MAX_BYTES,
): void {
  let size = 0;

  try {
    size = statSync(path).size;
  } catch {
  }

  if (size >= max) writeFileSync(path, line);
  else appendFileSync(path, line);
}

export interface LoggedPrinter {
  name: string;
  displayName?: string;
  isDefault?: boolean;
}

export interface PrintLogEntry {
  at: string;
  label: string;
  available: readonly LoggedPrinter[];
  deviceName: string | null;
  preferred: string | undefined;
  reason: string;
}

const describe = (printer: LoggedPrinter): string => {
  const shown =
    printer.displayName === undefined || printer.displayName === printer.name
      ? printer.name
      : `${printer.name} (보이는이름=${printer.displayName})`;

  return printer.isDefault === true ? `${shown} [기본]` : shown;
};

export function formatPrintLog(entry: PrintLogEntry): string {
  const printers =
    entry.available.length === 0 ? '(없음)' : entry.available.map(describe).join(' | ');
  const chosen = entry.deviceName ?? '(못 고름)';
  const preferred =
    entry.preferred === undefined || entry.preferred === '' ? '(없음)' : entry.preferred;

  return `${entry.at}\t${entry.label}\t지정값=${preferred}\t고른 프린터=${chosen}\t단말 프린터=${printers}\t사유=${entry.reason}\n`;
}

export function reasonOf(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== '') return error.message;

  return String(error);
}
