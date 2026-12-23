import { createIdempotencyKey, isForbidden } from '@omf-mes/api-client';

import { useApiClient } from '../../patterns/api-context';
import { buildBundleLabelBytes } from '../../patterns/label/bundle-sheet';
import {
  createLabelIssue,
  printMaterialLotLabel,
  reportMaterialLotLabelPrint,
} from '../../patterns/material-lot-label-print';
import { renditionShell } from '../../patterns/pop-print';
import { toApiError } from '../../patterns/request';
import { serverReasonOf } from '../../patterns/server-reason';
import { bundleKeys, needsBundleReason, toBundleFields, type GoodsIssueBundle } from './bundles';
import {
  useLabelPrintRun,
  type LabelPrintOptions,
  type LabelPrintResult,
  type LabelPrintRun,
} from './label-print-run';

type Client = ReturnType<typeof useApiClient>['client'];

const printBundle = async (
  client: Client,
  workerNo: string,
  bundle: GoodsIssueBundle,
  options: LabelPrintOptions,
): Promise<LabelPrintResult> => {
  let issue;

  try {
    issue = await createLabelIssue(
      client,
      {
        documentTypeCode: 'GOODS_ISSUE_QR',
        targets: [{ targetTypeCode: 'GOODS_ISSUE_LINE', targetId: bundle.labelLineId }],
        ...(needsBundleReason(bundle) && options.reissueReasonCode !== null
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
    (paper) => buildBundleLabelBytes(toBundleFields(bundle, issue.issueSeq), paper ?? undefined),
    `bundle-${String(issue.documentIssueLogId)}`,
    options.shellPrinterName,
  );

  try {
    await reportMaterialLotLabelPrint(client, issue.documentIssueLogId, failureReason, workerNo);
  } catch {}

  return { outcome: failureReason === null ? 'printed' : 'printFailed', message: failureReason };
};

export const useBundleLabelPrint = (
  workerNo: string | null,
): LabelPrintRun<GoodsIssueBundle, LabelPrintOptions, LabelPrintResult> => {
  const { client } = useApiClient();

  return useLabelPrintRun(workerNo, {
    queryKey: bundleKeys.all,
    print: (operator: string, bundle: GoodsIssueBundle, options: LabelPrintOptions) =>
      printBundle(client, operator, bundle, options),
    notSent: (): LabelPrintResult => ({ outcome: 'notSent', message: null }),
  });
};
