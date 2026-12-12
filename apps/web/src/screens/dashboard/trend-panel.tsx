import { LineChart, Skeleton, type ReferenceLine } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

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

const CHART_HEIGHT = 220;

const DS_CHART_PAD = { top: 16, right: 16, bottom: 32, left: 40 } as const;

const EMPTY_AXIS = { max: 4, ticks: 5 } as const;

const AXIS_LABEL_SLOT_PX = 56;

export const labelStepOf = (count: number, width: number): number => {
  const room = Math.max(
    1,
    Math.floor((width - DS_CHART_PAD.left - DS_CHART_PAD.right) / AXIS_LABEL_SLOT_PX),
  );

  return Math.max(1, Math.ceil(count / room));
};

export const DS_AXIS_LABEL_SELECTOR = 'svg [class*="_axisText_"]';

const TIP_GAP_PX = 12;

const TIP_POINT_MARGIN_PX = 6;

export const placeTip = (
  at: { x: number; y: number },
  size: { width: number; height: number },
  positions: readonly { x: number; y: number }[],
  areaWidth: number,
  areaHeight: number = CHART_HEIGHT,
): { left: number; top: number } => {
  const minLeft = DS_CHART_PAD.left - 6;
  const left = Math.min(
    Math.max(at.x - size.width / 2, minLeft),
    Math.max(areaWidth - size.width, minLeft),
  );
  const coveredBy = (top: number) =>
    positions.filter(
      (point) =>
        point !== at &&
        point.x >= left - TIP_POINT_MARGIN_PX &&
        point.x <= left + size.width + TIP_POINT_MARGIN_PX &&
        point.y >= top - TIP_POINT_MARGIN_PX &&
        point.y <= top + size.height + TIP_POINT_MARGIN_PX,
    );
  const above = at.y - TIP_GAP_PX - size.height;
  const below = at.y + TIP_GAP_PX;
  const aboveCovered = coveredBy(above);
  const higher =
    aboveCovered.length === 0
      ? above
      : Math.min(...aboveCovered.map((point) => point.y)) - TIP_POINT_MARGIN_PX - 1 - size.height;
  const candidates = [above, below, higher].filter(
    (top) => top >= 0 && top + size.height <= areaHeight,
  );
  if (candidates.length === 0) return { left, top: Math.max(above, 0) };

  const best = candidates.reduce((chosen, top) =>
    coveredBy(top).length < coveredBy(chosen).length ? top : chosen,
  );

  return { left, top: best };
};

const TIP_SIZE_GUESS = { width: 120, height: 46 };

export const toTipDate = (label: string, baseDate: string | null): string => {
  const matched = /^(\d{2})-(\d{2})$/.exec(label);
  const base = baseDate === null ? null : /^(\d{4})-(\d{2}-\d{2})$/.exec(baseDate);
  if (matched === null || base === null || base[1] === undefined || base[2] === undefined) {
    return label;
  }

  const year = Number(base[1]) - (label > base[2] ? 1 : 0);

  return `${String(year)}-${matched[1] ?? ''}-${matched[2] ?? ''}`;
};

export const toPointPositions = (
  points: readonly DashboardTrendPointView[],
  width: number,
  max: number,
  height: number = CHART_HEIGHT,
): { x: number; y: number }[] => {
  const plotW = width - DS_CHART_PAD.left - DS_CHART_PAD.right;
  const top = DS_CHART_PAD.top;
  const bottom = height - DS_CHART_PAD.bottom;
  const min = Math.min(0, ...points.map((point) => point.value ?? 0));
  const span = max - min || 1;

  return points.map((point, index) => ({
    x:
      points.length <= 1
        ? DS_CHART_PAD.left
        : DS_CHART_PAD.left + (index / (points.length - 1)) * plotW,
    y: bottom - (((point.value ?? 0) - min) / span) * (bottom - top),
  }));
};

export const gapNoteRuns = (
  points: readonly { value: number | null }[],
): { first: number; last: number; anchor: 'start' | 'middle' | 'end' }[] => {
  const runs: { first: number; last: number; anchor: 'start' | 'middle' | 'end' }[] = [];
  points.forEach((point, index) => {
    if (point.value !== null) return;
    const current = runs.at(-1);
    if (current !== undefined && current.last === index - 1) current.last = index;
    else runs.push({ first: index, last: index, anchor: 'middle' });
  });
  const end = points.length - 1;
  for (const run of runs) {
    const atStart = run.first === 0;
    const atEnd = run.last === end;
    run.anchor = atStart === atEnd ? 'middle' : atStart ? 'start' : 'end';
  }
  return runs;
};

