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
import { useHoldWarehouse } from '../../patterns/pop-warehouse-hold';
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

export interface ReprintStep {
  outcome: ReprintOutcome;
  message: string | null;
}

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
          : '이 단말에서는 인쇄할 수 없습니다.';
  } catch (cause) {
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
        itemName: row.itemName ?? null,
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

export const useLabelReprint = (
  workerNo: string | null,
  uomCodeOf: (uomId: number | undefined) => string | null,
): LabelReprint => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const running = useRef(false);
  const [isRunning, setIsRunning] = useState(false);
  useHoldWarehouse('running', isRunning);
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
        await queryClient.invalidateQueries({ queryKey: labelHistoryKeys.all });
      }

      return results;
    },
    [client, queryClient, uomCodeOf, workerNo],
  );

  return { run, isRunning, progress };
};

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
