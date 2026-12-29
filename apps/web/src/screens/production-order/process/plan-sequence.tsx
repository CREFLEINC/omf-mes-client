import './plan-sequence.css';
import { Button, Icon } from '@crefle/web-ui';
import type { LineSchedulePlan } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { CutHint } from '../../../patterns/cut-hint';
import { toPlantDateTimeParts } from '../../../patterns/plant-time';
import { dotDate } from './board-period';
import { durationText } from './distribution-summary';
import { useObservedWidth } from './observed-width';
import { planChipsOf } from './part-requirements';
import { attentionCount, partRowsOf, PlanParts, type PlanPartsData } from './plan-parts';
import type { SetupStep, TimeSpan } from './plan-setup';
import type { PlanShift } from './plan-shifts';
import {
  dateOfSeconds,
  ticksOf,
  timeOfSeconds,
  timelineOf,
  type Timeline,
  type TimelineRow,
} from './plan-timeline';
import { formatQty } from './process-model';

const t = messages.erpWoPlanning.sequence;
const p = messages.erpWoPlanning.parts;

const OPEN_KEYS = {
  one: 'omf-mes:work-planning:timetable-open-one',
  many: 'omf-mes:work-planning:timetable-open',
} as const;
const OPEN_DEFAULTS = { one: false, many: true } as const;

const readOpen = (kind: keyof typeof OPEN_KEYS) => {
  try {
    const saved = window.localStorage.getItem(OPEN_KEYS[kind]);
    return saved === null ? OPEN_DEFAULTS[kind] : saved === '1';
  } catch {
    return OPEN_DEFAULTS[kind];
  }
};

export interface SequenceEntry {
  key: string;
  planId: number | null;
  code: string;
  name?: string | undefined;
  quantity: number;
  unit: string;
  selected: boolean;
  schedule: LineSchedulePlan | undefined;
  setup: readonly SetupStep[];
}

const rangeText = (startAt: string | null, endAt: string | null, planDate: string): string => {
  const start = toPlantDateTimeParts(startAt);
  const end = toPlantDateTimeParts(endAt);
  if (start === null && end === null) return t.unknown;
  const text = (parts: typeof start, near: string) =>
    parts === null
      ? t.unknown
      : parts.date === near
        ? parts.time
        : `${dotDate(parts.date)} ${parts.time}`;
  return `${text(start, planDate)} ~ ${text(end, start?.date ?? planDate)}`;
};

const isOverShift = (plan: LineSchedulePlan): boolean =>
  plan.exceedsShift === true && plan.progressCode !== 'FINISHED';

const warningOf = (plan: LineSchedulePlan): string => {
  const finished = plan.progressCode === 'FINISHED';
  return [
    plan.isStale && t.stale,
    !finished &&
      !plan.isStale &&
      (plan.delayMinutes ?? 0) > 0 &&
      t.delayed(durationText((plan.delayMinutes ?? 0) * 60)),
    isOverShift(plan) && t.exceedsShift,
  ]
    .filter(Boolean)
    .join(', ');
};

const STATE_CLASS = {
  NOT_STARTED: 'is-waiting',
  IN_PROGRESS: 'is-running',
  FINISHED: 'is-done',
} as const;

const LEGEND = ['planned', 'expected', 'done', 'mold', 'purge', 'rest', 'setup', 'over'] as const;

const minutesText = (seconds: number | null | undefined) =>
  seconds ? t.minutes(Math.round(seconds / 60)) : '-';

const placeIn = ({ from, to }: Timeline) => {
  const share = (seconds: number) => `${(seconds / (to - from)) * 100}%`;
  return {
    left: (seconds: number) => share(seconds - from),
    width: (start: number, end: number) => share(end - start),
  };
};

const TimelineScale = ({ timeline, width }: { timeline: Timeline; width: number }) => {
  const { ticks, endLabelBefore } = ticksOf(timeline, width);
  const { left } = placeIn(timeline);
  const hourText = (seconds: number) => {
    const time = timeOfSeconds(seconds);
    return time.endsWith(':00') ? t.hour(time.slice(0, 2)) : time;
  };
  return (
    <>
      {ticks.map(({ seconds, newDay }) => (
        <span key={seconds} style={{ left: left(seconds) }}>
          {newDay ? dotDate(dateOfSeconds(seconds)) : hourText(seconds)}
        </span>
      ))}
      {timeline.shiftEnd !== null && (
        <span
          className={endLabelBefore ? 'is-end is-before' : 'is-end'}
          style={{ left: left(timeline.shiftEnd) }}
        >
          {t.shiftEnd(hourText(timeline.shiftEnd))}
        </span>
      )}
    </>
  );
};