const TrendGapLayer = ({
  points,
  positions,
  width,
  height,
}: {
  points: readonly DashboardTrendPointView[];
  positions: readonly { x: number; y: number }[];
  width: number;
  height: number;
}) => {
  const top = DS_CHART_PAD.top;
  const bottom = height - DS_CHART_PAD.bottom;
  const slot =
    points.length <= 1
      ? width - DS_CHART_PAD.left - DS_CHART_PAD.right
      : (width - DS_CHART_PAD.left - DS_CHART_PAD.right) / (points.length - 1);
  const segments: number[][] = [];
  points.forEach((point, index) => {
    if (point.value === null) return;
    const current = segments.at(-1);
    if (current !== undefined && current.at(-1) === index - 1) current.push(index);
    else segments.push([index]);
  });
  const at = (index: number) => positions[index] ?? { x: 0, y: 0 };

  return (
    <svg className="dash-trend-gap-layer" width={width} height={height} aria-hidden="true">
      {points.map((point, index) => {
        if (point.value !== null) return null;
        const left = Math.max(DS_CHART_PAD.left, at(index).x - slot / 2);
        const right = Math.min(width - DS_CHART_PAD.right, at(index).x + slot / 2);
        return (
          <g key={`gap-${point.label}`}>
            <rect
              className="dash-gap-band"
              x={left}
              width={Math.max(0, right - left)}
              y={top}
              height={bottom - top}
            />
            <line
              className="dash-gap-guide"
              x1={at(index).x}
              x2={at(index).x}
              y1={top}
              y2={bottom}
            />
          </g>
        );
      })}
      {gapNoteRuns(points).map((run) => {
        const left = Math.max(DS_CHART_PAD.left, at(run.first).x - slot / 2);
        const right = Math.min(width - DS_CHART_PAD.right, at(run.last).x + slot / 2);
        const x =
          run.anchor === 'start' ? left + 4 : run.anchor === 'end' ? right - 4 : (left + right) / 2;
        return (
          <text
            key={`note-${String(run.first)}`}
            className="dash-gap-note"
            x={x}
            y={top + 12}
            textAnchor={run.anchor}
          >
            {t.trend.noRecord}
          </text>
        );
      })}
      {segments.slice(1).map((segment, index) => {
        const from = segments[index]?.at(-1);
        const to = segment[0];
        if (from === undefined || to === undefined) return null;
        return (
          <line
            key={`bridge-${String(to)}`}
            className="dash-trend-gap-bridge"
            x1={at(from).x}
            y1={at(from).y}
            x2={at(to).x}
            y2={at(to).y}
          />
        );
      })}
      {segments.map((segment) =>
        segment.length > 1 ? (
          <polyline
            key={`seg-${String(segment[0])}`}
            className="dash-trend-gap-line"
            points={segment
              .map((index) => `${String(at(index).x)},${String(at(index).y)}`)
              .join(' ')}
          />
        ) : null,
      )}
      {segments.flatMap((segment) =>
        segment.map((index) => (
          <circle
            key={`pt-${String(index)}`}
            className={
              segment.length === 1
                ? 'dash-trend-gap-point dash-trend-gap-solo'
                : 'dash-trend-gap-point'
            }
            cx={at(index).x}
            cy={at(index).y}
            r={segment.length === 1 ? 4.5 : 3}
          />
        )),
      )}
    </svg>
  );
};

const PointTips = ({
  points,
  width,
  height,
  max,
  unit,
  baseDate,
}: {
  points: readonly DashboardTrendPointView[];
  width: number;
  height: number;
  max: number;
  unit: string | null;
  baseDate: string | null;
}) => {
  const [hovered, setHovered] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const [tipSize, setTipSize] = useState(TIP_SIZE_GUESS);
  const shown = hovered ?? pinned;

  useLayoutEffect(() => {
    const tip = tipRef.current;
    if (tip === null) return;
    const measured = { width: tip.offsetWidth, height: tip.offsetHeight };
    if (measured.width === 0) return;
    setTipSize((current) =>
      current.width === measured.width && current.height === measured.height ? current : measured,
    );
  }, [shown, width]);

  useEffect(() => {
    if (pinned === null) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || layerRef.current?.contains(event.target) !== true) {
        setPinned(null);
        setHovered(null);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);

    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [pinned]);

  const positions = toPointPositions(points, width, max, height);
  const slot =
    points.length <= 1
      ? width
      : (width - DS_CHART_PAD.left - DS_CHART_PAD.right) / (points.length - 1);
  const qtyOf = (point: DashboardTrendPointView): string =>
    point.value === null ? t.trend.noRecord : formatFigure(point.value);
  const textOf = (point: DashboardTrendPointView): string =>
    `${toTipDate(point.label, baseDate)} ${qtyOf(point)}${unit === null || point.value === null ? '' : ` ${unit}`}`;

  const active = shown === null ? undefined : points[shown];
  const at = shown === null ? undefined : positions[shown];
  const place = at === undefined ? undefined : placeTip(at, tipSize, positions, width, height);

  return (
    <div ref={layerRef} className="dash-trend-tips" style={{ width, height }}>
      {points.map((point, index) => {
        const position = positions[index];
        if (position === undefined) return null;

        return (
          <button
            key={point.label}
            type="button"
            className="dash-trend-hit"
            style={{
              left: position.x - slot / 2,
              width: slot,
              top: DS_CHART_PAD.top,
              height: height - DS_CHART_PAD.top - DS_CHART_PAD.bottom,
            }}
            aria-label={textOf(point)}
            onMouseEnter={() => {
              setHovered(index);
            }}
            onMouseLeave={() => {
              setHovered(null);
            }}
            onFocus={() => {
              setHovered(index);
            }}
            onBlur={() => {
              setHovered(null);
            }}
            onClick={() => {
              setPinned((current) => (current === index ? null : index));
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setHovered(null);
                setPinned(null);
              }
            }}
          />
        );
      })}
      {active !== undefined && at !== undefined && place !== undefined && (
        <>
          <span className="dash-trend-ring" style={{ left: at.x, top: at.y }} aria-hidden="true" />
          <span
            ref={tipRef}
            role="tooltip"
            className="dash-trend-tip"
            style={{ left: place.left, top: place.top }}
          >
            <span className="dash-trend-tip-date">{toTipDate(active.label, baseDate)}</span>
            <span className="dash-trend-tip-value">
              {qtyOf(active)}
              {unit !== null && active.value !== null && (
                <span className="dash-trend-tip-unit">{unit}</span>
              )}
            </span>
          </span>
        </>
      )}
    </div>
  );
};

