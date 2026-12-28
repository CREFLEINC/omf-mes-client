import './plan-sequence.css';
import { Button, Icon } from '@crefle/web-ui';
import type { LineSchedulePlan } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { toPlantDateTimeParts } from '../../../patterns/plant-time';
import { dotDate } from './board-period';
import { durationText } from './distribution-summary';
import { formatQty } from './process-model';

const t = messages.erpWoPlanning.sequence;

export interface SequenceEntry {
  key: string;
  planId: number | null;
  code: string;
  quantity: number;
  unit: string;
  selected: boolean;
  schedule: LineSchedulePlan | undefined;
}

export const clockText = (value: string | null, planDate: string): string | null => {
  const parts = toPlantDateTimeParts(value);
  if (parts === null) return null;
  return parts.date === planDate ? parts.time : `${dotDate(parts.date)} ${parts.time}`;
};

const expectedText = (plan: LineSchedulePlan): string => {
  const start = clockText(plan.expectedStartAt, plan.planDate);
  const end = clockText(plan.expectedEndAt, plan.planDate);
  if (start === null && end === null) return t.unknown;
  const range = `${start ?? t.noEnd} ~ ${end ?? t.noEnd}`;
  return plan.progressCode === 'FINISHED' ? t.actual(range) : t.expected(range);
};

export const ScheduleChips = ({ plan, code }: { plan: LineSchedulePlan; code?: string }) => {
  const named = (text: string) => (code === undefined ? text : `${code} ${text}`);
  return (
    <>
      {plan.isStale && <span className="erp-wo-sequence-chip is-over">{named(t.stale)}</span>}
      {plan.progressCode !== 'FINISHED' && (plan.delayMinutes ?? 0) > 0 && (
        <span className="erp-wo-sequence-chip is-late">
          {named(t.delayed(durationText((plan.delayMinutes ?? 0) * 60)))}
        </span>
      )}
      {plan.progressCode !== 'FINISHED' && plan.exceedsShift === true && (
        <span className="erp-wo-sequence-chip is-over">{named(t.exceedsShift)}</span>
      )}
    </>
  );
};

export const PlanSequence = ({
  where,
  entries,
  pending,
  failed,
  moving,
  unsaved,
  error,
  onMove,
  onRetry,
}: {
  where: string;
  entries: readonly SequenceEntry[];
  pending: boolean;
  failed: boolean;
  moving: boolean;
  unsaved: boolean;
  error: string | null;
  onMove: (planId: number, step: -1 | 1) => void;
  onRetry: () => void;
}) => {
  const saved = entries.filter((entry) => entry.schedule !== undefined);
  return (
    <section className="erp-wo-sequence" aria-label={t.title}>
      <div className="erp-wo-sequence-head">
        <h3 className="section-title">{t.title}</h3>
        <span>{t.where(where, entries.length)}</span>
      </div>
      {error !== null && (
        <p className="erp-wo-sequence-note is-error" role="alert">
          {error}
        </p>
      )}
      {failed && (
        <p className="erp-wo-sequence-note is-error" role="alert">
          {t.loadFailed}{' '}
          <Button size="sm" variant="text" onClick={onRetry}>
            {messages.erpWoPlanning.common.retry}
          </Button>
        </p>
      )}
      {unsaved && saved.length > 1 && <p className="erp-wo-sequence-note">{t.saveFirst}</p>}
      <ol>
        {entries.map((entry, index) => {
          const { schedule: plan, planId } = entry;
          const place = saved.indexOf(entry);
          return (
            <li key={entry.key} aria-current={entry.selected || undefined}>
              <b className="erp-wo-sequence-no">{index + 1}</b>
              <div className="erp-wo-sequence-body">
                <div className="erp-wo-sequence-line">
                  <strong>{entry.code}</strong>
                  <span>
                    {formatQty(entry.quantity)} {entry.unit}
                  </span>
                </div>
                <div className="erp-wo-sequence-line is-sub">
                  <span>
                    {plan !== undefined ? expectedText(plan) : pending || failed ? '' : t.notSaved}
                  </span>
                  {plan?.setupMinutes != null && <span>{t.setupOf(plan.setupMinutes)}</span>}
                </div>
                {plan !== undefined && (
                  <div className="erp-wo-sequence-chips">
                    <ScheduleChips plan={plan} />
                  </div>
                )}
                {plan?.isStale && <p className="erp-wo-sequence-note">{t.staleHint}</p>}
              </div>
              {plan !== undefined && planId !== null && saved.length > 1 && (
                <div className="erp-wo-sequence-moves">
                  {([-1, 1] as const).map((step) => (
                    <button
                      key={step}
                      type="button"
                      aria-label={(step < 0 ? t.earlier : t.later)(index + 1, entry.code)}
                      disabled={
                        moving || unsaved || (step < 0 ? place === 0 : place === saved.length - 1)
                      }
                      onClick={() => onMove(planId, step)}
                    >
                      <Icon name={step < 0 ? 'arrow_drop_up' : 'arrow_drop_down'} size={20} />
                    </button>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
};
