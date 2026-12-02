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
import { renditionShell } from '../../patterns/pop-print';
import { runRequest, toApiError } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import { buildProductionLotLabel } from '../production-result/label-tspl';
import {
  directLotKeys,
  needsReissueReason,
  toMaterialLabelLot,
  type DirectRegistrationLot,
} from './direct-lots';

/**
 * 직접 등록 LOT 라벨 찍기(omf-all-around#376) — 분할 LOT 라벨(P-01-02 `goods-issue-qr/split-print`)과 같은 네 걸음:
 * 발행 기록 → 라벨 짜기 → 셸 인쇄 → 결과 보고.
 *
 * ⭐ 라벨 종류는 서버가 준 `documentTypeCode` 를 따른다.
 *    - `MATERIAL_LOT_LABEL`(자재): 자재 LOT 라벨 그대로(`patterns/material-lot-label-print`).
 *    - `PRODUCTION_LOT_LABEL`(생산·반제품): 생산 LOT 라벨 — POP 이 80 × 30 mm 로 직접 짠다
 *      (`production-result/label-tspl` · P-02-04 · P-04-08 과 같은 길). W/O 가 없어 `-` 를 싣는다.
 * ⛔ 인쇄에 실패해도 발행 기록을 되돌리지 않는다 — 실패로 보고하면 서버가 미출력으로 되돌려 보인다.
 */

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
  /** 재발행 사유 — 발행 기록이 있는 LOT 에만 싣는다. */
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

/**
 * 고른 LOT 을 한 장씩 차례로 찍는다. 한 번에 하나만 돌고, 사번을 모르면 아무것도 부르지 않는다.
 * 프린터가 서거나 발행 권한이 없으면 남은 장을 보내지 않는다.
 */
export const useDirectLabelPrint = (workerNo: string | null): DirectPrintHandle => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const running = useRef(false);
  const [isRunning, setIsRunning] = useState(false);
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

/** 생산 LOT 라벨 발행 기록(`PRODUCTION_LOT_LABEL` · 대상 `LOT`) — 생산 실적 화면과 같은 본문. */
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

const drawProductionLotLabel = (lot: DirectRegistrationLot, issue: IssueView): Uint8Array =>
  new TextEncoder().encode(
    buildProductionLotLabel({
      itemCode: lot.item.itemCode,
      lotNo: issue.lotNo ?? lot.lotNo,
      qty: lot.qty,
      uomCode: lot.uomCode,
      issueSeq: issue.issueSeq,
      /* 직접 등록은 작업지시를 거치지 않는다 — 생산 LOT 라벨 화면과 같은 자리 표시. */
      workOrderNo: '-',
      /* 반제품은 첫 줄이 `WIP LOT` — 공정 순번은 이 목록에 없다. */
      wip: lot.lotTypeCode === 'WIP' ? { operationSeq: null } : null,
    }),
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

  const bytes = isMaterial
    ? drawMaterialLotLabel({ lot: toMaterialLabelLot(lot), issue })
    : drawProductionLotLabel(lot, issue);
  const failureReason = await printMaterialLotLabel(
    renditionShell(),
    bytes,
    `lot-${String(issue.documentIssueLogId)}`,
    options.shellPrinterName,
  );

  try {
    await reportMaterialLotLabelPrint(client, issue.documentIssueLogId, failureReason, workerNo);
  } catch (error) {
    // 결과 보고만 실패했다 — 종이가 나왔으면 「나오지 않았다」고 말하지 않는다. 실패는 남겨 둔다(빈 catch 금지).
    console.warn(
      `[pop-direct-lot-label] 발행 ${String(issue.documentIssueLogId)} 의 인쇄 결과 보고에 실패했습니다`,
      error,
    );
  }

  return failureReason === null
    ? { lotId: lot.lotId, outcome: 'printed', message: null }
    : { lotId: lot.lotId, outcome: 'printFailed', message: failureReason };
};
