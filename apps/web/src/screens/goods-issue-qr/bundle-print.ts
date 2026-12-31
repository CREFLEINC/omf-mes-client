import { useApiClient } from '../../patterns/api-context';
import { buildBundleLabelBytes } from '../../patterns/label/bundle-sheet';
import { bundleKeys, needsBundleReason, toBundleFields, type GoodsIssueBundle } from './bundles';
import {
  useLabelPrintRun,
  type LabelPrintOptions,
  type LabelPrintResult,
  type LabelPrintRun,
} from './label-print-run';
import { printTargetLabel } from './target-print';

export const useBundleLabelPrint = (
  workerNo: string | null,
): LabelPrintRun<GoodsIssueBundle, LabelPrintOptions, LabelPrintResult> => {
  const { client } = useApiClient();

  return useLabelPrintRun(workerNo, {
    queryKey: bundleKeys.all,
    print: (operator: string, bundle: GoodsIssueBundle, options: LabelPrintOptions) =>
      printTargetLabel(
        client,
        operator,
        {
          targetTypeCode: 'GOODS_ISSUE_LINE',
          targetId: bundle.labelLineId,
          needsReason: needsBundleReason(bundle),
          fileName: 'bundle',
          build: (issueSeq, paper) =>
            buildBundleLabelBytes(toBundleFields(bundle, issueSeq), paper),
        },
        options,
      ),
    notSent: (): LabelPrintResult => ({ outcome: 'notSent', message: null }),
  });
};
