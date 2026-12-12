
import type { LabelRenditionFormat } from './pop-label-rendition';

export type PopRenditionFormat = LabelRenditionFormat | 'pdf';

export interface RenditionShell {
  save: (
    bytes: Uint8Array,
    label: string,
    now: string,
    format: PopRenditionFormat,
    printerName?: string,
  ) => Promise<string>;
  keep?: (
    bytes: Uint8Array,
    label: string,
    now: string,
    format: PopRenditionFormat,
  ) => Promise<string>;
}

export interface PopShellApi {
  rendition: RenditionShell;
}

declare global {
  interface Window {
    pop?: PopShellApi;
  }
}

interface ShellCarrier {
  pop?: { rendition?: RenditionShell };
}

export const renditionShell = (): RenditionShell | null => {
  const shell = (globalThis as unknown as ShellCarrier).pop?.rendition;

  return typeof shell?.save === 'function' ? shell : null;
};

export const hasPrintBridge = (): boolean => renditionShell() !== null;

export type PrintAttempt =
  | { kind: 'printed' }
  | { kind: 'noBridge' }
  | { kind: 'failed'; reason: string };

const FAILURE_REASON_MAX_LENGTH = 500;

const reasonOf = (cause: unknown): string => {
  const text = cause instanceof Error ? cause.message : String(cause);

  return text.slice(0, FAILURE_REASON_MAX_LENGTH);
};

export const sendToPrinter = async (
  bytes: Uint8Array,
  label: string,
  format: PopRenditionFormat,
): Promise<PrintAttempt> => {
  const shell = renditionShell();

  if (shell === null) return { kind: 'noBridge' };

  try {
    await shell.save(bytes, label, new Date().toISOString(), format);

    return { kind: 'printed' };
  } catch (cause) {
    return { kind: 'failed', reason: reasonOf(cause) };
  }
};

export const keepOnDevice = async (
  bytes: Uint8Array,
  label: string,
  format: PopRenditionFormat,
): Promise<void> => {
  const shell = renditionShell();

  if (shell?.keep === undefined) return;

  await shell.keep(bytes, label, new Date().toISOString(), format).catch(() => undefined);
};
