import { createIdempotencyKey, isForbidden, type AdjustedLotLabelIssue } from '@omf-mes/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { buildMaterialLotLabelBytes } from '../../patterns/label/material-sheet';
import type { LabelPaperSize } from '../../patterns/label/sheet';
import {
  materialLotLabelFieldsOf,
  printMaterialLotLabel,
  reportMaterialLotLabelPrint,
} from '../../patterns/material-lot-label-print';
import { renditionShell } from '../../patterns/pop-print';
import { popTabCountKeys } from '../../patterns/pop-work-counts';
import { runRequest, toApiError } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import { buildProductionLotLabel } from '../production-result/label-tspl';
import { adjustedLotKeys, toMaterialLabelLot, type AdjustedLotLabel } from './adjusted-lots';

/**
 * 수량 변경 라벨 찍기(omf-all-around#408) — 직접 등록 LOT 라벨(P-06-03)과 같은 네 걸음:
 * 발행 기록(`POST /inventory/adjusted-lot-labels/{lotId}:issue`) → 라벨 짜기 → 셸 인쇄 → 결과 보고.
 *
 * ⭐ 라벨 수량은 발행 응답의 `qty`(발행 순간의 창고 재고)다 — 목록을 띄운 사이 바뀌었으면 그 값으로 찍고 알린다.
 * ⭐ 라벨 양식은 지금 쓰는 자재 LOT 라벨 · 생산 LOT 라벨 그대로다. 자재 라벨의 패키징 줄은 뺀다.
 * ⛔ 인쇄에 실패해도 발행 기록을 되돌리지 않는다 — 실패로 보고하면 서버가 「출력 대기」로 되돌려 보인다.
 */

export type AdjustedPrintOutcome =
  'printed' | 'printFailed' | 'issueFailed' | 'issueForbidden' | 'noStock' | 'notSent';

export interface AdjustedPrintResult {
  lotId: number;
  lotNo: string;
  outcome: AdjustedPrintOutcome;
  message: string | null;
  /** 찍은 수량이 목록 수량과 다르면 찍은 수량. */
  changedQty: number | null;
}

export interface AdjustedPrintOptions {
  printerName: string | null;
  shellPrinterName: string | null;
  /** 출력 완료 LOT 을 다시 찍을 때만 사람이 고른 사유 — 출력 대기는 서버가 조정 사유로 남긴다. */
  reissueReasonCode: string | null;
}

export interface AdjustedPrintHandle {
  run: (
    lots: readonly AdjustedLotLabel[],
    options: AdjustedPrintOptions,
  ) => Promise<AdjustedPrintResult[]>;
  isRunning: boolean;
  progress: { done: number; total: number } | null;
}

type Client = ReturnType<typeof useApiClient>['client'];

/**
 * 라벨 한 장의 바이트 — 인쇄와 미리보기가 같은 함수를 쓴다(따로 짜면 본 것과 나온 것이 갈린다).
 * `paper` — 프린터에 걸린 라벨지(자재 LOT 라벨 100 × 100 · 100 × 50 판을 고른다). 생산 LOT 라벨은 늘 50 × 30 이다.
 * ⛔ 자재 LOT 라벨이 칸에 들지 않으면 던진다(`LabelOverflowError`).
 */
export const adjustedLabelBytes = (
  lot: AdjustedLotLabel,
  issueSeq: number,
  qty: number = lot.qty,
  lotNo: string = lot.lotNo,
  paper: LabelPaperSize | null = null,
): Uint8Array =>
  lot.documentTypeCode === 'MATERIAL_LOT_LABEL'
    ? buildMaterialLotLabelBytes(
        materialLotLabelFieldsOf(toMaterialLabelLot(lot, qty), issueSeq, lotNo),
        paper,
      )
    : new TextEncoder().encode(
        buildProductionLotLabel({
          itemCode: lot.item.itemCode,
          lotNo,
          qty,
          uomCode: lot.uomCode,
          issueSeq,
          wip: lot.lotTypeCode === 'WIP' ? { operationSeq: null } : null,
          /* 수량 변경 목록에는 생산일이 없다 — 날짜 자리를 비운다. */
          producedOn: null,
        }),
      );

