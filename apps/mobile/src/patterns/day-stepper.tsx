import { IconButton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import './day-stepper.css';

const t = messages.putawayHistory;

const DAY_MS = 24 * 60 * 60 * 1000;

export const dayBefore = (today: string, back: number): string =>
  new Date(Date.parse(`${today}T00:00:00.000Z`) - back * DAY_MS).toISOString().slice(0, 10);

export const daysBetween = (from: string, to: string): number =>
  (Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / DAY_MS;

export const dayLabel = (today: string, back: number): string => {
  const date = dayBefore(today, back);
  const weekday = t.weekdays[new Date(`${date}T00:00:00.000Z`).getUTCDay()] ?? '';

  return t.dateLabel(date, weekday, back === 0);
};

interface DayStepperProps {
  today: string;
  back: number;
  oldest?: number;
  onChange: (back: number) => void;
  children?: ReactNode;
}

export const DayStepper = ({
  today,
  back,
  oldest = Infinity,
  onChange,
  children,
}: DayStepperProps) => {
  return (
    <div className="day-stepper">
      <IconButton
        icon="chevron_left"
        size="md"
        aria-label={t.prevDay}
        disabled={back >= oldest}
        onClick={() => {
          onChange(back + 1);
        }}
      />
      {children ?? <strong className="day-stepper__day">{dayLabel(today, back)}</strong>}
      <IconButton
        icon="chevron_right"
        size="md"
        aria-label={t.nextDay}
        disabled={back === 0}
        onClick={() => {
          onChange(back - 1);
        }}
      />
    </div>
  );
};
