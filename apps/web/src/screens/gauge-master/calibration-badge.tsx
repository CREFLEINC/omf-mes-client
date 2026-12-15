import { Chip, type ChipStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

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

export interface CalibrationBadgeProps {
  judgment: CalibrationJudgment;
}

export const CalibrationBadge = ({ judgment }: CalibrationBadgeProps) => (
  <Chip variant="status" size="sm" status={STATUS[judgment.status]}>
    {label(judgment)}
  </Chip>
);
