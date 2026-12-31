import { createIdempotencyKey, isForbidden } from '@omf-mes/api-client';

import type { useApiClient } from '../../patterns/api-context';
import type { LabelPaperSize } from '../../patterns/label/sheet';
import {
  createLabelIssue,
  printMaterialLotLabel,
  reportMaterialLotLabelPrint,
  type DocumentIssueCreateBody,
} from '../../patterns/material-lot-label-print';
import { renditionShell } from '../../patterns/pop-print';
import { toApiError } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import type { LabelPrintOptions, LabelPrintResult } from './label-print-run';

interface PrintTarget {
  targetTypeCode: 'GOODS_ISSUE_LINE' | 'PICKING_CART';
  targetId: number;
  needsReason: boolean;
  fileName: string;
  build: (issueSeq: number, paper: LabelPaperSize | undefined) => Uint8Array;
}

export const printTargetLabel = async (
  client: ReturnType<typeof useApiClient>['client'],
  workerNo: string,
  target: PrintTarget,
  options: LabelPrintOptions,
): Promise<LabelPrintResult> => {
  let issue;

  try {
    issue = await createLabelIssue(
      client,
      {
        documentTypeCode: 'GOODS_ISSUE_QR',
        // TODO: 서버 계약에 PICKING_CART 가 들어오면 타입 단언을 지운다
        targets: [
          { targetTypeCode: target.targetTypeCode, targetId: target.targetId },
        ] as DocumentIssueCreateBody['targets'],
        ...(target.needsReason && options.reissueReasonCode !== null
          ? { reissueReasonCode: options.reissueReasonCode }
          : {}),
        ...(options.printerName === null ? {} : { printerName: options.printerName }),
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
    (paper) => target.build(issue.issueSeq, paper ?? undefined),
    `${target.fileName}-${String(issue.documentIssueLogId)}`,
    options.shellPrinterName,
  );

  try {
    await reportMaterialLotLabelPrint(client, issue.documentIssueLogId, failureReason, workerNo);
  } catch {}

  return { outcome: failureReason === null ? 'printed' : 'printFailed', message: failureReason };
};
