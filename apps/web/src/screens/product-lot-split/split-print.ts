import { messages } from '@omf-mes/i18n';

import type { PuTone } from '../../patterns/pop-uniform';
import type { PrintState, PrintTarget } from '../production-result/flow-print';
import { buildProductionLotLabel } from '../production-result/label-tspl';

const t = messages.productLotSplit;

export interface SplitLabel {
  role: 'parent' | 'child';
  documentIssueLogId: number;
  issueSeq: number;
  lotNo: string;
  qty: number;
}

export interface SplitLabelSource {
  itemCode: string;
  itemName: string | null;
  uomCode: string | null;
}

export const splitPrintTargets = (
  labels: readonly SplitLabel[],
  source: SplitLabelSource,
): PrintTarget[] =>
  [...labels]
    .sort((left, right) => (left.role === right.role ? 0 : left.role === 'parent' ? -1 : 1))
    .map((label) => ({
      documentIssueLogId: label.documentIssueLogId,
      label: label.lotNo,
      command: (paper) =>
        buildProductionLotLabel(
          {
            itemCode: source.itemCode,
            itemName: source.itemName,
            lotNo: label.lotNo,
            qty: label.qty,
            uomCode: source.uomCode,
            issueSeq: label.issueSeq,
            wip: null,
            producedOn: null,
          },
          paper,
        ),
    }));

export interface PrintOutcomeView {
  tone: PuTone;
  title: string;
  body: string | null;
  canRetryReport: boolean;
}

export const printOutcomeViewOf = (
  state: PrintState,
  total: number,
  isReprint: boolean,
): PrintOutcomeView | null => {
  switch (state.phase) {
    case 'succeeded':
      return isReprint
        ? { tone: 'ok', title: t.result.reprinted, body: null, canRetryReport: false }
        : {
            tone: 'ok',
            title: t.result.printedTitle,
            body: t.result.printedBody,
            canRetryReport: false,
          };
    case 'printFailed':
    case 'renditionFailed': {
      const failed = Math.max(1, total - state.printed);
      const which =
        failed >= 2
          ? t.result.whichBoth
          : state.printed === 0
            ? t.result.whichParent
            : t.result.whichChild;

      return {
        tone: 'bad',
        title: t.result.failedTitle(failed, which),
        body: t.result.failedBody,
        canRetryReport: false,
      };
    }
    case 'shellUnavailable':
      return { tone: 'bad', title: t.result.shellUnavailable, body: null, canRetryReport: false };
    case 'reportFailed':
      return { tone: 'warn', title: t.result.reportFailed, body: null, canRetryReport: true };
    case 'idle':
    case 'sending':
      return null;
  }
};