export interface TrendPanelProps {
  view: DashboardTrendView | null;
  baseDate?: string | null;
  isLoading: boolean;
}

export const TrendPanel = ({ view, baseDate = null, isLoading }: TrendPanelProps) => {
  const [chartRef, chartWidth] = useChartWidth<HTMLDivElement>(640);
  const plotRef = useRef<HTMLDivElement | null>(null);
  const pointCount = view?.points.length ?? 0;
  const [fitHeight, setFitHeight] = useState<number | null>(null);
  const setPlot = useCallback(
    (node: HTMLDivElement | null) => {
      plotRef.current = node;
      chartRef(node);
    },
    [chartRef],
  );

  useEffect(() => {
    const plot = plotRef.current;
    const body = plot?.closest<HTMLElement>('.dash-panel-body');
    const card = plot?.closest<HTMLElement>('.dash-fit');
    if (body === null || body === undefined || card === null || card === undefined)
      return undefined;
    if (typeof ResizeObserver === 'undefined') return undefined;

    const measure = () => {
      const fitted = getComputedStyle(card).contain.includes('size');
      setFitHeight(fitted ? Math.floor(body.clientHeight) : null);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    measure();

    return () => {
      observer.disconnect();
    };
  }, [view === null, isLoading, pointCount]);
  const chartHeight = Math.max(CHART_HEIGHT, fitHeight ?? 0);

  useLayoutEffect(() => {
    const labels = plotRef.current?.querySelectorAll<SVGTextElement>(DS_AXIS_LABEL_SELECTOR);
    if (labels === undefined) return;
    const step = labelStepOf(labels.length, chartWidth);
    labels.forEach((label, index) => {
      label.style.visibility = index % step === 0 ? '' : 'hidden';
    });
  }, [pointCount, chartWidth]);
  if (isLoading) return <Skeleton variant="rect" height="16rem" />;

  if (view === null) {
    return <EmptyLine live text={t.trend.absent} />;
  }

  if (view.points.length === 0) {
    return <EmptyLine live text={t.trend.empty} />;
  }

  const referenceLines: ReferenceLine[] =
    view.targetValue === null
      ? []
      : [
          {
            value: view.targetValue,
            axis: 'y',
            label: t.trend.target,
            style: 'dashed',
            tone: 'info',
          },
        ];

  const dataMax = Math.max(...view.points.map((point) => point.value ?? 0));
  const hasGap = view.points.some((point) => point.value === null);
  const axis = toNiceAxis(toChartMax(view.points, view.targetValue) ?? dataMax) ?? EMPTY_AXIS;
  const chartMax = axis.max;

  return (
    <div className={hasGap ? 'dash-trend dash-trend-gapped' : 'dash-trend'} ref={setPlot}>
      <LineChart
        series={[
          {
            name: t.trend.series,
            data: view.points.map((point) => ({ label: point.label, value: point.value ?? 0 })),
          },
        ]}
        max={axis.max}
        yTicks={axis.ticks}
        referenceLines={referenceLines}
        formatValue={formatFigure}
        ariaLabel={
          hasGap
            ? `${t.trend.series}: ${view.points
                .map(
                  (point) =>
                    `${point.label} ${point.value === null ? t.trend.noRecord : formatFigure(point.value)}`,
                )
                .join(', ')}`
            : undefined
        }
        showTable={!hasGap}
        width={chartWidth}
        height={chartHeight}
        showPoints
        showLegend={false}
      />
      {hasGap && (
        <div className="dash-trend-tips">
          <TrendGapLayer
            points={view.points}
            positions={toPointPositions(view.points, chartWidth, chartMax, chartHeight)}
            width={chartWidth}
            height={chartHeight}
          />
        </div>
      )}
      <PointTips
        points={view.points}
        width={chartWidth}
        height={chartHeight}
        max={chartMax}
        unit={view.unit}
        baseDate={baseDate}
      />
    </div>
  );
};
