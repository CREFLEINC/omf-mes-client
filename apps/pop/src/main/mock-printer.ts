import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

import type { RawPrinter } from './raw-print';
import type { AvailablePrinter } from './silent-print';

export const MOCK_PRINTER_NAME = 'OMF-MOCK-LABEL';

export const MOCK_PRINTER_DISPLAY_NAME = '가상 라벨 프린터';

export const isMockPrinterEnabled = ({
  isDev,
  flag,
}: {
  isDev: boolean;
  flag: string | undefined;
}): boolean => {
  const value = flag?.trim() ?? '';

  return isDev && value !== '' && value !== '0';
};

export const mockPrinters = (): AvailablePrinter[] => [
  { name: MOCK_PRINTER_NAME, displayName: MOCK_PRINTER_DISPLAY_NAME },
];

export interface MockRawPrinterOptions {
  spoolDir: string;
  delayMs?: number;
  now?: () => Date;
}

const safeName = (value: string): string => value.replace(/[^\w.-]+/gu, '_').slice(0, 80);

export const createMockRawPrinter = ({
  spoolDir,
  delayMs = 400,
  now = () => new Date(),
}: MockRawPrinterOptions): RawPrinter => ({
  print: async ({ dataPath, jobName }) => {
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));

    mkdirSync(spoolDir, { recursive: true });
    const stamp = now().toISOString().replace(/[:.]/gu, '-');

    copyFileSync(dataPath, join(spoolDir, `${stamp}-${safeName(jobName)}.prn`));
  },
});
