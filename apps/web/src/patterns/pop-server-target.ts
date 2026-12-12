export interface ServerTargetState {
  target: string;
  source: 'saved' | 'build';
  buildTarget: string;
  editable: boolean;
}

export interface ServerTestResult {
  ok: boolean;
  status: number | null;
  elapsedMs: number;
  reason: string | null;
}

export interface ServerTargetShell {
  read: () => Promise<ServerTargetState>;
  test: (target: string) => Promise<ServerTestResult>;
  save: (target: string | null) => Promise<void>;
}

interface ShellCarrier {
  pop?: { serverTarget?: Partial<ServerTargetShell> };
}

export const serverTargetShell = (): ServerTargetShell | null => {
  const shell = (globalThis as unknown as ShellCarrier).pop?.serverTarget;

  return typeof shell?.read === 'function' &&
    typeof shell.test === 'function' &&
    typeof shell.save === 'function'
    ? (shell as ServerTargetShell)
    : null;
};

export const splitServerTarget = (target: string): { host: string; port: string } => {
  try {
    const url = new URL(target);
    return {
      host: url.hostname,
      port: url.port !== '' ? url.port : url.protocol === 'https:' ? '443' : '80',
    };
  } catch {
    return { host: '', port: '' };
  }
};

const OCTET = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/u;

export const isIpv4 = (value: string): boolean => {
  const parts = value.split('.');
  return parts.length === 4 && parts.every((part) => OCTET.test(part));
};

export const isPort = (value: string): boolean =>
  /^\d{1,5}$/u.test(value) && Number(value) >= 1 && Number(value) <= 65535;

export const serverTargetOf = (host: string, port: string): string =>
  port === '80' ? `http://${host}` : `http://${host}:${port}`;
