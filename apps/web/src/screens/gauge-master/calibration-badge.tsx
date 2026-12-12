import { Chip, type ChipStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { useInListTable } from '../../patterns/list-table';
import { type StatusWords, statusWord } from '../../patterns/status-words';
import type { CalibrationJudgment } from './calibration-status';

const t = messages.gaugeMaster.calibration;

const STATUS: Record<CalibrationJudgment['status'], ChipStatus> = {
  notRequired: 'idle',
  never: 'warning',
  valid: 'success',
  expired: 'error',
};

const label = (judgment: CalibrationJudgment): string => {
  switch (judgment.status) {
    case 'notRequired':
      return t.notRequired;
    case 'never':
      return t.never;
    case 'valid':
      return t.valid(judgment.days);
    case 'expired':
      return t.expired(judgment.days);
  }
};

export const CALIBRATION_WORDS = {
  notRequired: 'N/A',
  expired: 'Expired',
} as const satisfies StatusWords;

export interface CalibrationBadgeProps {
  judgment: CalibrationJudgment;
}

export const CalibrationBadge = ({ judgment }: CalibrationBadgeProps) => {
  const inTable = useInListTable();

  return (
    <Chip variant="status" size="sm" status={STATUS[judgment.status]}>
      {inTable ? statusWord(CALIBRATION_WORDS, judgment.status, label(judgment)) : label(judgment)}
    </Chip>
  );
};
