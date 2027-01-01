import { createIdempotencyKey, isForbidden, type ApiClient } from '@omf-mes/api-client';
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
import { appliedGoodQty } from '../production-result/flow-state';
import { lotTargetsOf, type LotLabelSource } from '../production-result/lot-label-targets';
import { workHistoryKeys } from './queries';

type Client = ApiClient['client'];

export interface ReprintLot {
  lotId: number;
  lotNo: string;
  itemCode: string | undefined;
  itemName: string | null;
  uomCodeOf: (uomId: number | undefined) => string | null;
  isReissue: boolean;
}

export interface ReprintOptions {
  reissueReasonCode: string;
  printerName: string | null;
  shellPrinterName: string | null;
}

export type ReprintOutcome =
  'printed' | 'printFailed' | 'issueFailed' | 'issueForbidden' | 'notSent';

export interface ReprintResult {
  lotId: number;
  outcome: ReprintOutcome;
  message: string | null;
}

export const productionLabelSourceOf = async (
  client: Client,
  lot: Omit<ReprintLot, 'isReissue'>,
): Promise<LotLabelSource> => {
  const detail = await runRequest(() =>
    client.GET('/trace/lots/{lotId}', {
      params: { path: { lotId: lot.lotId }, query: { withProgress: true } },
    }),
  );

  return {
    lotNo: detail.lot.lotNo,
    itemCode: lot.itemCode,
    itemName: lot.itemName,
    producedAt: detail.lot.manufacturedAt,
    qty: appliedGoodQty(detail.lot),
    uomCode: lot.uomCodeOf(detail.lot.uomId),
    wip:
      detail.lot.lotTypeCode === 'WIP'
        ? { operationSeq: detail.lot.producedOperation?.operationSeq ?? null }
        : null,
  };
};

export const reprintProductionLotLabel = async (
  client: Client,
  workerNo: string,
  lot: ReprintLot,
  options: ReprintOptions,
): Promise<ReprintResult> => {
  let source;
  let issue;

  try {
    source = await productionLabelSourceOf(client, lot);

    const created = await runRequest(() =>
      client.POST('/app/document-issues', {
        params: {
          header: { 'Idempotency-Key': createIdempotencyKey(), 'X-Worker-No': workerNo },
        },
        body: {
          documentTypeCode: 'PRODUCTION_LOT_LABEL',
          targets: [{ targetTypeCode: 'LOT', targetId: lot.lotId, lotId: lot.lotId }],
          ...(lot.isReissue ? { reissueReasonCode: options.reissueReasonCode } : {}),
          ...(options.printerName === null ? {} : { printerName: options.printerName }),
        },
      }),
    );

    issue = created.items[0];
    if (issue === undefined) throw new Error('발행 기록이 비어 왔습니다.');
  } catch (cause) {
    const error = toApiError(cause);

    return {
      lotId: lot.lotId,
      outcome: isForbidden(error) ? 'issueForbidden' : 'issueFailed',
      message: serverReasonOf(error),
    };
  }

  const command = lotTargetsOf([issue], source)[0]?.command;
  const failureReason =
    command === undefined
      ? '라벨을 만들지 못했습니다.'
      : await printMaterialLotLabel(
          renditionShell(),
          command,
          `lot-${String(issue.documentIssueLogId)}`,
          options.shellPrinterName,
        );

  try {
    await reportMaterialLotLabelPrint(client, issue.documentIssueLogId, failureReason, workerNo);
  } catch (error) {
    console.warn(
      `[pop-work-history] 발행 ${String(issue.documentIssueLogId)} 의 인쇄 결과 보고에 실패했습니다`,
      error,
    );
  }

  return failureReason === null
    ? { lotId: lot.lotId, outcome: 'printed', message: null }
    : { lotId: lot.lotId, outcome: 'printFailed', message: failureReason };
};

export interface LotReprint {
  run: (lots: readonly ReprintLot[], options: ReprintOptions) => Promise<ReprintResult[]>;
  isRunning: boolean;
  progress: { done: number; total: number } | null;
}

export const useLotReprint = (workerNo: string | null): LotReprint => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const running = useRef(false);
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const run = useCallback(
    async (lots: readonly ReprintLot[], options: ReprintOptions): Promise<ReprintResult[]> => {
      if (workerNo === null || running.current || lots.length === 0) return [];

      running.current = true;
      setIsRunning(true);

      const results: ReprintResult[] = [];
      let halted = false;

      try {
        for (const [index, lot] of lots.entries()) {
          setProgress({ done: index, total: lots.length });

          if (halted) {
            results.push({ lotId: lot.lotId, outcome: 'notSent', message: null });
            continue;
          }

          const result = await reprintProductionLotLabel(client, workerNo, lot, options);

          results.push(result);
          halted = result.outcome !== 'printed';
        }
      } finally {
        running.current = false;
        setIsRunning(false);
        setProgress(null);
        await queryClient.invalidateQueries({
          queryKey: [...workHistoryKeys.all, 'issue-summary'],
        });
      }

      return results;
    },
    [client, queryClient, workerNo],
  );

  return { run, isRunning, progress };
};
