import { Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type CSSProperties } from 'react';

import type { TrendGroupPalette, TrendGroupSeries } from './trend-groups';
import {
  formatFigure,
  toChartMax,
  toNiceAxis,
  type DashboardTrendPointView,
  type DashboardTrendView,
} from './types';
import { useChartWidth } from './use-chart-width';
import { EmptyLine } from './viz';

const t = messages.dashboard;

const EMPTY_AXIS = { max: 4, ticks: 5 } as const;

const AXIS_LABEL_SLOT_PX = 56;

const TOTAL_COLOR = 'var(--chart-1)';

const labelStepOf = (count: number, width: number): number =>
  Math.max(1, Math.ceil(count / Math.max(1, Math.floor(width / AXIS_LABEL_SLOT_PX))));

const toTipDate = (label: string, baseDate: string | null): string => {
  const matched = /^(\d{2})-(\d{2})$/.exec(label);
  const base = baseDate === null ? null : /^(\d{4})-(\d{2}-\d{2})$/.exec(baseDate);
  if (matched === null || base === null || base[1] === undefined || base[2] === undefined) {
    return label;
  }

  return `${String(Number(base[1]) - (label > base[2] ? 1 : 0))}-${label}`;
};

type Segment = TrendGroupSeries & { qty: number };

const segmentsOf = (
  point: DashboardTrendPointView,
  palette: TrendGroupPalette | null,
): Segment[] => {
  if (point.value === null || point.value <= 0) return [];
  if (palette === null || point.groups === null) {
    return [{ key: 'total', label: t.trend.total, color: TOTAL_COLOR, qty: point.value }];
  }

  return palette.segmentsOf(point);
};

const DayTip = ({
  point,
  segments,
  date,
  unit,
  index,
  count,
}: {
  point: DashboardTrendPointView;
  segments: readonly Segment[];
  date: string;
  unit: string | null;
  index: number;
  count: number;
}) => {
  const opensRight = index < count / 2;
  const edge = `${String(((opensRight ? index + 1 : count - index) / count) * 100)}%`;

  return (
    <div
      role="tooltip"
      className="dash-bars-tip"
      style={opensRight ? { insetInlineStart: edge } : { insetInlineEnd: edge }}
    >
      <span className="dash-bars-tip-date">{date}</span>
      {point.groups !== null &&
        [...segments].reverse().map((segment) => (
          <span key={segment.key} className="dash-bars-tip-row">
            <span className="dash-group-key">
              <span className="dash-group-swatch" style={{ background: segment.color }} />
              {segment.label}
            </span>
            <span>{formatFigure(segment.qty)}</span>
          </span>
        ))}
      <span className="dash-bars-tip-row dash-bars-tip-total">
        {point.value === null ? (
          t.trend.noRecord
        ) : (
          <>
            <span>{t.trend.total}</span>
            <span>
              {formatFigure(point.value)}
              {unit !== null && ` ${unit}`}
            </span>
          </>
        )}
      </span>
    </div>
  );
};

export interface TrendPanelProps {
  view: DashboardTrendView | null;
  palette: TrendGroupPalette | null;
  baseDate?: string | null;
  isLoading: boolean;
}

export const TrendPanel = ({ view, palette, baseDate = null, isLoading }: TrendPanelProps) => {
  const [plotRef, plotWidth] = useChartWidth<HTMLDivElement>(640);
  const [active, setActive] = useState<string | null>(null);

  if (isLoading) return <Skeleton variant="rect" height="16rem" />;

  if (view === null) {
    return <EmptyLine live text={t.trend.absent} />;
  }

  if (view.points.length === 0) {
    return <EmptyLine live text={t.trend.empty} />;
  }

  const { points, targetValue, unit } = view;
  const dataMax = Math.max(...points.map((point) => point.value ?? 0));
  const axis = toNiceAxis(toChartMax(points, targetValue) ?? dataMax) ?? EMPTY_AXIS;
  const ticks = Array.from(
    { length: axis.ticks },
    (_, index) => (axis.max / (axis.ticks - 1)) * index,
  );
  const percentOf = (value: number): string => `${String((value / axis.max) * 100)}%`;
  const labelStep = labelStepOf(points.length, plotWidth);
  const days = points.map((point) => ({
    point,
    segments: segmentsOf(point, palette),
    date: toTipDate(point.label, baseDate),
  }));
  const activeIndex = days.findIndex(({ point }) => point.label === active);
  const activeDay = days[activeIndex];
  const spokenOf = ({ point, segments, date }: (typeof days)[number]): string => {
    if (point.value === null) return `${date} ${t.trend.noRecord}`;
    const total = `${date} ${formatFigure(point.value)}${unit === null ? '' : ` ${unit}`}`;
    if (point.groups === null) return total;

    return [total, ...segments.map(({ label, qty }) => `${label} ${formatFigure(qty)}`)].join(', ');
  };

  return (
    <div
      className="dash-bars"
      style={
        { '--dash-bars-gutter': `${String(formatFigure(axis.max).length)}ch` } as CSSProperties
      }
    >
      {palette !== null && palette.series.length > 0 && (
        <ul className="dash-bars-legend" aria-label={t.trend.legend}>
          {palette.series.map((entry) => (
            <li key={entry.key} className="dash-group-key">
              <span
                className="dash-group-swatch"
                style={{ background: entry.color }}
                aria-hidden="true"
              />
              {entry.label}
            </li>
          ))}
        </ul>
      )}
      <div className="dash-bars-plot" ref={plotRef}>
        {ticks.map((tick) => (
          <div
            key={tick}
            className="dash-bars-grid"
            style={{ bottom: percentOf(tick) }}
            aria-hidden="true"
          >
            <span>{formatFigure(tick)}</span>
          </div>
        ))}
        <div className="dash-bars-days" role="group" aria-label={t.trend.series}>
          {days.map((day) => (
            <button
              key={day.point.label}
              type="button"
              className="dash-bars-day"
              data-active={day.point.label === active || undefined}
              aria-label={spokenOf(day)}
              onMouseEnter={() => {
                setActive(day.point.label);
              }}
              onMouseLeave={() => {
                setActive(null);
              }}
              onFocus={() => {
                setActive(day.point.label);
              }}
              onBlur={() => {
                setActive(null);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setActive(null);
              }}
            >
              {day.segments.map((segment) => (
                <span
                  key={segment.key}
                  className="dash-bars-segment"
                  style={{
                    height: `calc(${percentOf(segment.qty)} - 2px)`,
                    background: segment.color,
                  }}
                />
              ))}
            </button>
          ))}
        </div>
        {targetValue !== null && (
          <div className="dash-bars-target" style={{ bottom: percentOf(targetValue) }}>
            <span>{`${t.trend.target} ${formatFigure(targetValue)}`}</span>
          </div>
        )}
        {activeDay !== undefined && (
          <DayTip
            point={activeDay.point}
            segments={activeDay.segments}
            date={activeDay.date}
            unit={unit}
            index={activeIndex}
            count={days.length}
          />
        )}
      </div>
      <div className="dash-bars-axis" aria-hidden="true">
        {points.map((point, index) => (
          <span key={point.label}>{index % labelStep === 0 ? point.label : ''}</span>
        ))}
      </div>
    </div>
  );
};
