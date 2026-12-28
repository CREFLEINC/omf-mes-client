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
import { EQUIPMENT_SHEET_WORDING, TOOL_SHEET_WORDING } from '../../patterns/label/tool-sheet';
import { buildToolLabelBytes } from './label-tspl';
import {
  DOCUMENT_TYPE_OF,
  needsReissueReason,
  toolLabelKeys,
  type ToolLabelRow,
} from './tool-labels';

export type ToolPrintOutcome =
  'printed' | 'printFailed' | 'issueFailed' | 'issueForbidden' | 'notSent';

export interface ToolPrintResult {
  id: number;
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
            results.push({ id: row.id, outcome: 'notSent', message: null });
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
        documentTypeCode: DOCUMENT_TYPE_OF[row.target],
        targets: [{ targetTypeCode: row.target, targetId: row.id }],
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
      id: row.id,
      outcome: isForbidden(error) ? 'issueForbidden' : 'issueFailed',
      message: serverReasonOf(error),
    };
  }

  const failureReason = await printMaterialLotLabel(
    renditionShell(),
    (paper) =>
      buildToolLabelBytes(
        {
          toolCode: row.code,
          toolName: row.name,
          toolTypeName: row.typeName,
          issueSeq: issue.issueSeq,
        },
        paper,
        undefined,
        row.target === 'MOLD' ? TOOL_SHEET_WORDING : EQUIPMENT_SHEET_WORDING,
      ),
    `${DOCUMENT_TYPE_OF[row.target]}-${String(row.id)}-${String(issue.issueSeq)}`,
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
    ? { id: row.id, outcome: 'printed', message: null }
    : { id: row.id, outcome: 'printFailed', message: failureReason };
};
