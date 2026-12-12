import { messages } from '@omf-mes/i18n';

import { useInListTable } from '../../patterns/list-table';
import { SERVER_STATUS_WORDS, statusWord } from '../../patterns/status-words';
import type { IqcResultRef } from './types';

const t = messages.dispositionDecision.inboundLot;

const judgmentText = (code: string, inTable: boolean): string => {
  const label = t.judgment[code] ?? code;
  return inTable ? statusWord(SERVER_STATUS_WORDS.INSPECTION_RESULT, code, label) : label;
};

export const iqcResultLabel = (result: IqcResultRef, inTable = false): string =>
  t.resultChip(
    result.seqNo,
    result.overallJudgmentCode === null ? '—' : judgmentText(result.overallJudgmentCode, inTable),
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
  const inTable = useInListTable();

  if (results !== undefined && results.length > 0) {
    return (
      <span className="disposition-iqc-matches">
        {results.map((result) => (
          <span key={result.inspectionResultId}>{iqcResultLabel(result, inTable)}</span>
        ))}
      </span>
    );
  }
  if (rejectedCount !== undefined && rejectedCount > 0) {
    return <span>{t.rejectedCount(rejectedCount)}</span>;
  }
  return <span className="field-note">{emptyText}</span>;
};
