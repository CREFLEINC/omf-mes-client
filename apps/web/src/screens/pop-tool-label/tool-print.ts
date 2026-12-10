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
import { buildToolLabelBytes } from './label-tspl';
import {
  DOCUMENT_TYPE_CODE,
  TARGET_TYPE_CODE,
  needsReissueReason,
  toolLabelKeys,
  type ToolLabelRow,
} from './tool-labels';

/**
 * 툴 QR 라벨 찍기 — 직접 등록 LOT 라벨(P-06-03 `direct-print`)과 같은 네 걸음:
 * 발행 기록 → 라벨 짜기 → 셸 인쇄 → 결과 보고.
 *
 * ⭐ 한 장씩 발행한다. 한 번에 보내면 한 트랜잭션이라 회차가 함께 오르는데, 중간에 프린터가 서면 종이가 안 나온
 *    툴까지 발행된 것으로 남는다. 한 장씩이면 프린터가 선 자리에서 멈추고 남은 툴은 발행 대기에 그대로 있다.
 * ⭐ 라벨은 POP 이 걸린 라벨지에 맞춰 짠다(`label-tspl`). 서버 렌디션은 툴 라벨을 그리지 않는다.
 * ⛔ 인쇄에 실패해도 발행 기록을 되돌리지 않는다 — 실패로 보고하면 그 툴은 발행 대기에 남는다(`labelStateOf`).
 */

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
  /** 재발행 사유 — 발행 기록이 있는 툴에만 싣는다. */
  reissueReasonCode: string | null;
}

export interface ToolPrintHandle {
  run: (rows: readonly ToolLabelRow[], options: ToolPrintOptions) => Promise<ToolPrintResult[]>;
  isRunning: boolean;
  progress: { done: number; total: number } | null;
}

type Client = ReturnType<typeof useApiClient>['client'];

/**
 * 고른 툴을 한 장씩 차례로 찍는다. 한 번에 하나만 돌고, 사번을 모르면 아무것도 부르지 않는다.
 * 프린터가 서거나 발행 권한이 없으면 남은 장을 보내지 않는다.
 */
export const useToolLabelPrint = (workerNo: string | null): ToolPrintHandle => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const running = useRef(false);
  const [isRunning, setIsRunning] = useState(false);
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

  /* ⛔ 비어 온 것을 성공으로 삼지 않는다 — 인쇄할 회차가 없다. */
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
    // 결과 보고만 실패했다 — 종이가 나왔으면 「나오지 않았다」고 말하지 않는다. 실패는 남겨 둔다(빈 catch 금지).
    console.warn(
      `[pop-tool-label] 발행 ${String(issue.documentIssueLogId)} 의 인쇄 결과 보고에 실패했습니다`,
      error,
    );
  }

  return failureReason === null
    ? { moldId: row.moldId, outcome: 'printed', message: null }
    : { moldId: row.moldId, outcome: 'printFailed', message: failureReason };
};
