import { createIdempotencyKey } from '@omf-mes/api-client';
import { useCallback, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { readLabelPaper } from '../../patterns/label/label-paper';
import type { LabelPaperSize } from '../../patterns/label/sheet';
import {
  fetchLabelRendition,
  resolveLabelRenditionFormat,
} from '../../patterns/pop-label-rendition';
import { renditionShell } from '../../patterns/pop-print';
import { ApiRequestError, runRequest } from '../../patterns/request';
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';

export interface PrintTarget {
  documentIssueLogId: number;
  label: string;
  command?: (paper: LabelPaperSize | null) => Uint8Array;
}

export type PrintPhase =
  | 'idle'
  | 'sending'
  | 'succeeded'
  | 'renditionFailed'
  | 'printFailed'
  | 'reportFailed'
  | 'shellUnavailable';

export interface PrintState {
  phase: PrintPhase;
  printed: number;
  reason: string | null;
}

const commandBytes = (bytes: Uint8Array): ArrayBuffer =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;

const reasonOf = (error: unknown): string =>
  error instanceof Error && error.message.trim() !== '' ? error.message : '인쇄 실패';

const isAlreadyReportedSucceeded = (error: unknown): boolean =>
  error instanceof ApiRequestError &&
  error.apiError.kind === 'stateLocked' &&
  error.apiError.errors.some((item) => item.field === 'outcome' && item.code === 'STATE_LOCKED');

const printerArgs = (name: string | null): [] | [string] => (name === null ? [] : [name]);

const IDLE: PrintState = { phase: 'idle', printed: 0, reason: null };

export interface LabelPrintRunner {
  state: PrintState;
  run: (targets: readonly PrintTarget[]) => Promise<void>;
  reprint: (targets: readonly PrintTarget[]) => Promise<void>;
  retryReport: () => Promise<void>;
  reset: () => void;
  isShellAvailable: boolean;
}

interface PendingSuccessReport {
  target: PrintTarget;
  remainingTargets: readonly PrintTarget[];
  printed: number;
}

export const useLabelPrintRunner = (
  workerNo: string | null,
  shellPrinterName: string | null = null,
): LabelPrintRunner => {
  const { client } = useApiClient();
  const shellPrinterRef = useRef(shellPrinterName);
  shellPrinterRef.current = shellPrinterName;
  const [state, setState] = useState<PrintState>(IDLE);
  useHoldWarehouse('running', state.phase === 'sending');
  const reportKeys = useRef(new Map<string, string>());
  const pendingSuccessReport = useRef<PendingSuccessReport | null>(null);
  const isExecuting = useRef(false);

  const executeOnce = useCallback(async (operation: () => Promise<void>): Promise<void> => {
    if (isExecuting.current) return;

    isExecuting.current = true;
    try {
      await operation();
    } finally {
      isExecuting.current = false;
    }
  }, []);

  const reportKeyFor = useCallback((issueId: number, failureReason: string | null): string => {
    const slot = `${String(issueId)}:${failureReason ?? 'SUCCEEDED'}`;
    const existing = reportKeys.current.get(slot);
    if (existing !== undefined) return existing;

    const key = createIdempotencyKey();
    reportKeys.current.set(slot, key);

    return key;
  }, []);

  const report = useCallback(
    async (target: PrintTarget, failureReason: string | null): Promise<void> => {
      if (workerNo === null) throw new Error('사번이 없어 인쇄 결과를 보고할 수 없습니다.');

      try {
        await runRequest(() =>
          client.POST('/app/document-issues/{documentIssueLogId}:report-print', {
            params: {
              path: { documentIssueLogId: target.documentIssueLogId },
              header: {
                'Idempotency-Key': reportKeyFor(target.documentIssueLogId, failureReason),
                'X-Worker-No': workerNo,
              },
            },
            body:
              failureReason === null
                ? { outcome: 'SUCCEEDED' }
                : { outcome: 'FAILED', failureReason },
          }),
        );
      } catch (error) {
        if (isAlreadyReportedSucceeded(error)) return;
        throw error;
      }
    },
    [client, reportKeyFor, workerNo],
  );

  const continueRun = useCallback(
    async (
      targets: readonly PrintTarget[],
      alreadyPrinted: number,
      shouldReport = true,
    ): Promise<void> => {
      if (targets.length === 0) {
        pendingSuccessReport.current = null;
        setState({ phase: 'succeeded', printed: alreadyPrinted, reason: null });
        return;
      }

      const shell = renditionShell();
      if (shell === null || workerNo === null) {
        setState({ phase: 'shellUnavailable', printed: alreadyPrinted, reason: null });
        return;
      }

      setState({ phase: 'sending', printed: alreadyPrinted, reason: null });
      let printed = alreadyPrinted;

      const format = await resolveLabelRenditionFormat();
      const paper = targets.some((target) => target.command !== undefined)
        ? await readLabelPaper(shellPrinterRef.current)
        : null;

      for (const [index, target] of targets.entries()) {
        let failureReason: string | null = null;
        let failurePhase: 'renditionFailed' | 'printFailed' | null = null;
        let rendition: ArrayBuffer | null = null;

        try {
          rendition =
            target.command === undefined
              ? await fetchLabelRendition(
                  client,
                  target.documentIssueLogId,
                  format,
                  'PRODUCTION_LOT_LABEL',
                )
              : commandBytes(target.command(paper));
        } catch (error) {
          failureReason = reasonOf(error);
          failurePhase = 'renditionFailed';
        }

        if (rendition !== null) {
          try {
            await shell.save(
              new Uint8Array(rendition),
              target.label,
              new Date().toISOString(),
              target.command === undefined ? format : 'tspl',
              ...printerArgs(shellPrinterRef.current),
            );
            printed += 1;
          } catch (error) {
            failureReason = reasonOf(error);
            failurePhase = 'printFailed';
          }
        }

        try {
          if (shouldReport) await report(target, failureReason);
        } catch (error) {
          if (failurePhase === null) {
            pendingSuccessReport.current = {
              target,
              remainingTargets: targets.slice(index + 1),
              printed,
            };
            setState({ phase: 'reportFailed', printed, reason: reasonOf(error) });
            return;
          }
        }

        if (failurePhase !== null) {
          setState({ phase: failurePhase, printed, reason: failureReason });
          return;
        }
      }

      pendingSuccessReport.current = null;
      setState({ phase: 'succeeded', printed, reason: null });
    },
    [client, report, workerNo],
  );

  const run = useCallback(
    async (targets: readonly PrintTarget[]): Promise<void> => {
      await executeOnce(async () => {
        pendingSuccessReport.current = null;
        await continueRun(targets, 0);
      });
    },
    [continueRun, executeOnce],
  );

  const reprint = useCallback(
    async (targets: readonly PrintTarget[]): Promise<void> => {
      await executeOnce(async () => {
        pendingSuccessReport.current = null;
        await continueRun(targets, 0, false);
      });
    },
    [continueRun, executeOnce],
  );

  const retryReport = useCallback(async (): Promise<void> => {
    await executeOnce(async () => {
      const pending = pendingSuccessReport.current;
      if (pending === null) return;

      setState({ phase: 'sending', printed: pending.printed, reason: null });

      try {
        await report(pending.target, null);
      } catch (error) {
        setState({ phase: 'reportFailed', printed: pending.printed, reason: reasonOf(error) });
        return;
      }

      pendingSuccessReport.current = null;
      await continueRun(pending.remainingTargets, pending.printed);
    });
  }, [continueRun, executeOnce, report]);

  return {
    state,
    run,
    reprint,
    retryReport,
    reset: () => {
      pendingSuccessReport.current = null;
      setState(IDLE);
    },
    isShellAvailable: renditionShell() !== null,
  };
};
