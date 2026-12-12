import type { LoggedPrinter } from './print-log';
import type { Rendition, RenditionFormat, SilentPrinter } from './print';
import { type RawPrinter, RawPrinterUnavailableError } from './raw-print';

export interface AvailablePrinter {
  name: string;
  displayName?: string;
}

export type PrinterChoice =
  { kind: 'named'; deviceName: string } | { kind: 'systemDefault' } | { kind: 'none' };

export function selectPrinter(
  printers: readonly AvailablePrinter[],
  preferred?: string,
): PrinterChoice {
  const wanted = preferred?.trim();

  if (wanted !== undefined && wanted !== '') {
    const matched = printers.find(
      (printer) => printer.name === wanted || printer.displayName === wanted,
    );

    return matched === undefined ? { kind: 'none' } : { kind: 'named', deviceName: matched.name };
  }

  return printers.length === 0 ? { kind: 'none' } : { kind: 'systemDefault' };
}

export const requestedPrinterName = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const name = value.trim();

  return name === '' ? undefined : name;
};

export interface TerminalPrinterInput {
  printers: readonly AvailablePrinter[];
  preferred?: string;
  requested?: string;
  defaultName: string | null;
}

export const resolveTerminalPrinter = ({
  printers,
  preferred,
  requested,
  defaultName,
}: TerminalPrinterInput): { choice: PrinterChoice; available: LoggedPrinter[] } => {
  const available = printers.map(({ name, displayName }) => ({ name, displayName }));
  const chosen = selectPrinter(printers, requested ?? preferred);

  if (chosen.kind !== 'systemDefault') return { choice: chosen, available };

  if (defaultName === null) return { choice: chosen, available };

  const matched = printers.find(
    (printer) => printer.name === defaultName || printer.displayName === defaultName,
  );

  return {
    choice: { kind: 'named', deviceName: matched?.name ?? defaultName },
    available,
  };
};

export interface StagedRendition {
  path: string;
  url: string;
  filePath: string;
}

export interface FilePrinter {
  print(job: { imagePath: string; deviceName?: string; jobName: string }): Promise<void>;
}

const IMAGE_FORMATS: readonly RenditionFormat[] = ['png'];

const COMMAND_FORMATS: readonly RenditionFormat[] = ['tspl'];

export interface PrintPage {
  load(url: string): Promise<void>;
  print(deviceName: string | undefined, jobName: string): Promise<void>;
  close(): void;
}

export interface SilentPrintDeps {
  openPage: () => PrintPage;
  printFile?: FilePrinter;
  printRaw?: RawPrinter;
  stage: (bytes: Uint8Array, format: RenditionFormat) => Promise<StagedRendition>;
  discard: (path: string) => Promise<void>;
  timeoutMs?: number;
}

export class PrintTimeoutError extends Error {
  constructor(step: string, ms: number) {
    super(`${step} — ${String(ms)}ms 안에 끝나지 않았다`);
    this.name = 'PrintTimeoutError';
  }
}

export const DEFAULT_PRINT_TIMEOUT_MS = 30_000;

const withLimit = async <T>(task: Promise<T>, ms: number, step: string): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      task,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new PrintTimeoutError(step, ms)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
};

export function createSilentPrinter(deps: SilentPrintDeps): SilentPrinter {
  return {
    print: async (deviceName, rendition) => {
      const limit = deps.timeoutMs ?? DEFAULT_PRINT_TIMEOUT_MS;
      const staged = await deps.stage(rendition.bytes, rendition.format);

      if (COMMAND_FORMATS.includes(rendition.format)) {
        if (deps.printRaw === undefined) {
          await deps.discard(staged.path).catch(() => undefined);
          throw new RawPrinterUnavailableError();
        }

        try {
          await withLimit(
            deps.printRaw.print({
              dataPath: staged.filePath,
              jobName: rendition.label,
              deviceName,
            }),
            limit,
            '프린터가 응답하지 않는다',
          );
        } finally {
          await deps.discard(staged.path).catch(() => undefined);
        }

        return;
      }

      if (deps.printFile !== undefined && IMAGE_FORMATS.includes(rendition.format)) {
        try {
          await withLimit(
            deps.printFile.print({
              imagePath: staged.filePath,
              deviceName,
              jobName: rendition.label,
            }),
            limit,
            '프린터가 응답하지 않는다',
          );
        } finally {
          await deps.discard(staged.path).catch(() => undefined);
        }

        return;
      }
      let page: PrintPage | null = null;

      try {
        page = deps.openPage();
        await withLimit(page.load(staged.url), limit, '출력물을 띄우지 못했다');
        await withLimit(page.print(deviceName, rendition.label), limit, '프린터가 응답하지 않는다');
      } finally {
        page?.close();
        await deps.discard(staged.path).catch(() => undefined);
      }
    },
  };
}
