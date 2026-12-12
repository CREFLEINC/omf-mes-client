import { Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { DispositionBox } from '../disposition-decision/disposition-box';
import { oqcInspectionKeys } from './queries';

const OQC_REFRESH_KEYS = [oqcInspectionKeys.all];

export interface ReplacedNonconformance {
  nonconformanceId: number;
  nonconformanceNo: string;
}

export const ReplacedDispositions = ({
  nonconformances,
}: {
  nonconformances: readonly ReplacedNonconformance[];
}) => {
  const [pickedId, setPickedId] = useState<number | null>(null);
  const first = nonconformances[0];
  if (first === undefined) return null;
  const current =
    nonconformances.find((nonconformance) => nonconformance.nonconformanceId === pickedId) ?? first;

  return (
    <>
      {nonconformances.length > 1 && (
        <div
          className="quality-approval-status-chips oqc-replaced-nc-chips"
          role="group"
          aria-label={messages.dispositionDecision.box.title}
        >
          {nonconformances.map((nonconformance) => {
            const isActive = nonconformance.nonconformanceId === current.nonconformanceId;
            return (
              <Chip
                key={nonconformance.nonconformanceId}
                variant="filter"
                size="sm"
                selected={isActive}
                aria-pressed={isActive}
                onClick={() => setPickedId(nonconformance.nonconformanceId)}
              >
                {nonconformance.nonconformanceNo}
              </Chip>
            );
          })}
        </div>
      )}
      <DispositionBox nonconformanceId={current.nonconformanceId} refreshKeys={OQC_REFRESH_KEYS} />
    </>
  );
};
