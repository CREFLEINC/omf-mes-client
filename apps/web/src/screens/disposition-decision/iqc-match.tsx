import { messages } from '@omf-mes/i18n';

import type { IqcResultRef } from './types';

const t = messages.dispositionDecision.inboundLot;

export const iqcResultLabel = (result: IqcResultRef): string =>
  t.resultChip(
    result.seqNo,
    result.overallJudgmentCode === null
      ? t.noJudgment
      : (t.judgment[result.overallJudgmentCode] ?? result.overallJudgmentCode),
    result.defectSummary === undefined ||
      result.defectSummary === null ||
      result.defectSummary === ''
      ? null
      : result.defectSummary,
  );

export interface IqcMatchChipsProps {
  results: readonly IqcResultRef[] | undefined;
  rejectedCount?: number | undefined;
  emptyText: string;
}

export const IqcMatchChips = ({ results, rejectedCount, emptyText }: IqcMatchChipsProps) => {
  if (results !== undefined && results.length > 0) {
    return (
      <span className="disposition-iqc-matches">
        {results.map((result) => (
          <span key={result.inspectionResultId}>{iqcResultLabel(result)}</span>
        ))}
      </span>
    );
  }
  if (rejectedCount !== undefined && rejectedCount > 0) {
    return <span>{t.rejectedCount(rejectedCount)}</span>;
  }
  return <span className="field-note">{emptyText}</span>;
};
