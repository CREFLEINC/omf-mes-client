/**
 * POP 셸의 서버 주소 통로(설정 탭 › 서버 연결 · 사용자 지시 2026-12-04). 모양은 셸 `apps/pop/src/main/server-target`
 * 이 정본이다. 브라우저 · 옛 설치본에는 통로가 없다 — 그때는 `null`.
 *
 * ⭐ 주소는 IP 와 포트로만 받는다(사용자 결정 2026-12-04) — 화면 키패드에 숫자와 「.」만 있다.
 */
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

/** 원점을 IP(호스트) · 포트 칸으로 나눈다. 포트가 없으면 규약 기본값(80 · 443). 읽지 못하면 빈 칸. */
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

/** 점으로 이은 0~255 숫자 네 개인가. */
export const isIpv4 = (value: string): boolean => {
  const parts = value.split('.');
  return parts.length === 4 && parts.every((part) => OCTET.test(part));
};

export const isPort = (value: string): boolean =>
  /^\d{1,5}$/u.test(value) && Number(value) >= 1 && Number(value) <= 65535;

/** IP · 포트 칸 → 원점. 80 은 적지 않는다(셸이 원점으로 다듬을 때도 같다). */
export const serverTargetOf = (host: string, port: string): string =>
  port === '80' ? `http://${host}` : `http://${host}:${port}`;