const TimelineChart = ({
  timeline,
  row,
  width,
}: {
  timeline: Timeline;
  row: TimelineRow;
  width: number;
}) => {
  const { left, width: widthOf } = placeIn(timeline);
  return (
    <>
      {timeline.shiftEnd !== null && (
        <i className="erp-wo-sequence-after" style={{ left: left(timeline.shiftEnd) }} />
      )}
      {ticksOf(timeline, width).ticks.map(({ seconds }) => (
        <i key={seconds} className="erp-wo-sequence-tick" style={{ left: left(seconds) }} />
      ))}
      {row.bars.map((bar) => (
        <i
          key={`${bar.lane}-${bar.kind}-${bar.from}`}
          className={`erp-wo-sequence-bar on-${bar.lane} is-${bar.kind}`}
          style={{ left: left(bar.from), width: widthOf(bar.from, bar.to) }}
        />
      ))}
      {row.outside.map(({ lane, side, date, progress }) => (
        <span
          key={lane}
          className={[
            `erp-wo-sequence-outside on-${lane} is-${side}`,
            lane === 'expected' ? STATE_CLASS[progress] : '',
          ].join(' ')}
        >
          {side === 'before' && <Icon name="chevron_left" size={16} />}
          {`${dotDate(date)} ${lane === 'planned' ? t.planned : progress === 'NOT_STARTED' ? t.expected : t.progress[progress]}`}
          {side === 'after' && <Icon name="chevron_right" size={16} />}
        </span>
      ))}
    </>
  );
};

const OnlyPlan = ({
  entry: { quantity, unit, schedule },
  chips,
}: {
  entry: SequenceEntry;
  chips: ReturnType<typeof planChipsOf>;
}) => {
  const warning = schedule === undefined ? '' : warningOf(schedule);
  return (
    <>
      <strong>{[formatQty(quantity), unit].filter(Boolean).join(' ')}</strong>
      {schedule !== undefined && (
        <>
          <span className={`erp-wo-sequence-chip ${STATE_CLASS[schedule.progressCode]}`}>
            {t.progress[schedule.progressCode]}
          </span>
          <span>
            {t.planned}{' '}
            <strong>
              {rangeText(schedule.plannedStartAt, schedule.plannedEndAt, schedule.planDate)}
            </strong>
          </span>
          <span>
            {schedule.progressCode === 'FINISHED' ? t.actual : t.expected}{' '}
            <strong className={isOverShift(schedule) ? 'erp-wo-sequence-warning' : undefined}>
              {rangeText(schedule.expectedStartAt, schedule.expectedEndAt, schedule.planDate)}
            </strong>
          </span>
        </>
      )}
      {warning !== '' && <span className="erp-wo-sequence-warning">{warning}</span>}
      {chips.map((chip) => (
        <span key={chip.text} className={`erp-wo-sequence-part is-${chip.tone}`}>
          {chip.text}
        </span>
      ))}
    </>
  );
};

