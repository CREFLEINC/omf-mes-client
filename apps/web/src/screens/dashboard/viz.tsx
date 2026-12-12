import { Card, Chip, EmptyState, Icon, IconButton, Tooltip, type ChipStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react';

import { formatFigure } from './types';
import {
  PARETO_THRESHOLD,
  toLineSegments,
  toParetoRows,
  toRateDomain,
  toShareRows,
  type NamedQty,
  type SeriesPoint,
} from './viz-math';
import { usePeriodRangeTitle } from './period';
import { useChartWidth } from './use-chart-width';

const t = messages.dashboard.viz;

const AXIS_LABEL_SLOT_PX = 56;

export const PeriodTag = ({ children }: { children: string }) => {
  const range = usePeriodRangeTitle(children);
  const chip = (
    <Chip size="sm" status="idle">
      {children}
    </Chip>
  );

  return range === null ? (
    chip
  ) : (
    <span className="dash-period-tag" title={range} aria-label={range}>
      {chip}
    </span>
  );
};

export interface PanelProps {
  title: string;
  sub?: string;
  tag?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

export const Panel = ({ title, sub, tag, action, className, children }: PanelProps) => (
  <Card
    surface="default"
    bordered
    className={className === undefined ? 'dash-panel' : `dash-panel ${className}`}
    aria-label={title}
    role="region"
  >
    <div className="dash-panel-head">
      <div>
        <h3 className="dash-panel-title">{title}</h3>
        {sub !== undefined && <p className="dash-panel-sub">{sub}</p>}
      </div>
      {tag !== undefined && <PeriodTag>{tag}</PeriodTag>}
      {action}
    </div>
    <div className="dash-panel-body">{children}</div>
  </Card>
);

const TipText = ({ children }: { children: string }) => (
  <span className="dash-tip-text">
    {children.split(/(?<=[.。])\s+/).map((sentence) => (
      <span key={sentence} className="dash-tip-line">
        {sentence}
      </span>
    ))}
  </span>
);

export const INFO_TIP_CLICK_CLOSE_MS = 3_000;

const INFO_TIP_DELAY_MS = 400;

export const InfoTip = ({ label, content }: { label: string; content: string }) => {
  const rootRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const stopTimer = () => {
    if (timerRef.current !== undefined) clearTimeout(timerRef.current);
    timerRef.current = undefined;
  };

  useEffect(() => stopTimer, []);

  const close = (button: HTMLButtonElement) => {
    stopTimer();
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  };

  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();

    const button = event.currentTarget;
    if (timerRef.current !== undefined) {
      close(button);
      return;
    }

    const isOpen = rootRef.current?.querySelector('[role="tooltip"]') != null;
    if (!isOpen) {
      button.blur();
      button.focus();
    }
    timerRef.current = setTimeout(
      () => {
        close(button);
      },
      INFO_TIP_CLICK_CLOSE_MS + (isOpen ? 0 : INFO_TIP_DELAY_MS),
    );
  };

  return (
    <Tooltip
      ref={rootRef}
      content={<TipText>{content}</TipText>}
      placement="bottom"
      delay={INFO_TIP_DELAY_MS}
    >
      <IconButton
        size="sm"
        icon="info"
        className="dash-info"
        aria-label={label}
        onClick={onClick}
      />
    </Tooltip>
  );
};

export const DeltaMark = ({
  direction,
  lowerIsBetter = false,
  children,
}: {
  direction: 'up' | 'down' | 'flat';
  lowerIsBetter?: boolean;
  children: ReactNode;
}) => {
  const tone =
    direction === 'flat' ? 'flat' : (direction === 'up') !== lowerIsBetter ? 'good' : 'bad';

  return <span className={`dash-delta dash-delta-${tone}`}>{children}</span>;
};

export interface KpiTileProps {
  label: string;
  info?: string;
  tag?: string;
  value: string;
  unit?: string;
  tone?: 'error' | 'warning';
  children?: ReactNode;
}

export const KpiTile = ({ label, info, tag, value, unit, tone, children }: KpiTileProps) => (
  <div className="dash-kpi" role="group" aria-label={label}>
    <div className="dash-kpi-head">
      <span className="dash-kpi-label">
        {label}
        {info !== undefined && <InfoTip label={t.infoLabel(label)} content={info} />}
      </span>
      {tag !== undefined && <PeriodTag>{tag}</PeriodTag>}
    </div>
    <div className="dash-kpi-value-row">
      <span className={tone === undefined ? 'dash-kpi-value' : `dash-kpi-value dash-tone-${tone}`}>
        {value}
      </span>
      {unit !== undefined && <span className="dash-kpi-unit">{unit}</span>}
    </div>
    {children !== undefined && <div className="dash-kpi-note">{children}</div>}
  </div>
);

export const EmptyLine = ({ text, live = false }: { text: string; live?: boolean }) => (
  <EmptyState size="sm" live={live} title={text} className="dash-empty" />
);

export const NoRecords = ({ description }: { description?: string }) => (
  <EmptyLine text={description ?? t.noRecords} />
);

const RANK_LABEL_TOOLTIP_FROM = 12;

const RankLabel = ({ label }: { label: string }) =>
  label.length > RANK_LABEL_TOOLTIP_FROM ? (
    <Tooltip content={<TipText>{label}</TipText>} placement="top">
      <span className="dash-rank-label" tabIndex={0}>
        {label}
      </span>
    </Tooltip>
  ) : (
    <span className="dash-rank-label">{label}</span>
  );

const formatShare = (share: number): string => `${String(Math.round(share))}%`;

export interface RankBarsProps {
  entries: readonly NamedQty[];
  formatValue?: (value: number) => string;
  showShare?: boolean;
  aside?: (entry: NamedQty) => string | undefined;
}

export const RankBars = ({
  entries,
  formatValue = formatFigure,
  showShare = true,
  aside,
}: RankBarsProps) => {
  if (entries.length === 0) return <NoRecords />;

  return (
    <ol className="dash-rank">
      {toShareRows(entries).map((row, index) => (
        <li key={row.key} className="dash-rank-row">
          <RankLabel label={row.label} />
          <span className="dash-rank-track" aria-hidden="true">
            <span
              className={index === 0 ? 'dash-rank-bar dash-rank-bar-top' : 'dash-rank-bar'}
              style={{ width: `${String(row.length)}%` }}
            />
          </span>
          <span className="dash-rank-value">{formatValue(row.value)}</span>
          {showShare && <span className="dash-rank-share">{formatShare(row.share)}</span>}
          {aside !== undefined && <span className="dash-rank-share">{aside(row) ?? ''}</span>}
        </li>
      ))}
    </ol>
  );
};

const STACK_CLASSES = ['dash-stack-1', 'dash-stack-2', 'dash-stack-3', 'dash-stack-4'];

export const StackedBar100 = ({
  entries,
  formatValue = formatFigure,
}: {
  entries: readonly NamedQty[];
  formatValue?: (value: number) => string;
}) => {
  if (entries.length === 0) return <NoRecords />;

  const rows = toShareRows(entries);
  const classOf = (index: number): string =>
    STACK_CLASSES[Math.min(index, STACK_CLASSES.length - 1)] ?? 'dash-stack-4';

  return (
    <div className="dash-stack">
      <div className="dash-stack-bar" aria-hidden="true">
        {rows.map((row, index) => (
          <span
            key={row.key}
            className={`dash-stack-seg ${classOf(index)}`}
            style={{ width: `${String(row.share)}%` }}
          />
        ))}
      </div>
      <ul className="dash-legend-list">
        {rows.map((row, index) => (
          <li key={row.key}>
            <span className={`dash-swatch ${classOf(index)}`} aria-hidden="true" />
            <span className="dash-legend-label">{row.label}</span>
            <span className="dash-legend-value">{formatValue(row.value)}</span>
            <span className="dash-legend-share">{formatShare(row.share)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export interface LotCounts {
  accepted: number;
  rejected: number;
  held: number;
}

export const MiniLotBar = ({
  counts,
  order = 'default',
}: {
  counts: LotCounts;
  order?: 'default' | 'legend';
}) => {
  const total = counts.accepted + counts.rejected + counts.held;
  if (total === 0) return null;
  const pct = (value: number): string => `${String((value / total) * 100)}%`;
  const held = (
    <span key="held" className="dash-minibar-held" style={{ width: pct(counts.held) }} />
  );
  const ng = <span key="ng" className="dash-minibar-ng" style={{ width: pct(counts.rejected) }} />;

  return (
    <span className="dash-minibar" aria-hidden="true">
      <span className="dash-minibar-ok" style={{ width: pct(counts.accepted) }} />
      {order === 'legend' ? [ng, held] : [held, ng]}
    </span>
  );
};

export interface StatusItem {
  key: string;
  label: string;
  note?: string;
  value: string;
  unit?: string;
  records?: string;
  tone?: ChipStatus;
}

const StatusRowBody = ({ item }: { item: StatusItem }) => (
  <>
    <span className={`dash-dot dash-dot-${item.tone ?? 'idle'}`} aria-hidden="true" />
    <span className="dash-status-text">
      <span className="dash-status-label">{item.label}</span>
      {item.note !== undefined && <span className="dash-status-note">{item.note}</span>}
    </span>
    <span
      className={
        item.tone === 'error' || item.tone === 'warning'
          ? `dash-status-value dash-tone-${item.tone}`
          : 'dash-status-value'
      }
    >
      {item.value}
      {item.unit !== undefined && <span className="dash-kpi-unit">{item.unit}</span>}
      {item.records !== undefined && <span className="dash-status-records">{item.records}</span>}
    </span>
  </>
);

export const StatusList = ({
  items,
  onSelect,
  rowProps,
}: {
  items: readonly (StatusItem & { selectable?: boolean })[];
  onSelect?: (key: string) => void;
  rowProps?: ButtonHTMLAttributes<HTMLButtonElement>;
}) => (
  <ul className="dash-status-list">
    {items.map((item) => (
      <li key={item.key}>
        {onSelect === undefined ? (
          <StatusRowBody item={item} />
        ) : (
          <button
            type="button"
            className="dash-status-row"
            {...rowProps}
            disabled={item.selectable === false}
            onClick={() => {
              onSelect(item.key);
            }}
          >
            <StatusRowBody item={item} />
            <Icon name="chevron_right" size={18} className="dash-status-arrow" aria-hidden="true" />
          </button>
        )}
      </li>
    ))}
  </ul>
);

export const CHART_H = 240;
const PAD = { top: 16, right: 64, bottom: 28, left: 40 };

const LABEL_GAP = 13;

const spreadLabels = (ys: readonly (number | null)[]): (number | null)[] => {
  const order = ys
    .map((y, index) => ({ y, index }))
    .filter((entry): entry is { y: number; index: number } => entry.y !== null)
    .sort((a, b) => a.y - b.y);
  const placed = [...ys];
  let previous = -Infinity;
  for (const entry of order) {
    const y = Math.max(entry.y, previous + LABEL_GAP);
    placed[entry.index] = y;
    previous = y;
  }

  return placed;
};

const LINE_TIP_GAP = 12;

const NICE_TICK_STEPS = [1, 2, 2.5, 5, 10] as const;

export const toNiceRateTicks = (domain: { min: number; max: number }): number[] => {
  const span = domain.max - domain.min;
  if (!(span > 0)) return [domain.min];
  const magnitude = 10 ** Math.floor(Math.log10(span / 6));
  const steps = [...NICE_TICK_STEPS.map((nice) => nice * magnitude), 10 * 10 * magnitude];
  const step = steps.find((candidate) => span / candidate <= 6) ?? span;
  const first = Math.ceil(domain.min / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let value = first; value <= domain.max + 1e-9; value += step) {
    ticks.push(Math.round(value * 1000) / 1000 + 0);
  }

  return ticks;
};

const LineTips = ({
  series,
  labels,
  width,
  height,
  xAt,
}: {
  series: readonly LineSeries[];
  labels: readonly string[];
  width: number;
  height: number;
  xAt: (index: number) => number;
}) => {
  const [hovered, setHovered] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const [tipWidth, setTipWidth] = useState(140);
  const layerRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const shown = hovered ?? pinned;
  const count = labels.length;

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

  useEffect(() => {
    const measured = tipRef.current?.offsetWidth ?? 0;
    if (measured > 0 && measured !== tipWidth) setTipWidth(measured);
  });

  if (count === 0) return null;
  const plotW = width - PAD.left - PAD.right;
  const slot = count <= 1 ? plotW : plotW / (count - 1);
  const valueText = (value: number | null | undefined): string =>
    value === null || value === undefined ? t.tipNone : t.tipRate(formatFigure(value));
  const textOf = (index: number): string =>
    [
      labels[index] ?? '',
      ...series.map((entry) => `${entry.name} ${valueText(entry.points[index]?.value)}`),
    ].join(' · ');

  const x = shown === null ? 0 : xAt(shown);
  const right = x + LINE_TIP_GAP;
  const left = right + tipWidth <= width ? right : Math.max(0, x - LINE_TIP_GAP - tipWidth);

  return (
    <div ref={layerRef} className="dash-line-tips" style={{ width, height }}>
      {labels.map((label, index) => (
        <button
          key={label}
          type="button"
          className="dash-line-hit"
          style={{
            left: xAt(index) - slot / 2,
            width: slot,
            top: PAD.top,
            height: height - PAD.top - PAD.bottom,
          }}
          aria-label={textOf(index)}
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
      ))}
      {shown !== null && (
        <>
          <span
            className="dash-line-guide"
            style={{ left: x, top: PAD.top, height: height - PAD.top - PAD.bottom }}
            aria-hidden="true"
          />
          <div ref={tipRef} role="tooltip" className="dash-line-tip" style={{ left, top: PAD.top }}>
            <span className="dash-line-tip-date">{labels[shown]}</span>
            {series.map((entry) => (
              <span key={entry.name} className="dash-line-tip-row">
                <span className={`dash-swatch dash-line-${String(entry.tone)}`} />
                <span className="dash-line-tip-name">{entry.name}</span>
                <span className="dash-line-tip-value">{valueText(entry.points[shown]?.value)}</span>
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

export interface LineSeries {
  name: string;
  points: SeriesPoint[];
  tone: 1 | 2 | 3;
}

export const MultiLineChart = ({
  series,
  caption,
  height,
  tooltip = false,
  tipLabels,
  niceTicks = false,
  gapMarks = false,
  gapDetail = false,
  gapBridge = true,
}: {
  series: LineSeries[];
  caption: string;
  height?: number;
  tooltip?: boolean;
  tipLabels?: readonly string[];
  niceTicks?: boolean;
  gapMarks?: boolean;
  gapDetail?: boolean;
  gapBridge?: boolean;
}) => {
  const [figureRef, W] = useChartWidth<HTMLElement>();
  const H = height ?? CHART_H;
  const plotH = H - PAD.top - PAD.bottom;
  const plotW = W - PAD.left - PAD.right;
  const xAt = (index: number, count: number): number =>
    PAD.left + (count <= 1 ? plotW / 2 : (plotW * index) / (count - 1));
  const labels = series[0]?.points.map((point) => point.label) ?? [];
  const values = series.flatMap((entry) => entry.points.map((point) => point.value));
  if (values.every((value) => value === null)) return <NoRecords description={t.noRates} />;

  const domain = toRateDomain(values);
  const yAt = (value: number): number =>
    PAD.top + plotH - ((value - domain.min) / (domain.max - domain.min || 1)) * plotH;
  const ticks = niceTicks
    ? toNiceRateTicks(domain)
    : [0, 1, 2, 3, 4].map((step) => domain.min + ((domain.max - domain.min) * step) / 4);
  const labelStep = Math.max(
    1,
    Math.ceil(labels.length / Math.max(1, Math.floor(plotW / AXIS_LABEL_SLOT_PX))),
  );
  const isGapDay = (index: number): boolean =>
    series.every((entry) => (entry.points[index]?.value ?? null) === null);
  const step = labels.length <= 1 ? plotW : plotW / (labels.length - 1);
  const endLabelY = spreadLabels(
    series.map((entry) => {
      const last = toLineSegments(entry.points).at(-1)?.at(-1);
      return last === undefined ? null : yAt(last.value) + 4;
    }),
  );

  return (
    <figure className="dash-figure" ref={figureRef}>
      {series.length > 1 && (
        <ul className="dash-legend-inline" aria-hidden="true">
          {series.map((entry) => (
            <li key={entry.name}>
              <span className={`dash-swatch dash-line-${String(entry.tone)}`} />
              {entry.name}
            </li>
          ))}
        </ul>
      )}
      <div className="dash-svg-wrap">
        <svg
          viewBox={`0 0 ${String(W)} ${String(H)}`}
          className="dash-svg"
          role="img"
          aria-label={caption}
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                className="dash-grid"
                x1={PAD.left}
                x2={W - PAD.right}
                y1={yAt(tick)}
                y2={yAt(tick)}
              />
              <text className="dash-axis" x={PAD.left - 6} y={yAt(tick) + 4} textAnchor="end">
                {formatFigure(tick)}
              </text>
            </g>
          ))}
          {niceTicks && !ticks.includes(domain.min) && (
            <line
              className="dash-grid"
              x1={PAD.left}
              x2={W - PAD.right}
              y1={yAt(domain.min)}
              y2={yAt(domain.min)}
            />
          )}
          {gapDetail &&
            labels.map((label, index) =>
              isGapDay(index) ? (
                <g key={`gap-band-${label}`}>
                  <rect
                    className="dash-gap-band"
                    x={Math.max(PAD.left, xAt(index, labels.length) - step / 2)}
                    width={
                      Math.min(W - PAD.right, xAt(index, labels.length) + step / 2) -
                      Math.max(PAD.left, xAt(index, labels.length) - step / 2)
                    }
                    y={PAD.top}
                    height={plotH}
                  />
                  <text
                    className="dash-gap-note"
                    x={xAt(index, labels.length)}
                    y={PAD.top + 12}
                    textAnchor="middle"
                  >
                    {t.noInspectionDay}
                  </text>
                </g>
              ) : null,
            )}
          {gapMarks &&
            labels.map((label, index) =>
              isGapDay(index) ? (
                <line
                  key={`gap-${label}`}
                  className="dash-gap-guide"
                  x1={xAt(index, labels.length)}
                  x2={xAt(index, labels.length)}
                  y1={PAD.top}
                  y2={PAD.top + plotH}
                />
              ) : null,
            )}
          {labels.map((label, index) =>
            index % labelStep !== 0 ? null : (
              <text
                key={label}
                className={
                  gapMarks && series.every((entry) => (entry.points[index]?.value ?? null) === null)
                    ? 'dash-axis dash-axis-empty'
                    : 'dash-axis'
                }
                x={xAt(index, labels.length)}
                y={H - 8}
                textAnchor="middle"
              >
                {label}
              </text>
            ),
          )}
          {series.map((entry, seriesIndex) => {
            const segments = toLineSegments(entry.points);
            const last = segments.at(-1)?.at(-1);
            const soloEnd = gapDetail && series.length === 1 && segments.at(-1)?.length === 1;

            return (
              <g key={entry.name} className={`dash-line-${String(entry.tone)}`}>
                {gapDetail &&
                  gapBridge &&
                  segments.slice(1).map((segment, segIndex) => {
                    const from = segments[segIndex]?.at(-1);
                    const to = segment[0];
                    return from === undefined || to === undefined ? null : (
                      <line
                        key={`bridge-${String(to.index)}`}
                        className="dash-gap-bridge"
                        x1={xAt(from.index, labels.length)}
                        y1={yAt(from.value)}
                        x2={xAt(to.index, labels.length)}
                        y2={yAt(to.value)}
                      />
                    );
                  })}
                {segments.map((segment) => (
                  <polyline
                    key={segment[0]?.index}
                    className="dash-line"
                    points={segment
                      .map(
                        (point) =>
                          `${String(xAt(point.index, labels.length))},${String(yAt(point.value))}`,
                      )
                      .join(' ')}
                  />
                ))}
                {segments.flatMap((segment) =>
                  segment.map((point) => (
                    <circle
                      key={point.index}
                      className={
                        gapDetail && segment.length === 1
                          ? 'dash-point dash-point-solo dash-point-ring'
                          : gapMarks && segment.length === 1
                            ? 'dash-point dash-point-solo'
                            : 'dash-point'
                      }
                      cx={xAt(point.index, labels.length)}
                      cy={yAt(point.value)}
                      r={gapMarks && segment.length === 1 ? 4.5 : 3}
                    />
                  )),
                )}
                {gapMarks &&
                  !soloEnd &&
                  last !== undefined &&
                  Math.abs(
                    (endLabelY[seriesIndex] ?? yAt(last.value) + 4) - (yAt(last.value) + 4),
                  ) > 2 && (
                    <line
                      className="dash-line-leader"
                      x1={xAt(last.index, labels.length) + 4}
                      y1={yAt(last.value)}
                      x2={xAt(last.index, labels.length) + 7}
                      y2={(endLabelY[seriesIndex] ?? yAt(last.value) + 4) - 4}
                    />
                  )}
                {last !== undefined && (
                  <text
                    className="dash-line-end"
                    x={xAt(last.index, labels.length) + (soloEnd ? 4 : 8)}
                    y={
                      soloEnd
                        ? yAt(last.value) - 10
                        : (endLabelY[seriesIndex] ?? yAt(last.value) + 4)
                    }
                    textAnchor={soloEnd ? 'end' : undefined}
                  >
                    {series.length > 1
                      ? `${entry.name} ${formatFigure(last.value)}`
                      : formatFigure(last.value)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        {tooltip && (
          <LineTips
            series={series}
            labels={tipLabels ?? labels}
            width={W}
            height={H}
            xAt={(index) => xAt(index, labels.length)}
          />
        )}
      </div>
      <div className="dash-sr-only">
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">{t.dateColumn}</th>
              {series.map((entry) => (
                <th key={entry.name} scope="col">
                  {entry.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {labels.map((label, index) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {series.map((entry) => {
                  const value = entry.points[index]?.value ?? null;

                  return <td key={entry.name}>{value === null ? t.none : formatFigure(value)}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
};

const PARETO_BAR_MAX_W = 48;

export const ParetoChart = ({
  entries,
  caption,
  height,
}: {
  entries: readonly NamedQty[];
  caption: string;
  height?: number;
}) => {
  const [figureRef, W] = useChartWidth<HTMLElement>();
  const H = height ?? CHART_H;
  const plotH = H - PAD.top - PAD.bottom;
  const plotW = W - PAD.left - PAD.right;
  if (entries.length === 0) return <NoRecords />;

  const rows = toParetoRows(entries);
  const max = Math.max(...rows.map((row) => row.value), 1);
  const slot = plotW / rows.length;
  const barW = Math.min(slot * 0.6, PARETO_BAR_MAX_W);
  const yQty = (value: number): number => PAD.top + plotH - (value / max) * plotH;
  const yPct = (value: number): number => PAD.top + plotH - (value / 100) * plotH;
  const cx = (index: number): number => PAD.left + slot * index + slot / 2;

  return (
    <figure className="dash-figure dash-figure-pareto" ref={figureRef}>
      <ul className="dash-legend-inline" aria-hidden="true">
        <li>
          <span className="dash-swatch dash-stack-1" />
          {t.paretoVital}
        </li>
        <li>
          <span className="dash-swatch dash-stack-4" />
          {t.paretoOther}
        </li>
        <li>
          <span className="dash-swatch dash-line-3" />
          {t.paretoCumulative}
        </li>
      </ul>
      <svg
        viewBox={`0 0 ${String(W)} ${String(H)}`}
        className="dash-svg"
        role="img"
        aria-label={caption}
      >
        <line className="dash-grid" x1={PAD.left} x2={W - PAD.right} y1={yPct(0)} y2={yPct(0)} />
        <rect
          className="dash-threshold-zone"
          x={PAD.left}
          y={PAD.top}
          width={plotW}
          height={yPct(PARETO_THRESHOLD) - PAD.top}
        />
        <line
          className="dash-threshold dash-threshold-strong"
          x1={PAD.left}
          x2={W - PAD.right}
          y1={yPct(PARETO_THRESHOLD)}
          y2={yPct(PARETO_THRESHOLD)}
        />
        <text
          className="dash-axis dash-threshold-label"
          x={W - PAD.right + 6}
          y={yPct(PARETO_THRESHOLD) + 4}
        >
          {t.paretoThresholdLabel(String(PARETO_THRESHOLD))}
        </text>
        {rows.map((row, index) => (
          <g key={row.key}>
            <rect
              className={row.vital ? 'dash-bar dash-stack-1' : 'dash-bar dash-stack-4'}
              x={cx(index) - barW / 2}
              y={yQty(row.value)}
              width={barW}
              height={PAD.top + plotH - yQty(row.value)}
            />
            <text className="dash-axis" x={cx(index)} y={H - 8} textAnchor="middle">
              {row.label}
            </text>
          </g>
        ))}
        <g className="dash-line-3">
          <polyline
            className="dash-line"
            points={rows
              .map((row, index) => `${String(cx(index))},${String(yPct(row.cumulative))}`)
              .join(' ')}
          />
          {rows.map((row, index) => (
            <circle
              key={row.key}
              className="dash-point"
              cx={cx(index)}
              cy={yPct(row.cumulative)}
              r={3}
            />
          ))}
        </g>
        {rows.map((row, index) => (
          <text
            key={row.key}
            className="dash-bar-value dash-bar-value-halo"
            x={cx(index)}
            y={yQty(row.value) - 4}
            textAnchor="middle"
          >
            {formatFigure(row.value)}
          </text>
        ))}
      </svg>
      <div className="dash-hit-layer" style={{ height: H }}>
        {rows.map((row, index) => (
          <span
            key={row.key}
            className={
              index >= rows.length - 2 ? 'dash-hit dash-tip-left' : 'dash-hit dash-tip-right'
            }
            tabIndex={0}
            data-tip={t.paretoTip(row.label, formatFigure(row.value), formatShare(row.cumulative))}
            aria-label={t.paretoTip(
              row.label,
              formatFigure(row.value),
              formatShare(row.cumulative),
            )}
            style={
              {
                left: `${String(((cx(index) - slot / 2) / W) * 100)}%`,
                width: `${String((slot / W) * 100)}%`,
                top: PAD.top,
                height: plotH,
                '--tip-inset': `${String((slot - barW) / 2)}px`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className="dash-sr-only">
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">{t.itemColumn}</th>
              <th scope="col">{t.qtyColumn}</th>
              <th scope="col">{t.cumulativeColumn}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.label}</th>
                <td>{formatFigure(row.value)}</td>
                <td>{formatShare(row.cumulative)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
};
