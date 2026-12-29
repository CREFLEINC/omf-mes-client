import { toPlantDateTimeParts } from '../../patterns/plant-time';
import type { PrintTarget } from './flow-print';
import { buildProductionLotLabel } from './label-tspl';

export interface LotLabelSource {
  lotNo: string;
  itemCode: string | undefined;
  itemName: string | null;
  producedAt: string | null | undefined;
  qty: number | null;
  uomCode: string | null;
  wip: { operationSeq: number | null } | null;
}

export interface LabelIssue {
  documentIssueLogId: number;
  issueSeq: number;
  target: { displayName: string };
}

export const lotTargetsOf = (
  issues: readonly LabelIssue[],
  source: LotLabelSource,
): PrintTarget[] =>
  issues.map((issue) => ({
    documentIssueLogId: issue.documentIssueLogId,
    label: issue.target.displayName,
    command: (paper) =>
      buildProductionLotLabel(
        {
          itemCode: source.itemCode ?? '-',
          itemName: source.itemName,
          lotNo: source.lotNo,
          qty: source.qty,
          uomCode: source.uomCode,
          issueSeq: issue.issueSeq,
          wip: source.wip,
          producedOn: toPlantDateTimeParts(source.producedAt)?.date ?? null,
        },
        paper,
      ),
  }));
