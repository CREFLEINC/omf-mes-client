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
import { lotTargetsOf } from '../production-result/lot-label-targets';
import { workHistoryKeys } from './queries';

type Client = ApiClient['client'];

/** 다시 찍을 생산 LOT 한 건 — 라벨에 실을 값 가운데 목록이 아는 것. 수량은 찍기 직전에 서버에서 다시 읽는다. */
export interface ReprintLot {
  lotId: number;
  lotNo: string;
  itemCode: string | undefined;
  /** 단위 코드 — LOT 을 다시 읽어 안 단위 ID 로 푼다. */
  uomCodeOf: (uomId: number | undefined) => string | null;
  /** 이미 한 번 이상 발행했는가 — 재발행이면 사유를 함께 보낸다. */
  isReissue: boolean;
}

export interface ReprintOptions {
  reissueReasonCode: string;
  /** 발행 기록에 남길 프린터 이름. */
  printerName: string | null;
  /** 셸에 넘길 프린터 — 셸이 고를 수 없으면 `null`(기본 프린터). */
  shellPrinterName: string | null;
}

export type ReprintOutcome =
  'printed' | 'printFailed' | 'issueFailed' | 'issueForbidden' | 'notSent';

export interface ReprintResult {
  lotId: number;
  outcome: ReprintOutcome;
  message: string | null;
}

/**
 * 생산 LOT 라벨 한 장 — 발행 기록 → 라벨 짜기 → 셸 인쇄 → 결과 보고. 생산 작업 화면(P-02-04)이 찍는 라벨과 같은 값을 싣는다:
 * 수량은 서버가 센 그 LOT 의 양품 누계, 반제품이면 공정 순번.
 *
 * ⛔ LOT 을 다시 읽지 못하면 발행하지 않는다 — 수량 없는 라벨이 발행 기록만 남기지 않게.
 */
export const reprintProductionLotLabel = async (
  client: Client,
  workerNo: string,
  lot: ReprintLot,
  options: ReprintOptions,
): Promise<ReprintResult> => {
  let source;
  let issue;

  try {
    const detail = await runRequest(() =>
      client.GET('/trace/lots/{lotId}', {
        params: { path: { lotId: lot.lotId }, query: { withProgress: true } },
      }),
    );

    source = {
      lotNo: detail.lot.lotNo,
      itemCode: lot.itemCode,
      producedAt: detail.lot.manufacturedAt,
      qty: appliedGoodQty(detail.lot),
      uomCode: lot.uomCodeOf(detail.lot.uomId),
      wip:
        detail.lot.lotTypeCode === 'WIP'
          ? { operationSeq: detail.lot.producedOperation?.operationSeq ?? null }
          : null,
    };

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

  const target = lotTargetsOf([issue], source)[0];
  const failureReason =
    target?.command === undefined
      ? '라벨을 만들지 못했습니다.'
      : await printMaterialLotLabel(
          renditionShell(),
          new TextEncoder().encode(target.command),
          `lot-${String(issue.documentIssueLogId)}`,
          options.shellPrinterName,
        );

  try {
    await reportMaterialLotLabelPrint(client, issue.documentIssueLogId, failureReason, workerNo);
  } catch (error) {
    // 결과 보고만 실패했다 — 종이가 나왔으면 「나오지 않았다」고 말하지 않는다. 실패는 남겨 둔다(빈 catch 금지).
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

/**
 * 고른 생산 LOT 라벨을 한 장씩 차례로 다시 찍는다. 인쇄가 실패하거나 발행이 막히면 거기서 멈추고 나머지는 보내지 않는다
 * (직접 등록 LOT 라벨과 같다 — 프린터가 멈췄는데 발행 기록만 쌓이지 않게).
 */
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
