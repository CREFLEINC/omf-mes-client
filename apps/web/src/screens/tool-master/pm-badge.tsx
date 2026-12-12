import { Chip, type ChipStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { PM_AXIS } from './code-options';
import type { PmJudgment } from './pm-status';

const t = messages.toolMaster.pm;

const STATUS: Record<Exclude<PmJudgment['status'], 'notRequired'>, ChipStatus> = {
  due: 'error',
  beforeDue: 'success',
  unknown: 'warning',
};

const axisLabel = (axis: string): string => {
  if (axis === PM_AXIS.shot) return t.axis.shot;
  if (axis === PM_AXIS.date) return t.axis.date;

  return axis;
};

const label = (judgment: PmJudgment): string => {
  switch (judgment.status) {
    case 'notRequired':
      return t.notRequired;
    case 'due':
      return judgment.axis === null ? t.due : t.dueByAxis(axisLabel(judgment.axis));
    case 'beforeDue':
      return t.beforeDue;
    case 'unknown':
      return t.unknown;
  }
};

export interface PmBadgeProps {
  judgment: PmJudgment;
}

export const PmBadge = ({ judgment }: PmBadgeProps) =>
  judgment.status === 'notRequired' ? (
    <span className="tool-master-pm-plain">{label(judgment)}</span>
  ) : (
    <Chip variant="status" status={STATUS[judgment.status]} size="sm">
      {label(judgment)}
    </Chip>
  );