/** 다음에 찍힐 회차 — 미리보기용. 실제 회차는 서버가 매긴다. */
export const nextIssueSeqOf = (lot: AdjustedLotLabel): number =>
  (lot.labelIssue?.lastIssueSeq ?? 0) + 1;

/**
 * 고른 LOT 을 한 장씩 차례로 찍는다. 한 번에 하나만 돌고, 사번을 모르면 아무것도 부르지 않는다.
 * 프린터가 서거나 발행 권한이 없으면 남은 장을 보내지 않는다.
 */
export const useAdjustedLabelPrint = (workerNo: string | null): AdjustedPrintHandle => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const running = useRef(false);
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const run = useCallback(
    async (lots: readonly AdjustedLotLabel[], options: AdjustedPrintOptions) => {
      if (workerNo === null || lots.length === 0 || running.current) return [];

      running.current = true;
      setIsRunning(true);

      const results: AdjustedPrintResult[] = [];
      let halted = false;

      try {
        for (const [index, lot] of lots.entries()) {
          setProgress({ done: index, total: lots.length });

          if (halted) {
            results.push({
              lotId: lot.lotId,
              lotNo: lot.lotNo,
              outcome: 'notSent',
              message: null,
              changedQty: null,
            });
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
        /* 화면 탭의 「출력 대기 N」도 바로 맞춘다 — 60초 주기를 기다리면 찍은 뒤에도 수가 남아 보인다. */
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: adjustedLotKeys.all }),
          queryClient.invalidateQueries({ queryKey: popTabCountKeys.all }),
        ]);
      }

      return results;
    },
    [client, queryClient, workerNo],
  );

  return { run, isRunning, progress };
};

const issueLabel = (
  client: Client,
  lot: AdjustedLotLabel,
  options: AdjustedPrintOptions,
  workerNo: string,
): Promise<AdjustedLotLabelIssue> =>
  runRequest(() =>
    client.POST('/inventory/adjusted-lot-labels/{lotId}:issue', {
      params: {
        path: { lotId: lot.lotId },
        header: { 'Idempotency-Key': createIdempotencyKey(), 'X-Worker-No': workerNo },
      },
      body: {
        ...(options.reissueReasonCode === null
          ? {}
          : { reissueReasonCode: options.reissueReasonCode }),
        ...(options.printerName === null ? {} : { printerName: options.printerName }),
      },
    }),
  );

const printOne = async (
  client: Client,
  workerNo: string,
  lot: AdjustedLotLabel,
  options: AdjustedPrintOptions,
): Promise<AdjustedPrintResult> => {
  const base = { lotId: lot.lotId, lotNo: lot.lotNo, changedQty: null };
  let issue: AdjustedLotLabelIssue;

  try {
    issue = await issueLabel(client, lot, options, workerNo);
  } catch (cause) {
    const error = toApiError(cause);
    /* 발행 순간 이 창고 재고가 0 — 서버가 내지 않았다(명세 「출력하려는 순간 수량이 0」). */
    const noStock =
      error.kind === 'stateLocked' && error.errors.some((item) => item.field === 'lotId');

    return {
      ...base,
      outcome: isForbidden(error) ? 'issueForbidden' : noStock ? 'noStock' : 'issueFailed',
      message: serverReasonOf(error),
    };
  }

  const failureReason = await printMaterialLotLabel(
    renditionShell(),
    (paper) => adjustedLabelBytes(lot, issue.issueSeq, issue.qty, issue.lotNo, paper),
    `lot-${String(issue.documentIssueLogId)}`,
    options.shellPrinterName,
  );

  try {
    await reportMaterialLotLabelPrint(client, issue.documentIssueLogId, failureReason, workerNo);
  } catch (error) {
    // 결과 보고만 실패했다 — 종이가 나왔으면 「나오지 않았다」고 말하지 않는다. 실패는 남겨 둔다(빈 catch 금지).
    console.warn(
      `[pop-adjusted-lot-label] 발행 ${String(issue.documentIssueLogId)} 의 인쇄 결과 보고에 실패했습니다`,
      error,
    );
  }

  const changedQty = issue.qty === lot.qty ? null : issue.qty;

  return failureReason === null
    ? { ...base, outcome: 'printed', message: null, changedQty }
    : { ...base, outcome: 'printFailed', message: failureReason, changedQty };
};
