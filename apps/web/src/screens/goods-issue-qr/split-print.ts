import { createIdempotencyKey, isForbidden } from '@omf-mes/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { buildIssueLabelBytes, buildRemainingLabelBytes } from '../../patterns/label/split-sheet';
import {
  createMaterialLotLabelIssue,
  drawMaterialLotLabel,
  printMaterialLotLabel,
  reportMaterialLotLabelPrint,
} from '../../patterns/material-lot-label-print';
import { renditionShell } from '../../patterns/pop-print';
import { toApiError } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import {
  needsReissueReason,
  splitLotKeys,
  toIssueFields,
  toLabelLot,
  toRemainingFields,
  usesIssueSheet,
  usesRemainingSheet,
  type SplitMaterialLot,
} from './split-lots';

export type SplitPrintOutcome =
  'printed' | 'printFailed' | 'issueFailed' | 'issueForbidden' | 'notSent';

export interface SplitPrintResult {
  lotId: number;
  outcome: SplitPrintOutcome;
  message: string | null;
  isRemainingSheet?: boolean;
}

export interface SplitPrintOptions {
  printerName: string | null;
  shellPrinterName: string | null;
  reissueReasonCode: string | null;
}

export interface SplitPrintHandle {
  run: (
    lots: readonly SplitMaterialLot[],
    options: SplitPrintOptions,
  ) => Promise<SplitPrintResult[]>;
  isRunning: boolean;
  progress: { done: number; total: number } | null;
}

export const useSplitLabelPrint = (workerNo: string | null): SplitPrintHandle => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const running = useRef(false);
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const run = useCallback(
    async (lots: readonly SplitMaterialLot[], options: SplitPrintOptions) => {
      if (workerNo === null || lots.length === 0 || running.current) return [];

      running.current = true;
      setIsRunning(true);

      const results: SplitPrintResult[] = [];
      let halted = false;

      try {
        for (const [index, lot] of lots.entries()) {
          setProgress({ done: index, total: lots.length });

          if (halted) {
            results.push({ lotId: lot.lotId, outcome: 'notSent', message: null });
            continue;
          }

          const result = await printOne(client, workerNo, lot, options);

          results.push(result);
          halted = result.outcome === 'printFailed' || result.outcome === 'issueForbidden';
        }
      } finally {
        running.current = false;
        setIsRunning(false);
        setProgress(null);
        await queryClient.invalidateQueries({ queryKey: splitLotKeys.all });
      }

      return results;
    },
    [client, queryClient, workerNo],
  );

  return { run, isRunning, progress };
};

type Client = ReturnType<typeof useApiClient>['client'];

const printOne = async (
  client: Client,
  workerNo: string,
  lot: SplitMaterialLot,
  options: SplitPrintOptions,
): Promise<SplitPrintResult> => {
  let issue;

  try {
    issue = await createMaterialLotLabelIssue(
      client,
      {
        lotId: lot.lotId,
        printerName: options.printerName,
        reissueReasonCode: needsReissueReason(lot) ? options.reissueReasonCode : null,
      },
      workerNo,
      createIdempotencyKey(),
    );
  } catch (cause) {
    const error = toApiError(cause);

    return {
      lotId: lot.lotId,
      outcome: isForbidden(error) ? 'issueForbidden' : 'issueFailed',
      message: serverReasonOf(error),
    };
  }

  let isRemainingSheet = false;
  const failureReason = await printMaterialLotLabel(
    renditionShell(),
    (paper) => {
      const lotNo = issue.lotNo ?? lot.lotNo;

      if (usesIssueSheet(lot, paper))
        return buildIssueLabelBytes(toIssueFields(lot, issue.issueSeq, lotNo), paper);
      if (!usesRemainingSheet(lot, paper))
        return drawMaterialLotLabel({ lot: toLabelLot(lot), issue }, paper);

      isRemainingSheet = true;

      return buildRemainingLabelBytes(toRemainingFields(lot, issue.issueSeq, lotNo), paper);
    },
    `lot-${String(issue.documentIssueLogId)}`,
    options.shellPrinterName,
  );

  try {
    await reportMaterialLotLabelPrint(client, issue.documentIssueLogId, failureReason, workerNo);
  } catch {}

  return failureReason === null
    ? {
        lotId: lot.lotId,
        outcome: 'printed',
        message: null,
        ...(isRemainingSheet ? { isRemainingSheet } : {}),
      }
    : { lotId: lot.lotId, outcome: 'printFailed', message: failureReason };
};
