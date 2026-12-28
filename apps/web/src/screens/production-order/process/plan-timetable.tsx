import './plan-sequence.css';
import { Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { CutHint } from '../../../patterns/cut-hint';
import { dotDate } from './board-period';
import { plantSeconds } from './line-schedules';
import { ScheduleChips, clockText, type SequenceEntry } from './plan-sequence';
import { shiftSeconds, type PlanShift } from './plan-shifts';

const t = messages.erpWoPlanning.timetable;

const STORAGE_KEY = 'omf-mes:work-planning:timetable-open';
const HOUR = 3600;
const MAX_TICKS = 9;

const readOpen = () => {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
};

interface Bar {
  key: string;
  from: number;
  to: number;
  kind: 'setup' | 'current' | 'other' | 'over';
  label: string;
  hint: string;
}

const barsOf = (entries: readonly SequenceEntry[], lane: 'planned' | 'expected'): Bar[] =>
  entries.flatMap((entry, index) => {
    const plan = entry.schedule;
    if (plan === undefined) return [];
    const startAt = lane === 'planned' ? plan.plannedStartAt : plan.expectedStartAt;
    const endAt = lane === 'planned' ? plan.plannedEndAt : plan.expectedEndAt;
    const from = plantSeconds(startAt);
    const to = plantSeconds(endAt);
    if (from === null) return [];
    const setupFrom =
      lane === 'expected'
        ? plantSeconds(plan.expectedSetupStartAt)
        : plan.setupMinutes === null
          ? null
          : from - plan.setupMinutes * 60;
    const setup: Bar[] =
      setupFrom === null || setupFrom >= from
        ? []
        : [
            {
              key: `${entry.key}-setup`,
              from: setupFrom,
              to: from,
              kind: 'setup',
              label: t.setup(plan.setupMinutes ?? Math.round((from - setupFrom) / 60)),
              hint: t.setup(plan.setupMinutes ?? Math.round((from - setupFrom) / 60)),
            },
          ];
    if (to === null) return setup;
    const label = `${index + 1} ${entry.code}`;
    return [
      ...setup,
      {
        key: entry.key,
        from,
        to,
        kind:
          lane === 'expected' && plan.exceedsShift === true && plan.progressCode !== 'FINISHED'
            ? 'over'
            : entry.selected
              ? 'current'
              : 'other',
        label,
        hint: `${label} ${clockText(startAt, plan.planDate) ?? ''} ~ ${clockText(endAt, plan.planDate) ?? ''}`,
      },
    ];
  });

export const PlanTimetable = ({
  where,
  date,
  shift,
  entries,
}: {
  where: string;
  date: string;
  shift: PlanShift | undefined;
  entries: readonly SequenceEntry[];
}) => {
  const bodyId = useId();
  const [open, setOpen] = useState(readOpen);
  const toggle = () => {
    setOpen(!open);
    try {
      window.localStorage.setItem(STORAGE_KEY, open ? '0' : '1');
    } catch {
      return;
    }
  };
  const lanes = [
    { key: 'planned', label: t.planned, bars: barsOf(entries, 'planned') },
    { key: 'expected', label: t.expected, bars: barsOf(entries, 'expected') },
  ];
  const bars = lanes.flatMap((lane) => lane.bars);
  const shiftStart = shift === undefined ? null : plantSeconds(`${date}T${shift.startTime}`);
  const shiftEnd =
    shift === undefined || shiftStart === null ? null : shiftStart + shiftSeconds(shift);
  const times = [
    ...bars.flatMap((bar) => [bar.from, bar.to]),
    ...(shiftStart === null || shiftEnd === null ? [] : [shiftStart, shiftEnd]),
  ];
  const from = Math.floor(Math.min(...times) / HOUR) * HOUR;
  const to = Math.ceil(Math.max(...times) / HOUR) * HOUR;
  const hours = (to - from) / HOUR;
  const step = Math.max(1, Math.ceil(hours / MAX_TICKS));
  const at = (seconds: number) => `${((seconds - from) / (to - from)) * 100}%`;
  const ticks = Array.from({ length: Math.ceil(hours / step) }, (_, index) => {
    const seconds = from + index * step * HOUR;
    const iso = new Date(seconds * 1000).toISOString();
    const day = iso.slice(0, 10);
    const isNewDay =
      index > 0 && day !== new Date((seconds - step * HOUR) * 1000).toISOString().slice(0, 10);
    const hour = t.hour(iso.slice(11, 13));
    return { seconds, label: isNewDay ? `${dotDate(day)} ${hour}` : hour };
  });
  return (
    <section className="erp-wo-timetable" aria-label={t.title}>
      <div className="erp-wo-timetable-head">
        <h3 className="section-title">{t.title}</h3>
        <span>{where}</span>
        {entries.map(
          (entry) =>
            entry.schedule !== undefined && (
              <ScheduleChips key={entry.key} plan={entry.schedule} code={entry.code} />
            ),
        )}
        <Button
          size="sm"
          variant="outlined"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={toggle}
        >
          {open ? t.collapse : t.expand}
        </Button>
      </div>
      {open && (
        <div id={bodyId}>
          {bars.length === 0 ? (
            <p className="erp-wo-sequence-note">{t.empty}</p>
          ) : (
            <div className="erp-wo-timetable-body">
              <div className="erp-wo-timetable-scale" aria-hidden="true">
                {ticks.map((tick) => (
                  <span key={tick.seconds} style={{ left: at(tick.seconds) }}>
                    {tick.label}
                  </span>
                ))}
              </div>
              {lanes.map((lane) => (
                <div key={lane.key} className="erp-wo-timetable-lane">
                  <span>{lane.label}</span>
                  <div>
                    {lane.bars.map((bar) => (
                      <div
                        key={bar.key}
                        className={`erp-wo-timetable-bar is-${bar.kind}`}
                        style={{
                          left: at(bar.from),
                          width: `${((bar.to - bar.from) / (to - from)) * 100}%`,
                        }}
                      >
                        <CutHint text={bar.hint} always>
                          {bar.label}
                        </CutHint>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              {shiftEnd !== null && (
                <div className="erp-wo-timetable-end">
                  <span style={{ left: at(shiftEnd) }}>
                    <em>{t.shiftEnd(shift?.endTime.slice(0, 5) ?? '')}</em>
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
