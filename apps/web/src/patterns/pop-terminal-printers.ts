import type { components } from '@omf-mes/api-client';

type Printer = components['schemas']['Printer'];

interface PrinterShell {
  list: () => Promise<{
    printers: { name: string; displayName?: string }[];
    target: string | null;
  }>;
  capabilities?: () => Promise<{ raw: boolean; selectable?: boolean }>;
  setDefault?: (name: string) => Promise<{ applied: boolean }>;
}

interface ShellCarrier {
  pop?: { printers?: PrinterShell };
}

export const printerShell = (): PrinterShell | null => {
  if (typeof window === 'undefined') return null;

  const carrier = window as unknown as ShellCarrier;

  return carrier.pop?.printers ?? null;
};

export const terminalPrinters = async (): Promise<Printer[] | null> => {
  const shell = printerShell();

  if (shell === null) return null;

  const { printers, target } = await shell.list();

  return printers.map(({ name, displayName }) => ({
    printerName: name,
    displayName: displayName === undefined || displayName === '' ? name : displayName,
    status: 'READY' as const,
    statusMessage:
      target === null ? '이 단말에 등록됨 — 기본 프린터로 나갑니다' : '이 프린터로 나갑니다',
    isDefault: target !== null && name === target,
  }));
};

export const shellPrintsRaw = async (): Promise<boolean> => {
  const shell = printerShell();

  if (shell?.capabilities === undefined) return false;

  try {
    const { raw } = await shell.capabilities();

    return raw;
  } catch {
    return false;
  }
};

export const shellSelectsPrinter = async (): Promise<boolean> => {
  const shell = printerShell();

  if (shell?.capabilities === undefined) return false;

  try {
    const { selectable } = await shell.capabilities();

    return selectable === true;
  } catch {
    return false;
  }
};
