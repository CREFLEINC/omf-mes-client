import { createIdempotencyKey, isForbidden } from '@omf-mes/api-client';

import { useApiClient } from '../../patterns/api-context';
import { buildIssueLabelBytes, buildRemainingLabelBytes } from '../../patterns/label/split-sheet';
import {
  createMaterialLotLabelIssue,
  drawMaterialLotLabel,
  printMaterialLotLabel,
  reportMaterialLotLabelPrint,
} from '../../patterns/material-lot-label-print';
import { renditionShell } from '../../patterns/pop-print';
import { toApiError } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import {
  useLabelPrintRun,
  type LabelPrintOptions,
  type LabelPrintResult,
  type LabelPrintRun,
} from './label-print-run';
import {
  needsReissueReason,
  splitLotKeys,
  toIssueFields,
  toLabelLot,
  toRemainingFields,
  usesIssueSheet,
  usesRemainingSheet,
  type SplitMaterialLot,
} from './split-lots';

export interface SplitPrintResult extends LabelPrintResult {
  lotId: number;
  isRemainingSheet?: boolean;
}

export type SplitPrintOptions = LabelPrintOptions;

export type SplitPrintHandle = LabelPrintRun<SplitMaterialLot, SplitPrintOptions, SplitPrintResult>;

export const useSplitLabelPrint = (workerNo: string | null): SplitPrintHandle => {
  const { client } = useApiClient();

  return useLabelPrintRun<SplitMaterialLot, SplitPrintOptions, SplitPrintResult>(workerNo, {
    queryKey: splitLotKeys.all,
    print: (operator, lot, options) => printOne(client, operator, lot, options),
    notSent: (lot) => ({ lotId: lot.lotId, outcome: 'notSent', message: null }),
  });
};

type Client = ReturnType<typeof useApiClient>['client'];

const printOne = async (
  client: Client,
  workerNo: string,
  lot: SplitMaterialLot,
  options: SplitPrintOptions,
): Promise<SplitPrintResult> => {
  let issue;

  try {
    issue = await createMaterialLotLabelIssue(
      client,
      {
        lotId: lot.lotId,
        printerName: options.printerName,
        reissueReasonCode: needsReissueReason(lot) ? options.reissueReasonCode : null,
      },
      workerNo,
      createIdempotencyKey(),
    );
  } catch (cause) {
    const error = toApiError(cause);

    return {
      lotId: lot.lotId,
      outcome: isForbidden(error) ? 'issueForbidden' : 'issueFailed',
      message: serverReasonOf(error),
    };
  }

  let isRemainingSheet = false;
  const failureReason = await printMaterialLotLabel(
    renditionShell(),
    (paper) => {
      const lotNo = issue.lotNo ?? lot.lotNo;

      if (usesIssueSheet(lot, paper))
        return buildIssueLabelBytes(toIssueFields(lot, issue.issueSeq, lotNo), paper);
      if (!usesRemainingSheet(lot, paper))
        return drawMaterialLotLabel({ lot: toLabelLot(lot), issue }, paper);

      isRemainingSheet = true;

      return buildRemainingLabelBytes(toRemainingFields(lot, issue.issueSeq, lotNo), paper);
    },
    `lot-${String(issue.documentIssueLogId)}`,
    options.shellPrinterName,
  );

  try {
    await reportMaterialLotLabelPrint(client, issue.documentIssueLogId, failureReason, workerNo);
  } catch {}

  return failureReason === null
    ? {
        lotId: lot.lotId,
        outcome: 'printed',
        message: null,
        ...(isRemainingSheet ? { isRemainingSheet } : {}),
      }
    : { lotId: lot.lotId, outcome: 'printFailed', message: failureReason };
};
