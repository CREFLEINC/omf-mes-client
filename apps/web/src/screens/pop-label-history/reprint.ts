import { createIdempotencyKey, isForbidden, type ApiClient } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { readLabelPaper } from '../../patterns/label/label-paper';
import { LabelOverflowError } from '../../patterns/label/sheet';
import {
  createMaterialLotLabelIssue,
  drawMaterialLotLabel,
  printMaterialLotLabel,
  reportMaterialLotLabelPrint,
  type MaterialLotLabelLot,
} from '../../patterns/material-lot-label-print';
import { renditionShell, sendToPrinter } from '../../patterns/pop-print';
import type { PuToastTone } from '../../patterns/pop-uniform';
import { runRequest, toApiError } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import { buildLocationLabelBytes } from '../pop-location-label/label-tspl';
import {
  reprintProductionLotLabel,
  type ReprintOptions,
  type ReprintOutcome,
} from '../pop-work-history/reprint';
import { labelHistoryKeys, type DocumentIssue } from './queries';

type Client = ApiClient['client'];

const history = messages.popWorkHistory;

export interface LabelReprintResult {
  documentIssueLogId: number;
  outcome: ReprintOutcome;
  message: string | null;
}

/** 자재 LOT 라벨 면의 값 — 발행 기록 줄이 실어 준 것으로 채운다. 모자라면 `null`(다시 찍을 수 없다). */
const materialLotOf = (row: DocumentIssue): MaterialLotLabelLot | null => {
  const label = row.label;
  const lotQty = label?.lotQty ?? label?.labelQty;

  if (
    label === undefined ||
    lotQty === undefined ||
    label.uomCode === undefined ||
    (row.itemCode ?? null) === null ||
    (row.lotNo ?? null) === null
  ) {
    return null;
  }

  return {
    itemCode: row.itemCode ?? '',
    itemName: row.itemName ?? '',
    lotNo: row.lotNo ?? '',
    lotQty,
    ...(label.labelQty === undefined ? {} : { labelQty: label.labelQty }),
    uomCode: label.uomCode,
    supplierCode: label.supplierCode ?? null,
    supplierName: label.supplierName ?? null,
    package: label.package ?? null,
    supplierLotNo: label.supplierLotNo ?? null,
    createdAt: label.lotCreatedAt ?? null,
  };
};

const locationOf = (
  row: DocumentIssue,
): { warehouseCode: string; locationCode: string; aliasName: string | null } | null => {
  const label = row.label;

  if (label?.warehouseCode === undefined || label.locationCode === undefined) return null;

  return {
    warehouseCode: label.warehouseCode,
    locationCode: label.locationCode,
    aliasName: label.aliasName ?? null,
  };
};

/**
 * 이 줄을 이 화면에서 다시 찍을 수 있는가. 서버가 발행과 같은 규칙으로 본 `reprintable` 이 참인 줄만 —
 * 폐기 · 불량 LOT, 실적이 없는 생산 LOT, 지워진 위치는 고르지 못한다. 라벨 면의 값(`label`)은 그 줄에만 온다.
 *
 * ⚠ 단말의 라벨 공정 권한은 여기 들어 있지 않다 — 발행 때 403 으로 갈리고, 화면은 「권한 없음」으로 알린다.
 */
export const canReprintIssue = (row: DocumentIssue): boolean => {
  if (row.reprintable !== true) return false;

  switch (row.documentTypeCode) {
    case 'MATERIAL_LOT_LABEL':
      return (row.lotId ?? null) !== null && materialLotOf(row) !== null;
    case 'PRODUCTION_LOT_LABEL':
      return (row.lotId ?? null) !== null;
    case 'LOCATION_LABEL':
      return locationOf(row) !== null;
    default:
      return false;
  }
};

const failed = (row: DocumentIssue, cause: unknown): LabelReprintResult => {
  const error = toApiError(cause);

  return {
    documentIssueLogId: row.documentIssueLogId,
    outcome: isForbidden(error) ? 'issueForbidden' : 'issueFailed',
    message: serverReasonOf(error),
  };
};

const reportQuietly = async (
  client: Client,
  documentIssueLogId: number,
  failureReason: string | null,
  workerNo: string,
): Promise<void> => {
  try {
    await reportMaterialLotLabelPrint(client, documentIssueLogId, failureReason, workerNo);
  } catch (error) {
    // 결과 보고만 실패했다 — 종이가 나왔으면 「나오지 않았다」고 말하지 않는다. 실패는 남겨 둔다(빈 catch 금지).
    console.warn(
      `[pop-label-history] 발행 ${String(documentIssueLogId)} 의 인쇄 결과 보고에 실패했습니다`,
      error,
    );
  }
};

