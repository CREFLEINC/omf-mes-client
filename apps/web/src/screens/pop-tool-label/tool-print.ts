import { createIdempotencyKey, isForbidden } from '@omf-mes/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import {
  printMaterialLotLabel,
  reportMaterialLotLabelPrint,
} from '../../patterns/material-lot-label-print';
import { renditionShell } from '../../patterns/pop-print';
import { runRequest, toApiError } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';
import { buildToolLabelBytes } from './label-tspl';
import {
  DOCUMENT_TYPE_CODE,
  TARGET_TYPE_CODE,
  needsReissueReason,
  toolLabelKeys,
  type ToolLabelRow,
} from './tool-labels';

export type ToolPrintOutcome =
  'printed' | 'printFailed' | 'issueFailed' | 'issueForbidden' | 'notSent';

export interface ToolPrintResult {
  moldId: number;
  outcome: ToolPrintOutcome;
  message: string | null;
}

export interface ToolPrintOptions {
  printerName: string | null;
  shellPrinterName: string | null;
  reissueReasonCode: string | null;
}

export interface ToolPrintHandle {
  run: (rows: readonly ToolLabelRow[], options: ToolPrintOptions) => Promise<ToolPrintResult[]>;
  isRunning: boolean;
  progress: { done: number; total: number } | null;
}

type Client = ReturnType<typeof useApiClient>['client'];

export const useToolLabelPrint = (workerNo: string | null): ToolPrintHandle => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const running = useRef(false);
  const [isRunning, setIsRunning] = useState(false);
  useHoldWarehouse('running', isRunning);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const run = useCallback(
    async (rows: readonly ToolLabelRow[], options: ToolPrintOptions) => {
      if (workerNo === null || rows.length === 0 || running.current) return [];

      running.current = true;
      setIsRunning(true);

      const results: ToolPrintResult[] = [];
      let halted = false;

      try {
        for (const [index, row] of rows.entries()) {
          setProgress({ done: index, total: rows.length });

          if (halted) {
            results.push({ moldId: row.moldId, outcome: 'notSent', message: null });
            continue;
          }

          const result = await printOne(client, workerNo, row, options);

          results.push(result);
          halted = result.outcome === 'printFailed' || result.outcome === 'issueForbidden';
        }
      } finally {
        running.current = false;
        setIsRunning(false);
        setProgress(null);
        await queryClient.invalidateQueries({ queryKey: toolLabelKeys.all });
      }

      return results;
    },
    [client, queryClient, workerNo],
  );

  return { run, isRunning, progress };
};

const createIssue = async (
  client: Client,
  row: ToolLabelRow,
  options: ToolPrintOptions,
  workerNo: string,
): Promise<{ documentIssueLogId: number; issueSeq: number }> => {
  const reissueReasonCode = needsReissueReason(row) ? options.reissueReasonCode : null;
  const data = await runRequest(() =>
    client.POST('/app/document-issues', {
      params: {
        header: { 'Idempotency-Key': createIdempotencyKey(), 'X-Worker-No': workerNo },
      },
      body: {
        documentTypeCode: DOCUMENT_TYPE_CODE,
        targets: [{ targetTypeCode: TARGET_TYPE_CODE, targetId: row.moldId }],
        ...(reissueReasonCode === null ? {} : { reissueReasonCode }),
        ...(options.printerName === null ? {} : { printerName: options.printerName }),
      },
    }),
  );
  const created = data.items[0];

  if (created === undefined) throw new Error('발행 기록이 비어 왔습니다.');

  return { documentIssueLogId: created.documentIssueLogId, issueSeq: created.issueSeq };
};

const printOne = async (
  client: Client,
  workerNo: string,
  row: ToolLabelRow,
  options: ToolPrintOptions,
): Promise<ToolPrintResult> => {
  let issue: { documentIssueLogId: number; issueSeq: number };

  try {
    issue = await createIssue(client, row, options, workerNo);
  } catch (cause) {
    const error = toApiError(cause);

    return {
      moldId: row.moldId,
      outcome: isForbidden(error) ? 'issueForbidden' : 'issueFailed',
      message: serverReasonOf(error),
    };
  }

  const failureReason = await printMaterialLotLabel(
    renditionShell(),
    (paper) =>
      buildToolLabelBytes(
        {
          toolCode: row.toolCode,
          toolName: row.toolName,
          toolTypeName: row.toolTypeName,
          issueSeq: issue.issueSeq,
        },
        paper,
      ),
    `${DOCUMENT_TYPE_CODE}-${String(row.moldId)}-${String(issue.issueSeq)}`,
    options.shellPrinterName,
  );

  try {
    await reportMaterialLotLabelPrint(client, issue.documentIssueLogId, failureReason, workerNo);
  } catch (error) {
    console.warn(
      `[pop-tool-label] 발행 ${String(issue.documentIssueLogId)} 의 인쇄 결과 보고에 실패했습니다`,
      error,
    );
  }

  return failureReason === null
    ? { moldId: row.moldId, outcome: 'printed', message: null }
    : { moldId: row.moldId, outcome: 'printFailed', message: failureReason };
};