export const PlanSequence = ({
  where,
  date,
  shift,
  breaks,
  entries,
  failed,
  moving,
  unsaved,
  error,
  parts,
  onMove,
  onRetry,
}: {
  where: string;
  date: string;
  shift: PlanShift | undefined;
  breaks: readonly TimeSpan[];
  entries: readonly SequenceEntry[];
  failed: boolean;
  moving: boolean;
  unsaved: boolean;
  error: string | null;
  parts: PlanPartsData;
  onMove: (planId: number, step: -1 | 1) => void;
  onRetry: () => void;
}) => {
  const bodyId = useId();
  const kind = entries.length > 1 ? 'many' : 'one';
  const [openBy, setOpenBy] = useState(() => ({ one: readOpen('one'), many: readOpen('many') }));
  const open = openBy[kind];
  const [tab, setTab] = useState<'sequence' | 'parts'>('sequence');
  const partRows = partRowsOf(entries, parts.plans);
  const hasParts = partRows.length > 0 || parts.failed;
  const showParts = hasParts && tab === 'parts';
  const alerts = attentionCount(partRows);
  const { ref: chartRef, width } = useObservedWidth<HTMLDivElement>();
  const toggle = () => {
    setOpenBy({ ...openBy, [kind]: !open });
    try {
      window.localStorage.setItem(OPEN_KEYS[kind], open ? '0' : '1');
    } catch {
      return;
    }
  };
  const saved = entries.filter((entry) => entry.schedule !== undefined);
  const timeline = timelineOf(entries, date, shift, breaks);
  const units = new Set(entries.map((entry) => entry.unit));
  const unit = units.size === 1 ? (entries[0]?.unit ?? '') : '';
  const warned = entries.flatMap((entry) => {
    const warning = entry.schedule === undefined ? '' : warningOf(entry.schedule);
    return warning === '' ? [] : [`${entry.code} ${warning}`];
  });
  return (
    <section className={`pane erp-wo-sequence${open ? '' : ' is-closed'}`} aria-label={t.title}>
      <div className={`erp-wo-sequence-head${hasParts ? ' has-tabs' : ''}`}>
        {hasParts ? (
          <div className="erp-wo-sequence-tabs" role="tablist" aria-label={t.title}>
            {(['sequence', 'parts'] as const).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={(key === 'parts') === showParts}
                aria-controls={bodyId}
                onClick={() => {
                  setTab(key);
                  if (!open) toggle();
                }}
              >
                {key === 'sequence' ? t.title : p.tab}
                {key === 'parts' && alerts > 0 && <b>{alerts}</b>}
              </button>
            ))}
          </div>
        ) : (
          <h3 className="section-title">{t.title}</h3>
        )}
        <span>{kind === 'one' ? where : t.where(where, entries.length)}</span>
        {!open && kind === 'many' && warned.length > 0 && (
          <span className="erp-wo-sequence-warning">{warned.join(', ')}</span>
        )}
        {!open && kind === 'one' && entries[0] !== undefined && (
          <OnlyPlan entry={entries[0]} chips={planChipsOf(entries[0].planId, parts.plans)} />
        )}
        {open && !showParts && timeline !== null && (
          <ul className="erp-wo-sequence-legend">
            {LEGEND.map((kind) => (
              <li key={kind}>
                <i className={`is-${kind}`} />
                {t.legend[kind]}
              </li>
            ))}
          </ul>
        )}
        <Button
          size="sm"
          variant="outlined"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={toggle}
        >
          {hasParts ? (open ? p.close : p.open) : open ? t.collapse : t.expand}
        </Button>
      </div>
      {error !== null && (
        <p className="erp-wo-sequence-note" role="alert">
          {error}
        </p>
      )}
      {failed && (
        <p className="erp-wo-sequence-note" role="alert">
          {t.loadFailed}{' '}
          <Button size="sm" variant="text" onClick={onRetry}>
            {messages.erpWoPlanning.common.retry}
          </Button>
        </p>
      )}
      {open && showParts && (
        <div id={bodyId} role="tabpanel">
          <PlanParts entries={entries} data={parts} />
        </div>
      )}
      {open && !showParts && (
        <div
          className="erp-wo-sequence-scroll"
          id={bodyId}
          role={hasParts ? 'tabpanel' : undefined}
        >
          <div className="erp-wo-sequence-table" role="table" aria-label={t.title}>
            <div className="erp-wo-sequence-row is-head" role="row">
              {[
                t.columns.no,
                t.columns.move,
                t.columns.item,
                unit === '' ? t.columns.quantity : `${t.columns.quantity}(${unit})`,
                t.columns.mold,
                t.columns.purge,
                t.columns.rest,
                t.columns.state,
                t.columns.time,
              ].map((name) => (
                <div key={name} role="columnheader">
                  {name}
                </div>
              ))}
              <div ref={chartRef} className="erp-wo-sequence-chart" aria-hidden="true">
                {timeline !== null && <TimelineScale timeline={timeline} width={width} />}
              </div>
            </div>
            {entries.map((entry, index) => {
              const { schedule: plan, planId } = entry;
              const place = saved.indexOf(entry);
              const row = timeline?.rows[index];
              const partChips = planChipsOf(planId, parts.plans);
              const warning = plan === undefined ? '' : warningOf(plan);
              const isOver = plan !== undefined && isOverShift(plan);
              const whole = entry.setup.find((step) => step.kind === 'setup');
              return (
                <div
                  key={entry.key}
                  className="erp-wo-sequence-row"
                  role="row"
                  aria-current={entry.selected || undefined}
                >
                  <div className="erp-wo-sequence-no" role="cell">
                    {index + 1}
                  </div>
                  <div className="erp-wo-sequence-moves" role="cell">
                    {plan !== undefined &&
                      planId !== null &&
                      ([-1, 1] as const).map((step) => (
                        <button
                          key={step}
                          type="button"
                          title={unsaved ? t.saveFirst : undefined}
                          aria-label={(step < 0 ? t.earlier : t.later)(index + 1, entry.code)}
                          disabled={
                            moving ||
                            unsaved ||
                            (step < 0 ? place === 0 : place === saved.length - 1)
                          }
                          onClick={() => onMove(planId, step)}
                        >
                          <Icon name={step < 0 ? 'expand_less' : 'expand_more'} size={20} />
                        </button>
                      ))}
                  </div>
                  <div className="erp-wo-sequence-item" role="cell">
                    <strong>{entry.code}</strong>
                    {entry.name !== undefined && (
                      <CutHint text={entry.name} className="erp-wo-sequence-cut">
                        {entry.name}
                      </CutHint>
                    )}
                  </div>
                  <div className="erp-wo-sequence-quantity" role="cell">
                    {unit === ''
                      ? `${formatQty(entry.quantity)} ${entry.unit}`
                      : formatQty(entry.quantity)}
                  </div>
                  {whole === undefined ? (
                    (['mold', 'purge'] as const).map((kind) => (
                      <div key={kind} className="erp-wo-sequence-setup" role="cell">
                        {plan !== undefined &&
                          minutesText(entry.setup.find((step) => step.kind === kind)?.seconds)}
                      </div>
                    ))
                  ) : (
                    <div className="erp-wo-sequence-setup is-whole" role="cell" aria-colspan={2}>
                      {t.manualSetup(minutesText(whole.seconds))}
                    </div>
                  )}
                  <div className="erp-wo-sequence-setup" role="cell">
                    {plan !== undefined && minutesText(row?.restSeconds)}
                  </div>
                  <div className="erp-wo-sequence-state" role="cell">
                    {plan !== undefined && (
                      <span className={`erp-wo-sequence-chip ${STATE_CLASS[plan.progressCode]}`}>
                        {t.progress[plan.progressCode]}
                      </span>
                    )}
                    {warning !== '' && (
                      <CutHint
                        text={warning}
                        className="erp-wo-sequence-cut erp-wo-sequence-warning"
                      >
                        {warning}
                      </CutHint>
                    )}
                    {partChips.length > 0 && (
                      <CutHint
                        text={partChips.map((chip) => chip.text).join(', ')}
                        className={`erp-wo-sequence-cut erp-wo-sequence-part is-${partChips[0]!.tone}`}
                      >
                        {partChips.map((chip) => chip.text).join(', ')}
                      </CutHint>
                    )}
                  </div>
                  <div className="erp-wo-sequence-time" role="cell">
                    {plan !== undefined && (
                      <>
                        <span>{t.planned}</span>
                        <span>
                          {rangeText(plan.plannedStartAt, plan.plannedEndAt, plan.planDate)}
                        </span>
                        <span>{plan.progressCode === 'FINISHED' ? t.actual : t.expected}</span>
                        <strong className={isOver ? 'erp-wo-sequence-warning' : undefined}>
                          {rangeText(plan.expectedStartAt, plan.expectedEndAt, plan.planDate)}
                        </strong>
                      </>
                    )}
                  </div>
                  <div className="erp-wo-sequence-chart" aria-hidden="true">
                    {timeline !== null && row !== undefined && (
                      <TimelineChart timeline={timeline} row={row} width={width} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
