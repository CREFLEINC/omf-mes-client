import { messages } from '@omf-mes/i18n';
import { useId, useState, type ReactNode } from 'react';

import { PuButton, PuChip, PuSection } from '../../patterns/pop-uniform';

import { toDurationLabel } from './formatting';
import {
  intervalMinutes,
  readInterval,
  toTimeFieldDraft,
  type IntervalDraft,
  type IntervalErrors,
  type TimeFieldDraft,
} from './interval';
import { TimePadDialog } from './time-pad-dialog';

const t = messages.downtimeRegister;

const describeStartedError = (kind: IntervalErrors['startedAt']): string | undefined => {
  switch (kind) {
    case 'required':
      return undefined;
    case 'incomplete':
      return t.errors.startedIncomplete;
    case 'future':
      return t.errors.future;
    case 'order':
      return t.errors.endedBeforeStarted;
    case null:
      return undefined;
  }
};

const describeEndedError = (kind: IntervalErrors['endedAt']): string | undefined => {
  switch (kind) {
    case 'incomplete':
      return t.errors.endedIncomplete;
    case 'future':
      return t.errors.future;
    case 'order':
      return t.errors.endedBeforeStarted;
    case null:
      return undefined;
  }
};

export interface IntervalFieldsProps {
  draft: IntervalDraft;
  errors: IntervalErrors;
  onChange: (next: IntervalDraft) => void;
  children?: ReactNode;
}

const PickBox = ({
  label,
  value,
  hint,
  need,
  disabled = false,
  describedBy,
  onOpen,
}: {
  label: string;
  value: string;
  hint: string;
  need: boolean;
  disabled?: boolean;
  describedBy: string | undefined;
  onOpen: () => void;
}) => (
  <button
    type="button"
    className={need && !disabled ? 'pu-input dt-pick is-need' : 'pu-input dt-pick'}
    aria-label={label}
    aria-describedby={describedBy}
    aria-invalid={need || undefined}
    data-value={value}
    disabled={disabled}
    onClick={onOpen}
  >
    {value === '' ? <span className="dt-pick-hint">{hint}</span> : value}
  </button>
);

export const IntervalFields = ({ draft, errors, onChange, children }: IntervalFieldsProps) => {
  const startedErrorId = useId();
  const endedErrorId = useId();
  const startedLabelId = useId();
  const endedLabelId = useId();
  const moments = readInterval(draft);
  const minutes = intervalMinutes(moments);

  const startedError = describeStartedError(errors.startedAt);
  const endedError = describeEndedError(errors.endedAt);

  const durationValue = minutes === null ? t.interval.durationAuto : toDurationLabel(minutes);

  const [pad, setPad] = useState<{
    field: 'startedAt' | 'endedAt';
    first: 'day' | 'hour';
  } | null>(null);

  const applyPad = (next: TimeFieldDraft): void => {
    if (pad !== null) onChange({ ...draft, [pad.field]: next });
    setPad(null);
  };

  return (
    <PuSection
      className="dt-interval"
      grow={false}
      title={
        <span className="dt-dur">
          {t.interval.duration} <PuChip tone="info">{durationValue}</PuChip>
        </span>
      }
    >
      <div className="pu-field">
        <span className="pu-label" id={startedLabelId}>
          {t.interval.startedAtLabel}
          <span className="req" aria-hidden>
            *
          </span>
        </span>
        <div className="dt-tm">
          <PickBox
            label={`${t.interval.startedAt} ${t.interval.date}`}
            describedBy={startedError === undefined ? undefined : startedErrorId}
            value={draft.startedAt.date}
            hint={t.interval.date}
            need={draft.startedAt.date === '' || startedError !== undefined}
            onOpen={() => {
              setPad({ field: 'startedAt', first: 'day' });
            }}
          />
          <PickBox
            label={`${t.interval.startedAt} ${t.interval.time}`}
            describedBy={startedError === undefined ? undefined : startedErrorId}
            value={draft.startedAt.time}
            hint={t.interval.time}
            need={draft.startedAt.time === '' || startedError !== undefined}
            onOpen={() => {
              setPad({ field: 'startedAt', first: 'hour' });
            }}
          />
          <PuButton
            onClick={() => {
              onChange({ ...draft, startedAt: toTimeFieldDraft(new Date()) });
            }}
          >
            {t.interval.now}
          </PuButton>
        </div>
        {startedError !== undefined && (
          <span id={startedErrorId} className="dt-err">
            {startedError}
          </span>
        )}
      </div>

      <div className="pu-field">
        <div className="dt-lbl-row">
          <span className="pu-label" id={endedLabelId}>
            {t.interval.endedAtLabel}
            <span className="opt">{t.reason.optional}</span>
          </span>
          <label className="pu-check">
            <input
              type="checkbox"
              checked={draft.stillOngoing}
              onChange={(event) => {
                onChange({ ...draft, stillOngoing: event.target.checked });
              }}
            />
            {t.interval.stillOngoing}
          </label>
        </div>
        <div className="dt-tm">
          <PickBox
            label={`${t.interval.endedAt} ${t.interval.date}`}
            describedBy={endedError === undefined ? undefined : endedErrorId}
            value={draft.endedAt.date}
            hint={t.interval.date}
            disabled={draft.stillOngoing}
            need={endedError !== undefined}
            onOpen={() => {
              setPad({ field: 'endedAt', first: 'day' });
            }}
          />
          <PickBox
            label={`${t.interval.endedAt} ${t.interval.time}`}
            describedBy={endedError === undefined ? undefined : endedErrorId}
            value={draft.endedAt.time}
            hint={t.interval.time}
            disabled={draft.stillOngoing}
            need={endedError !== undefined}
            onOpen={() => {
              setPad({ field: 'endedAt', first: 'hour' });
            }}
          />
          <PuButton
            disabled={draft.stillOngoing}
            onClick={() => {
              onChange({ ...draft, endedAt: toTimeFieldDraft(new Date()) });
            }}
          >
            {t.interval.now}
          </PuButton>
        </div>
        {endedError !== undefined && (
          <span id={endedErrorId} className="dt-err">
            {endedError}
          </span>
        )}
      </div>
      {children}
      {pad !== null && (
        <TimePadDialog
          title={pad.field === 'startedAt' ? t.interval.startedAtLabel : t.interval.endedAtLabel}
          initial={draft[pad.field]}
          first={pad.first}
          onCancel={() => {
            setPad(null);
          }}
          onConfirm={applyPad}
        />
      )}
    </PuSection>
  );
};
