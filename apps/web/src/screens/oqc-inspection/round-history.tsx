import { Stepper, type StepperItem } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { labelOfCode, type CodeOption } from './code-options';
import { CONFIRMED_STATUS } from './inspection-status';
import { formatDateTime, orderedRounds, type InspectionResultRound } from './types';

const t = messages.oqcInspection.history;

export interface RoundHistoryProps {
  rounds: InspectionResultRound[];
  currentResultId: number | null;
  isReinspecting?: boolean;
  judgmentOptions?: readonly CodeOption[];
}

const toStep = (
  round: InspectionResultRound,
  currentResultId: number | null,
  judgmentOptions: readonly CodeOption[],
): StepperItem => ({
  icon: String(round.inspectionRound),
  label:
    round.overallJudgmentCode.trim() === ''
      ? t.noJudgment
      : labelOfCode(judgmentOptions, round.overallJudgmentCode),
  status:
    round.statusCode === CONFIRMED_STATUS
      ? 'complete'
      : round.inspectionResultId === currentResultId
        ? 'current'
        : 'pending',
  description: (
    <span className="stacked-cell">
      <span>
        {t.quantities(String(round.acceptedQty), String(round.rejectedQty), String(round.heldQty))}
      </span>
      <span>
        {round.confirmedAt === null
          ? t.notConfirmed
          : t.confirmedAt(formatDateTime(round.confirmedAt))}
      </span>
    </span>
  ),
});

export const RoundHistory = ({
  rounds,
  currentResultId,
  isReinspecting = false,
  judgmentOptions = [],
}: RoundHistoryProps) => {
  if (rounds.length <= 1 && !isReinspecting) return null;
  if (rounds.length === 0) return null;

  return (
    <section aria-label={t.heading}>
      <h3>{t.heading}</h3>
      <Stepper
        orientation="vertical"
        size="sm"
        steps={orderedRounds(rounds).map((round) =>
          toStep(round, currentResultId, judgmentOptions),
        )}
      />
    </section>
  );
};
