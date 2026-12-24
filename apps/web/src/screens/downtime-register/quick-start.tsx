import { messages } from '@omf-mes/i18n';
import { useId } from 'react';

import { PuEmpty, PuNote, PuScrollList, PuSection } from '../../patterns/pop-uniform';

import { toClockLabel, toDurationLabel } from './formatting';
import type { ReasonOption } from './queries';
import type { DowntimeView } from '../../patterns/pop-ongoing-downtime';

const t = messages.downtimeRegister;

export interface ReasonGridProps {
  reasons: readonly ReasonOption[];
  reasonCode: string | null;
  reasonsUnavailable: boolean;
  reasonsFailed: boolean;
  disabled: boolean;
  onPick: (code: string) => void;
}

export const ReasonGrid = ({
  reasons,
  reasonCode,
  reasonsUnavailable,
  reasonsFailed,
  disabled,
  onPick,
}: ReasonGridProps) => {
  const titleId = useId();

  return (
    <PuSection
      title={t.quick.reasonTitle}
      labelId={titleId}
      meta={<span className="dt-quick-hint">{t.quick.reasonHint}</span>}
    >
      {reasonsUnavailable ? (
        <PuEmpty title={reasonsFailed ? t.errors.reasonsLoadFailed : t.errors.reasonsEmpty} />
      ) : (
        <PuScrollList label={t.quick.reasonTitle} revealKey={reasonCode}>
          <div className="pu-picks" role="group" aria-labelledby={titleId}>
            {reasons.map((reason) => (
              <button
                key={reason.code}
                type="button"
                className="pu-pick"
                data-scroll-row={reason.code}
                aria-pressed={reason.code === reasonCode}
                disabled={disabled}
                onClick={() => {
                  onPick(reason.code);
                }}
              >
                {reason.name}
              </button>
            ))}
          </div>
        </PuScrollList>
      )}
    </PuSection>
  );
};

export interface RunningCardProps {
  downtime: DowntimeView;
  now: Date;
  equipmentName: string | null;
}

export const RunningCard = ({ downtime, now, equipmentName }: RunningCardProps) => {
  const started = new Date(downtime.startedAt);
  const minutes = Number.isNaN(started.getTime())
    ? null
    : Math.max(0, Math.floor((now.getTime() - started.getTime()) / 60_000));
  const clock = toClockLabel(downtime.startedAt) ?? downtime.startedAt;
  const name = downtime.reasonName ?? downtime.reasonCode;

  return (
    <section className="dt-running" aria-label={t.quick.runningTitle}>
      <div className="dt-running-head">
        <span className="dt-running-dot" aria-hidden />
        <b>{t.quick.runningTitle}</b>
        <span className="dt-running-reason">{name}</span>
      </div>
      <div className="dt-running-time">{minutes === null ? '' : toDurationLabel(minutes)}</div>
      <div className="dt-running-since">{t.quick.since(clock, equipmentName)}</div>
    </section>
  );
};

export const RunningLoading = () => <PuNote>{t.ongoing.loading}</PuNote>;