const done = (row: DocumentIssue, failureReason: string | null): LabelReprintResult =>
  failureReason === null
    ? { documentIssueLogId: row.documentIssueLogId, outcome: 'printed', message: null }
    : {
        documentIssueLogId: row.documentIssueLogId,
        outcome: 'printFailed',
        message: failureReason,
      };

/** 한 장을 찍은 결과 — 발행 기록 · 인쇄 중 어디서 멈췄는지와 그 사유. */
export interface ReprintStep {
  outcome: ReprintOutcome;
  message: string | null;
}

/**
 * 자재 LOT 라벨 한 장 — 자재 관리 LOT 라벨 화면의 재인쇄와 같은 네 걸음(발행 기록 → 라벨 짜기 → 셸 인쇄 → 결과 보고).
 * 라벨 발행 이력과 재고 조회(P-06-02)가 함께 쓴다.
 */
export const reprintMaterialLotLabel = async (
  client: Client,
  workerNo: string,
  lotId: number,
  lot: MaterialLotLabelLot,
  options: ReprintOptions,
): Promise<ReprintStep> => {
  let issue;

  try {
    issue = await createMaterialLotLabelIssue(
      client,
      {
        lotId,
        printerName: options.printerName,
        reissueReasonCode: options.reissueReasonCode,
      },
      workerNo,
      createIdempotencyKey(),
    );
  } catch (cause) {
    const error = toApiError(cause);

    return {
      outcome: isForbidden(error) ? 'issueForbidden' : 'issueFailed',
      message: serverReasonOf(error),
    };
  }

  const failureReason = await printMaterialLotLabel(
    renditionShell(),
    (paper) => drawMaterialLotLabel({ lot, issue }, paper),
    `lot-${String(issue.documentIssueLogId)}`,
    options.shellPrinterName,
  );

  await reportQuietly(client, issue.documentIssueLogId, failureReason, workerNo);

  return failureReason === null
    ? { outcome: 'printed', message: null }
    : { outcome: 'printFailed', message: failureReason };
};

/** 자재 LOT 라벨 — 발행 기록 줄이 실어 준 라벨 면 값으로 찍는다. */
const reprintMaterial = async (
  client: Client,
  workerNo: string,
  row: DocumentIssue,
  lot: MaterialLotLabelLot,
  options: ReprintOptions,
): Promise<LabelReprintResult> => ({
  documentIssueLogId: row.documentIssueLogId,
  ...(await reprintMaterialLotLabel(client, workerNo, row.lotId ?? 0, lot, options)),
});

/** 위치 라벨 — 창고 적재 위치 라벨 화면과 같은 판(걸린 라벨지 크기)으로 그린다. */
const reprintLocation = async (
  client: Client,
  workerNo: string,
  row: DocumentIssue,
  location: { warehouseCode: string; locationCode: string; aliasName: string | null },
  options: ReprintOptions,
): Promise<LabelReprintResult> => {
  let issue;

  try {
    const created = await runRequest(() =>
      client.POST('/app/document-issues', {
        params: {
          header: { 'Idempotency-Key': createIdempotencyKey(), 'X-Worker-No': workerNo },
        },
        body: {
          documentTypeCode: 'LOCATION_LABEL',
          targets: [{ targetTypeCode: 'LOCATION', targetId: row.target.targetId }],
          reissueReasonCode: options.reissueReasonCode,
          ...(options.printerName === null ? {} : { printerName: options.printerName }),
        },
      }),
    );

    issue = created.items[0];
    if (issue === undefined) throw new Error('발행 기록이 비어 왔습니다.');
  } catch (cause) {
    return failed(row, cause);
  }

  let failureReason: string | null;

  try {
    const bytes = buildLocationLabelBytes(
      { ...location, issueSeq: issue.issueSeq },
      await readLabelPaper(options.shellPrinterName),
    );
    const attempt = await sendToPrinter(
      bytes,
      `LOCATION_LABEL-${String(row.target.targetId)}-${String(issue.issueSeq)}`,
      'tspl',
    );

    failureReason =
      attempt.kind === 'printed'
        ? null
        : attempt.kind === 'failed'
          ? attempt.reason
          : '셸 인쇄 통로가 없는 단말에서 실행됐습니다.';
  } catch (cause) {
    /* ⛔ 칸에 들지 않는 라벨은 찍지 않는다 — 찍히지 않은 것으로 보고한다. */
    if (!(cause instanceof LabelOverflowError)) throw cause;
    failureReason = cause.message;
  }

  await reportQuietly(client, issue.documentIssueLogId, failureReason, workerNo);

  return done(row, failureReason);
};

