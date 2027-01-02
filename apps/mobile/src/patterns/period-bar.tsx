import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { useBackStep } from './back-step';
import { Button } from './button';
import { ChoiceRow } from './choice-row';
import { ConfirmDialog } from './confirm-dialog';
import { DatePicker } from './date-picker';
import { dayBefore, dayLabel, daysBetween, DayStepper } from './day-stepper';
import { endAt, MAX_PERIOD_DAYS, startAt, type DayPeriod } from './day-period';
import './filter-box.css';
import './period-bar.css';

const t = messages.common.period;

const PRESETS = {
  today: { from: 0, to: 0 },
  yesterday: { from: 1, to: 1 },
  week: { from: 6, to: 0 },
  month: { from: 29, to: 0 },
} as const satisfies Record<string, DayPeriod>;
type Preset = keyof typeof PRESETS;
const PRESET_KEYS = Object.keys(PRESETS) as Preset[];

interface PeriodBarProps {
  today: string;
  period: DayPeriod;
  onChange: (period: DayPeriod) => void;
  withIcon?: boolean;
}

export const PeriodBar = ({ today, period, onChange, withIcon = false }: PeriodBarProps) => {
  const [choosing, setChoosing] = useState(false);
  const singleDay = period.from === period.to;
  const label = singleDay
    ? dayLabel(today, period.from)
    : `${dayBefore(today, period.from).slice(5)} ~ ${dayBefore(today, period.to).slice(5)}`;
  const button = (
    <Button
      variant="outlined"
      size="md"
      className="period-bar__open filter-box"
      aria-label={t.open(label)}
      leadingIcon={withIcon ? <Icon name="calendar_today" size={18} /> : undefined}
      trailingIcon={<Icon name="expand_more" size={20} />}
      onClick={() => {
        setChoosing(true);
      }}
    >
      {label}
    </Button>
  );

  return (
    <>
      {singleDay ? (
        <DayStepper
          today={today}
          back={period.from}
          onChange={(back) => {
            onChange({ from: back, to: back });
          }}
        >
          {button}
        </DayStepper>
      ) : (
        button
      )}
      {choosing ? (
        <PeriodDialog
          today={today}
          period={period}
          onClose={() => {
            setChoosing(false);
          }}
          onSubmit={(next) => {
            setChoosing(false);
            onChange(next);
          }}
        />
      ) : null}
    </>
  );
};

const PeriodDialog = ({
  today,
  period,
  onClose,
  onSubmit,
}: {
  today: string;
  period: DayPeriod;
  onClose: () => void;
  onSubmit: (period: DayPeriod) => void;
}) => {
  const id = useId();
  useBackStep(true, onClose);
  const [draft, setDraft] = useState(period);
  const preset = PRESET_KEYS.find(
    (key) => PRESETS[key].from === draft.from && PRESETS[key].to === draft.to,
  );

  return (
    <ConfirmDialog
      open
      title={t.title}
      cancelLabel={t.cancel}
      proceedLabel={t.submit}
      onCancel={onClose}
      onProceed={() => {
        onSubmit(draft);
      }}
    >
      <div className="period-bar filter-box">
        <ChoiceRow
          label={t.title}
          options={PRESET_KEYS.map((key) => ({ value: key, label: t.presets[key] }))}
          value={preset ?? null}
          onChange={(key) => {
            setDraft(PRESETS[key]);
          }}
        />
        <div className="period-bar__dates">
          <label htmlFor={`${id}-from`}>{t.from}</label>
          <DatePicker
            id={`${id}-from`}
            size="lg"
            max={today}
            value={dayBefore(today, draft.from)}
            onChange={(date) => {
              setDraft(startAt(draft, daysBetween(date, today)));
            }}
          />
          <label htmlFor={`${id}-to`}>{t.to}</label>
          <DatePicker
            id={`${id}-to`}
            size="lg"
            max={today}
            value={dayBefore(today, draft.to)}
            onChange={(date) => {
              setDraft(endAt(draft, daysBetween(date, today)));
            }}
          />
        </div>
        <p className="period-bar__note">{t.limit(MAX_PERIOD_DAYS)}</p>
      </div>
    </ConfirmDialog>
  );
};
