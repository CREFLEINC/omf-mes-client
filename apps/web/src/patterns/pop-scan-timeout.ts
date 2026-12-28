import { messages } from '@omf-mes/i18n';

import { appendPopDiag } from './pop-request-diag';

export const SCAN_TIMEOUT_MS = 10_000;

export class ScanTimeoutError extends Error {
  constructor() {
    super('스캔 조회 시간이 지났습니다.');
    this.name = 'ScanTimeoutError';
  }
}

export const scanFailureText = (cause: unknown, fallback: string): string =>
  cause instanceof ScanTimeoutError ? messages.popUniform.scan.timedOut : fallback;

export const withinScanTimeout = async <T>(
  look: (signal: AbortSignal) => Promise<T>,
): Promise<T> => {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new ScanTimeoutError());
      controller.abort();
      appendPopDiag(`pop-scan-timeout ms=${String(SCAN_TIMEOUT_MS)}`, new Date());
    }, SCAN_TIMEOUT_MS);
  });

  try {
    return await Promise.race([look(controller.signal), expired]);
  } finally {
    clearTimeout(timer);
  }
};
