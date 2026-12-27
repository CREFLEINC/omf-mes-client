import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { Select } from '../../patterns/select';
import { FieldLabel } from '../iqc-inspection/field-label';
import type { OverriddenLot } from './lot-judgment';
import { judgmentText, lotTail } from './result-list';
import { localName } from '../../patterns/master-name';

const t = messages.iqcInboundLot.drawer;

export interface ReinspectionReasonText {
  reasonHeading: string;
  reasonHelp: string;
  reasonLine: (lotTail: string, seqNo: number, before: string, after: string) => string;
  reasonPlaceholder: string;
  reasonLoadFailed: string;
}

export const REINSPECTION_REASON_GROUP = 'REINSPECTION_REASON';

export const REINSPECTION_REASONS_KEY = ['iqc-inbound-lot', 'reinspection-reasons'] as const;

export const useReinspectionReasons = (enabled: boolean) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: REINSPECTION_REASONS_KEY,
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode: REINSPECTION_REASON_GROUP, size: 100 } },
          signal,
        }),
      );

      return data.items
        .filter((value) => value.isActive)
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((value) => ({ value: value.code, label: localName(value.codeName, value.nameVi) }));
    },
  });
};

export interface ReinspectionReasonFieldProps {
  overridden: readonly OverriddenLot[];
  lotNoOf: (lotId: number) => string;
  judgmentCode: string;
  value: string | null;
  error: string | null;
  disabled?: boolean;
  onChange: (code: string) => void;
  text?: ReinspectionReasonText;
  lotLabel?: (lotNo: string) => string;
}

export const ReinspectionReasonField = ({
  overridden,
  lotNoOf,
  judgmentCode,
  value,
  error,
  disabled = false,
  onChange,
  text = t,
  lotLabel = lotTail,
}: ReinspectionReasonFieldProps) => {
  const id = useId();
  const helpId = `${id}-help`;
  const errorId = `${id}-error`;
  const reasons = useReinspectionReasons(true);
  const describedBy = [helpId, ...(error === null ? [] : [errorId])].join(' ');

  return (
    <section className="parts-iqc-card iqc-inbound-reason" aria-labelledby={`${id}-head`}>
      <h3 id={`${id}-head`} className="parts-iqc-sub-title">
        {text.reasonHeading}
      </h3>
      <div id={helpId} className="field-note">
        <p>{text.reasonHelp}</p>
        <ul className="iqc-inbound-reason-lines">
          {overridden.map((lot) => (
            <li key={lot.lotId}>
              {text.reasonLine(
                lotLabel(lotNoOf(lot.lotId)),
                lot.previousSeqNo,
                judgmentText(lot.previousJudgmentCode),
                judgmentText(judgmentCode),
              )}
            </li>
          ))}
        </ul>
      </div>
      <div className="field-cell">
        <FieldLabel htmlFor={id} label={text.reasonHeading} required />
        <Select
          id={id}
          options={reasons.data ?? []}
          value={value}
          placeholder={text.reasonPlaceholder}
          disabled={disabled || reasons.data === undefined}
          invalid={error !== null}
          aria-required
          aria-describedby={describedBy}
          onChange={onChange}
        />
        {reasons.isError ? <span className="field-error">{text.reasonLoadFailed}</span> : null}
        {error === null ? null : (
          <span id={errorId} className="field-error" role="alert">
            {error}
          </span>
        )}
      </div>
    </section>
  );
};
