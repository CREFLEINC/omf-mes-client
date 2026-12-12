import { Chip, type ChipStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type { DayStatus } from './day-status';

const t = messages.workCalendar.grid.status;

const STATUS: Record<DayStatus, ChipStatus> = {
  unset: 'idle',
  working: 'success',
  holiday: 'info',
  partial: 'warning',
};

export const statusLabel = (status: DayStatus): string => LABEL[status];

const LABEL: Record<DayStatus, string> = {
  unset: t.unset,
  working: t.working,
  holiday: t.holiday,
  partial: t.partial,
};

export interface DayBadgeProps {
  status: DayStatus;
}

export const DayBadge = ({ status }: DayBadgeProps) => (
  <Chip variant="status" status={STATUS[status]}>
    {LABEL[status]}
  </Chip>
);