const reprintOne = async (
  client: Client,
  workerNo: string,
  row: DocumentIssue,
  options: ReprintOptions,
  uomCodeOf: (uomId: number | undefined) => string | null,
): Promise<LabelReprintResult> => {
  if (row.documentTypeCode === 'MATERIAL_LOT_LABEL') {
    const lot = materialLotOf(row);

    if (lot !== null) return reprintMaterial(client, workerNo, row, lot, options);
  }

  if (row.documentTypeCode === 'LOCATION_LABEL') {
    const location = locationOf(row);

    if (location !== null) return reprintLocation(client, workerNo, row, location, options);
  }

  if (row.documentTypeCode === 'PRODUCTION_LOT_LABEL' && (row.lotId ?? null) !== null) {
    const result = await reprintProductionLotLabel(
      client,
      workerNo,
      {
        lotId: row.lotId ?? 0,
        lotNo: row.lotNo ?? row.target.displayName,
        itemCode: row.itemCode ?? undefined,
        uomCodeOf,
        isReissue: true,
      },
      options,
    );

    return {
      documentIssueLogId: row.documentIssueLogId,
      outcome: result.outcome,
      message: result.message,
    };
  }

  return { documentIssueLogId: row.documentIssueLogId, outcome: 'issueFailed', message: null };
};

export interface LabelReprint {
  run: (rows: readonly DocumentIssue[], options: ReprintOptions) => Promise<LabelReprintResult[]>;
  isRunning: boolean;
  progress: { done: number; total: number } | null;
}

/**
 * 고른 발행 기록의 라벨을 한 장씩 차례로 다시 찍는다 — 종류마다 원래 화면과 같은 판으로 그린다.
 * 인쇄가 실패하거나 발행이 막히면 거기서 멈추고 나머지는 보내지 않는다.
 */
export const useLabelReprint = (
  workerNo: string | null,
  uomCodeOf: (uomId: number | undefined) => string | null,
): LabelReprint => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const running = useRef(false);
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const run = useCallback(
    async (
      rows: readonly DocumentIssue[],
      options: ReprintOptions,
    ): Promise<LabelReprintResult[]> => {
      if (workerNo === null || running.current || rows.length === 0) return [];

      running.current = true;
      setIsRunning(true);

      const results: LabelReprintResult[] = [];
      let halted = false;

      try {
        for (const [index, row] of rows.entries()) {
          setProgress({ done: index, total: rows.length });

          if (halted) {
            results.push({
              documentIssueLogId: row.documentIssueLogId,
              outcome: 'notSent',
              message: null,
            });
            continue;
          }

          const result = await reprintOne(client, workerNo, row, options, uomCodeOf);

          results.push(result);
          halted = result.outcome !== 'printed';
        }
      } finally {
        running.current = false;
        setIsRunning(false);
        setProgress(null);
        /* 새 발행 기록이 생겼다 — 목록 맨 위에 다시 읽혀야 맞는다. */
        await queryClient.invalidateQueries({ queryKey: labelHistoryKeys.all });
      }

      return results;
    },
    [client, queryClient, uomCodeOf, workerNo],
  );

  return { run, isRunning, progress };
};

/**
 * 여러 장을 찍은 뒤 한 줄 알림 — 다 나왔으면 장수, 멈췄으면 멈춘 까닭(나온 장수와 함께). 라벨 발행 이력과
 * 재고 조회(P-06-02)가 같은 말로 알린다.
 */
export const reprintResultView = (
  results: readonly ReprintStep[],
): { text: string; tone: PuToastTone } => {
  const printed = results.filter((result) => result.outcome === 'printed').length;
  const failed = results.find(
    (result) => result.outcome !== 'printed' && result.outcome !== 'notSent',
  );

  if (failed === undefined) return { text: history.result.printed(printed), tone: 'ok' };

  const reason =
    failed.outcome === 'issueForbidden'
      ? history.result.forbidden
      : failed.outcome === 'printFailed'
        ? history.result.printFailed(failed.message ?? '')
        : history.result.issueFailed(failed.message ?? '');

  return printed === 0
    ? { text: reason, tone: 'bad' }
    : {
        text: `${history.result.partial(printed, results.length - printed)} ${reason}`,
        tone: 'bad',
      };
};
