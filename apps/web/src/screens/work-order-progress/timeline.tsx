import { AlertBanner, Button, EmptyState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { type CSSProperties, type ReactNode, useLayoutEffect, useRef } from 'react';

import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import { FitLine } from '../../patterns/fit-line';
import { splitCodeName } from '../../patterns/split-code-name';

import type { TimelineRestDays } from './rest-days';
import type { WorkOrderRow } from './row-view';
import { StatusChip } from './status-chips';
import {
  basisPosition,
  centeringShift,
  dayLabel,
  type TimelineAxis,
  type TimelineSpan,
  toTimelineBar,
  toTimelinePills,
} from './timeline-model';
import { type TimelineRun, toTimelineRuns } from './timeline-runs';

const t = messages.workOrderProgress.timeline;
const list = messages.workOrderProgress.list;

export interface WorkOrderTimelineProps {
  rows: WorkOrderRow[];
  axis: TimelineAxis | null;
  basisAt: Date;
  isLoading: boolean;
  isError: boolean;
  itemLabel: (itemIdText: string) => string;
  lineLabel?: (lineIdText: string) => string;
  shiftLabel?: (shiftIdText: string) => string;
  statusLabel: (statusCode: string) => string;
  onSelect: (workOrderId: number) => void;
  selectedWorkOrderId?: number | null;
  rowOffset?: number;
  restDays?: TimelineRestDays;
  footer?: ReactNode;
  head?: ReactNode;
}

const spanStyle = (span: TimelineSpan): CSSProperties => ({
  left: `${String(span.left)}%`,
  width: `${String(span.width)}%`,
});

const scheduleText = (row: WorkOrderRow): string => {
  if (row.plannedStartAt === undefined) return t.noSchedule;

  return row.plannedEndAt === undefined
    ? t.plannedFrom(row.plannedStartAtText)
    : t.planned(row.plannedStartAtText, row.plannedEndAtText);
};

const runScheduleText = (run: TimelineRun): string => {
  const [first] = run.rows;
  if (!run.isMerged) return scheduleText(first);

  return run.lastEndRow === null
    ? t.plannedFrom(first.plannedStartAtText)
    : t.planned(first.plannedStartAtText, run.lastEndRow.plannedEndAtText);
};

const stateClass = (rows: readonly WorkOrderRow[]): string => {
  if (rows.every((row) => row.isFinished)) return ' is-finished';

  return rows.every((row) => !row.isFinished && !row.isReleased) ? ' is-waiting' : '';
};

const LEGEND = [
  { key: 'plan', label: t.legendPlan },
  { key: 'done', label: t.legendDone },
  { key: 'waiting', label: t.legendWaiting },
  { key: 'late', label: t.legendLate },
  { key: 'now', label: t.legendNow },
] as const;

export const WorkOrderTimeline = ({
  rows,
  axis,
  basisAt,
  isLoading,
  isError,
  itemLabel,
  statusLabel,
  onSelect,
  selectedWorkOrderId = null,
  rowOffset = 0,
  shiftLabel,
  lineLabel,
  restDays,
  footer,
  head,
}: WorkOrderTimelineProps) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const basisMs = basisAt.getTime();
  const nowAt = axis === null ? null : basisPosition(axis, basisMs);
  const dayCount = axis?.days.length ?? 0;
  const runs = toTimelineRuns(rows);

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    const lastInfo = scroller?.querySelector(
      'thead .work-order-progress-tl-track',
    )?.previousElementSibling;
    const basisLine = scroller?.querySelector('.work-order-progress-tl-now');
    if (scroller == null || lastInfo == null || basisLine == null) return;

    const shift = centeringShift(
      basisLine.getBoundingClientRect().left,
      lastInfo.getBoundingClientRect().right,
      scroller.getBoundingClientRect().right,
    );
    scroller.scrollLeft = Math.max(0, scroller.scrollLeft + shift);
  }, [nowAt, dayCount, runs.length]);

  if (isError) {
    return (
      <section className="pane po-board-pane work-order-progress-pane" aria-label={t.title}>
        {head}
        <div className="banner-slot">
          <AlertBanner variant="error">{list.loadError}</AlertBanner>
        </div>
      </section>
    );
  }

  const nowLine =
    nowAt === null ? null : (
      <span
        aria-hidden="true"
        className="work-order-progress-tl-now"
        style={{ left: `${String(nowAt)}%` }}
      />
    );

  return (
    <section className="pane po-board-pane work-order-progress-pane" aria-label={t.title}>
      {head}
      <ul className="work-order-progress-legend">
        {LEGEND.map((entry) => (
          <li key={entry.key}>
            <span
              aria-hidden="true"
              className={`work-order-progress-legend-mark is-${entry.key}`}
            />
            {entry.label}
          </li>
        ))}
      </ul>

      {isLoading && <p role="status">{list.loading}</p>}

      {axis === null || rows.length === 0 ? (
        <EmptyState title={list.empty} />
      ) : (
        <div className="work-order-progress-tl-scroll" ref={scrollRef} {...rowPickHandlers}>
          <table
            className="work-order-progress-tl"
            style={{ '--work-order-progress-days': dayCount } as CSSProperties}
          >
            <caption>{t.title}</caption>
            <thead>
              <tr>
                <th scope="col">{t.rowNo}</th>
                <th scope="col">{list.columns.productionLine}</th>
                <th scope="col">{list.columns.itemId}</th>
                <th scope="col">{list.columns.process}</th>
                <th scope="col">{t.shift}</th>
                <th scope="col">{list.columns.statusCode}</th>
                <th scope="col">{t.qty}</th>
                <th scope="col">{list.columns.defectQty}</th>
                <th scope="col">{list.columns.achievementRate}</th>
                <th className="work-order-progress-tl-track" scope="col">
                  <span className="visually-hidden">{t.schedule}</span>
                  <span aria-hidden="true" className="work-order-progress-tl-days">
                    {axis.days.map((day) => {
                      const [month, date] = dayLabel(day).split('-');
                      return (
                        <span
                          key={day}
                          className={
                            restDays?.headerDays.has(day) === true
                              ? 'work-order-progress-tl-day is-rest'
                              : 'work-order-progress-tl-day'
                          }
                        >
                          <span>{month}</span>
                          <span>{date}</span>
                        </span>
                      );
                    })}
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run, index) => {
                const { lead } = run;
                const [first] = run.rows;
                const text = runScheduleText(run);
                const item = splitCodeName(itemLabel(first.itemIdText), list.blank);
                const lates = run.rows.flatMap((row) => {
                  const late = toTimelineBar(row, axis, basisMs)?.late ?? null;
                  return late === null ? [] : [{ row, late }];
                });
                const line =
                  first.productionLineIdText !== null && lineLabel
                    ? splitCodeName(lineLabel(first.productionLineIdText), '')
                    : null;
                const lineText =
                  line === null ? list.blank : line.name === '' ? line.code : line.name;
                const rowRestDays =
                  (first.productionLineIdText === null
                    ? undefined
                    : restDays?.lineDays.get(first.productionLineIdText)) ?? restDays?.headerDays;
                const pills = toTimelinePills(run.rows, axis, rowRestDays);
                const shiftText =
                  run.shiftIdTexts.length > 0 && shiftLabel
                    ? run.shiftIdTexts.map(shiftLabel).join('/')
                    : list.blank;

                return (
                  <tr key={first.workOrderId}>
                    <td className="work-order-progress-tl-no" data-align="end">
                      {rowOffset + index + 1}
                    </td>
                    <td>
                      <FitLine text={lineText} />
                    </td>
                    <td>
                      <div className="work-order-progress-tl-item">
                        <Button
                          aria-current={
                            run.rows.some((row) => row.workOrderId === selectedWorkOrderId)
                              ? 'true'
                              : undefined
                          }
                          aria-label={list.select(lead.workOrderNo)}
                          className={ROW_PICK_CLASS}
                          variant="text"
                          onClick={() => {
                            onSelect(lead.workOrderId);
                          }}
                        >
                          <span className="work-order-progress-tl-text">{item.code}</span>
                        </Button>
                        <FitLine text={item.name} />
                      </div>
                    </td>
                    <td data-align="center">{first.processText}</td>
                    <td data-align="center">
                      {run.isMerged ? <FitLine text={shiftText} /> : shiftText}
                    </td>
                    <td>
                      <StatusChip
                        label={statusLabel(lead.statusCode)}
                        statusCode={lead.statusCode}
                      />
                    </td>
                    <td className="work-order-progress-tl-num" data-align="end">
                      {run.orderQtyText}
                    </td>
                    <td className="work-order-progress-tl-num" data-align="end">
                      {run.defectQtyText === '0' ? (
                        <span className="work-order-progress-zero">{run.defectQtyText}</span>
                      ) : (
                        run.defectQtyText
                      )}
                    </td>
                    <td data-align="end">{run.achievementRateText}</td>
                    <td className="work-order-progress-tl-track" title={text}>
                      <span className="visually-hidden">
                        {run.isDelayed ? `${text} ${list.delayed}` : text}
                      </span>
                      {rowRestDays !== undefined &&
                        axis.days.map((day, dayIndex) =>
                          rowRestDays.has(day) ? (
                            <span
                              key={day}
                              aria-hidden="true"
                              className="work-order-progress-tl-rest"
                              style={{
                                left: `${String((dayIndex / dayCount) * 100)}%`,
                                width: `${String(100 / dayCount)}%`,
                              }}
                            />
                          ) : null,
                        )}
                      {lates.map(({ row, late }) => (
                        <span
                          key={row.workOrderId}
                          aria-hidden="true"
                          className="work-order-progress-tl-late"
                          style={spanStyle(late)}
                        />
                      ))}
                      {pills.map((pill) => (
                        <span
                          key={pill.segments[0]?.row.workOrderId}
                          aria-hidden={run.isMerged ? undefined : 'true'}
                          className={`work-order-progress-tl-bar${stateClass(
                            pill.segments.map((segment) => segment.row),
                          )}`}
                          style={spanStyle(pill.span)}
                        >
                          {pill.segments.map(({ row, span }) => {
                            const fill = (
                              <span
                                className="work-order-progress-tl-fill"
                                style={{ width: `${String(row.achievementPercent ?? 0)}%` }}
                              />
                            );
                            const className = `work-order-progress-tl-seg${stateClass([row])}`;

                            return run.isMerged ? (
                              <button
                                key={row.workOrderId}
                                type="button"
                                aria-current={
                                  row.workOrderId === selectedWorkOrderId ? 'true' : undefined
                                }
                                aria-label={t.selectBar(row.workOrderNo, scheduleText(row))}
                                className={className}
                                style={spanStyle(span)}
                                title={`${row.workOrderNo} ${scheduleText(row)}`}
                                onClick={() => {
                                  onSelect(row.workOrderId);
                                }}
                              >
                                {fill}
                              </button>
                            ) : (
                              <span
                                key={row.workOrderId}
                                className={className}
                                style={spanStyle(span)}
                              >
                                {fill}
                              </span>
                            );
                          })}
                          {pill.rests.map((rest) => (
                            <span
                              key={rest.left}
                              aria-hidden="true"
                              className="work-order-progress-tl-bar-rest"
                              style={spanStyle(rest)}
                            />
                          ))}
                        </span>
                      ))}
                      {nowLine}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {footer}
    </section>
  );
};
