import { createIdempotencyKey, isForbidden } from '@omf-mes/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import {
  createMaterialLotLabelIssue,
  drawMaterialLotLabel,
  printMaterialLotLabel,
  reportMaterialLotLabelPrint,
  toIssueView,
  type IssueView,
} from '../../patterns/material-lot-label-print';
import type { LabelPaperSize } from '../../patterns/label/sheet';
import { renditionShell } from '../../patterns/pop-print';
import { runRequest, toApiError } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';
import { buildProductionLotLabel } from '../production-result/label-tspl';
import {
  directLotKeys,
  needsReissueReason,
  toMaterialLabelLot,
  type DirectRegistrationLot,
} from './direct-lots';

export type DirectPrintOutcome =
  'printed' | 'printFailed' | 'issueFailed' | 'issueForbidden' | 'notSent';

export interface DirectPrintResult {
  lotId: number;
  outcome: DirectPrintOutcome;
  message: string | null;
}

export interface DirectPrintOptions {
  printerName: string | null;
  shellPrinterName: string | null;
  reissueReasonCode: string | null;
}

export interface DirectPrintHandle {
  run: (
    lots: readonly DirectRegistrationLot[],
    options: DirectPrintOptions,
  ) => Promise<DirectPrintResult[]>;
  isRunning: boolean;
  progress: { done: number; total: number } | null;
}

type Client = ReturnType<typeof useApiClient>['client'];

export const useDirectLabelPrint = (workerNo: string | null): DirectPrintHandle => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const running = useRef(false);
  const [isRunning, setIsRunning] = useState(false);
  useHoldWarehouse('running', isRunning);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const run = useCallback(
    async (lots: readonly DirectRegistrationLot[], options: DirectPrintOptions) => {
      if (workerNo === null || lots.length === 0 || running.current) return [];

      running.current = true;
      setIsRunning(true);

      const results: DirectPrintResult[] = [];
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
        await queryClient.invalidateQueries({ queryKey: directLotKeys.all });
      }

      return results;
    },
    [client, queryClient, workerNo],
  );

  return { run, isRunning, progress };
};

const createProductionLotLabelIssue = async (
  client: Client,
  lot: DirectRegistrationLot,
  options: DirectPrintOptions,
  workerNo: string,
): Promise<IssueView> => {
  const reissueReasonCode = needsReissueReason(lot) ? options.reissueReasonCode : null;
  const data = await runRequest(() =>
    client.POST('/app/document-issues', {
      params: {
        header: { 'Idempotency-Key': createIdempotencyKey(), 'X-Worker-No': workerNo },
      },
      body: {
        documentTypeCode: 'PRODUCTION_LOT_LABEL',
        targets: [{ targetTypeCode: 'LOT', targetId: lot.lotId, lotId: lot.lotId }],
        ...(reissueReasonCode === null ? {} : { reissueReasonCode }),
        ...(options.printerName === null ? {} : { printerName: options.printerName }),
      },
    }),
  );
  const created = data.items[0];

  if (created === undefined) throw new Error('발행 기록이 비어 왔습니다.');

  return toIssueView(created);
};

const drawProductionLotLabel = (
  lot: DirectRegistrationLot,
  issue: IssueView,
  paper: LabelPaperSize | null,
): Uint8Array =>
  buildProductionLotLabel(
    {
      itemCode: lot.item.itemCode,
      itemName: lot.item.itemName,
      lotNo: issue.lotNo ?? lot.lotNo,
      qty: lot.qty,
      uomCode: lot.uomCode,
      issueSeq: issue.issueSeq,
      producedOn: null,
      wip: lot.lotTypeCode === 'WIP' ? { operationSeq: null } : null,
    },
    paper,
  );

const printOne = async (
  client: Client,
  workerNo: string,
  lot: DirectRegistrationLot,
  options: DirectPrintOptions,
): Promise<DirectPrintResult> => {
  const isMaterial = lot.documentTypeCode === 'MATERIAL_LOT_LABEL';
  let issue: IssueView;

  try {
    issue = isMaterial
      ? await createMaterialLotLabelIssue(
          client,
          {
            lotId: lot.lotId,
            printerName: options.printerName,
            reissueReasonCode: needsReissueReason(lot) ? options.reissueReasonCode : null,
          },
          workerNo,
          createIdempotencyKey(),
        )
      : await createProductionLotLabelIssue(client, lot, options, workerNo);
  } catch (cause) {
    const error = toApiError(cause);

    return {
      lotId: lot.lotId,
      outcome: isForbidden(error) ? 'issueForbidden' : 'issueFailed',
      message: serverReasonOf(error),
    };
  }

  const failureReason = await printMaterialLotLabel(
    renditionShell(),
    isMaterial
      ? (paper) => drawMaterialLotLabel({ lot: toMaterialLabelLot(lot), issue }, paper)
      : (paper) => drawProductionLotLabel(lot, issue, paper),
    `lot-${String(issue.documentIssueLogId)}`,
    options.shellPrinterName,
  );

  try {
    await reportMaterialLotLabelPrint(client, issue.documentIssueLogId, failureReason, workerNo);
  } catch (error) {
    console.warn(
      `[pop-direct-lot-label] 발행 ${String(issue.documentIssueLogId)} 의 인쇄 결과 보고에 실패했습니다`,
      error,
    );
  }

  return failureReason === null
    ? { lotId: lot.lotId, outcome: 'printed', message: null }
    : { lotId: lot.lotId, outcome: 'printFailed', message: failureReason };
};
