import { AlertBanner, Button, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { ManagedTable } from '../../patterns/managed-table';
import { Segmented } from '../../patterns/segmented';
import { AggregationBasis } from './aggregation-basis';
import type { InspectionInsightFilters } from './filters';
import { useDefectRateTrend, type DefectRateTrend } from './queries';
import { RefreshStatus } from './refresh-status';
import { usePopulationUomCode } from './uoms';

const t = messages.inspectionResultInsights.trend;
const a = messages.inspectionResultInsights.analysis;
const title = messages.inspectionResultInsights.tabs.trend;

const rate = (value: number): string =>
  new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 }).format(value);
const number = (value: number): string => new Intl.NumberFormat('ko-KR').format(value);
type TrendPoint = DefectRateTrend['points'][number];

const FILL_MAX_DAYS = 62;
const DAY_MS = 86_400_000;
const isDay = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value);

export interface TrendDay {
  bucket: string;
  label: string;
  rate: number | null;
}

export const toTrendDays = (
  points: readonly TrendPoint[],
  from: string,
  to: string,
): TrendDay[] => {
  const short = (bucket: string): string => (isDay(bucket) ? bucket.slice(5) : bucket);
  const asIs = points.map((point) => ({
    bucket: point.bucket,
    label: short(point.bucket),
    rate: point.defectRate,
  }));
  if (!isDay(from) || !isDay(to) || !points.every((point) => isDay(point.bucket))) return asIs;
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  const days = Math.round((end - start) / DAY_MS) + 1;
  if (!(days >= 1 && days <= FILL_MAX_DAYS)) return asIs;
  const rates = new Map(points.map((point) => [point.bucket, point.defectRate]));
  return Array.from({ length: days }, (_, index) => {
    const bucket = new Date(start + index * DAY_MS).toISOString().slice(0, 10);
    return { bucket, label: bucket.slice(5), rate: rates.get(bucket) ?? null };
  });
};

export const axisMax = (days: readonly TrendDay[]): number => {
  const peak = Math.max(0, ...days.map((day) => day.rate ?? 0));
  if (peak <= 1) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(peak));
  return [1, 2, 5, 10].map((step) => step * magnitude).find((value) => value >= peak) ?? peak;
};

const withUnit = (value: number, unit: string | null): string =>
  unit === null ? number(value) : `${number(value)} ${unit}`;
const trendColumns = (unit: string | null): Column<TrendPoint>[] => [
  { key: 'bucket', header: t.columns.bucket, align: 'center', width: '160px' },
  {
    key: 'inspectedQty',
    header: t.columns.inspectedQty,
    align: 'end',
    width: '140px',
    render: (point) => withUnit(point.inspectedQty, unit),
  },
  {
    key: 'rejectedQty',
    header: t.columns.rejectedQty,
    align: 'end',
    width: '140px',
    render: (point) => withUnit(point.rejectedQty, unit),
  },
  {
    key: 'defectRate',
    header: t.columns.defectRate,
    align: 'end',
    width: '120px',
    render: (point) => `${rate(point.defectRate)}%`,
  },
];

type TrendView = 'chart' | 'table';

interface TrendStripProps {
  filters: InspectionInsightFilters;
  enabled: boolean;
  pickedDay: string | null;
  onPickDay: (day: string | null) => void;
}

export const TrendStrip = ({ filters, enabled, pickedDay, onPickDay }: TrendStripProps) => {
  const trend = useDefectRateTrend(filters, enabled);
  const unit = usePopulationUomCode(filters, enabled);
  const [view, setView] = useState<TrendView>('chart');
  const points = trend.data?.points ?? [];
  const days = toTrendDays(points, filters.from, filters.to);
  const max = axisMax(days);
  const labelEvery = days.length <= 16 ? 1 : days.length <= 31 ? 2 : 3;
  const pickedIndex = days.findIndex((day) => day.bucket === pickedDay);
  const tickOf = (index: number): string => {
    if (index === pickedIndex) return days[index]?.label ?? '';
    if (pickedIndex >= 0 && Math.abs(index - pickedIndex) < labelEvery) return '';
    return index % labelEvery === 0 ? (days[index]?.label ?? '') : '';
  };
  const inspected = points.reduce((sum, point) => sum + point.inspectedQty, 0);
  const rejected = points.reduce((sum, point) => sum + point.rejectedQty, 0);

  return (
    <section className="pane inspection-results-pane defect-trend-strip" aria-label={title}>
      <div className="po-board-list-head inspection-results-pane-head defect-trend-head">
        <h2 className="pane-title">{title}</h2>
        <span className="defect-analysis-basis">{a.trendBasis}</span>
        <AggregationBasis />
        <RefreshStatus />
        {points.length > 0 && (
          <dl className="defect-trend-totals">
            <div>
              <dt>{a.totals.inspected}</dt>
              <dd>{withUnit(inspected, unit)}</dd>
            </div>
            <div>
              <dt>{a.totals.rejected}</dt>
              <dd>{withUnit(rejected, unit)}</dd>
            </div>
            <div>
              <dt>{a.totals.rate}</dt>
              <dd>{inspected > 0 ? `${rate((rejected / inspected) * 100)}%` : '—'}</dd>
            </div>
          </dl>
        )}
        <Segmented
          label={a.trendViewsLabel}
          options={[
            { value: 'chart', label: a.trendViews.chart },
            { value: 'table', label: a.trendViews.table },
          ]}
          value={view}
          onChange={setView}
        />
      </div>
      {trend.isPending && <SkeletonText lines={3} />}
      {trend.isError && (
        <AlertBanner
          variant="error"
          title={t.failedPlain}
          action={
            <Button size="sm" variant="outlined" onClick={() => void trend.refetch()}>
              {t.retry}
            </Button>
          }
        />
      )}
      {!trend.isError &&
        trend.data !== undefined &&
        (points.length === 0 ? (
          <EmptyState size="sm" title={t.empty} />
        ) : view === 'chart' ? (
          <div className="defect-trend-chart" role="group" aria-label={a.chartLabel}>
            <div className="defect-trend-axis" aria-hidden="true">
              <span>{`${rate(max)}%`}</span>
              <span>{`${rate(max / 2)}%`}</span>
              <span>0%</span>
            </div>
            <div className="defect-trend-days">
              {days.map((day, index) => {
                const picked = day.bucket === pickedDay;
                return (
                  <button
                    key={day.bucket}
                    type="button"
                    className="defect-trend-day"
                    aria-pressed={picked}
                    aria-label={
                      day.rate === null
                        ? a.dayNoInspection(day.bucket)
                        : a.dayRate(day.bucket, `${rate(day.rate)}%`)
                    }
                    disabled={!isDay(day.bucket)}
                    onClick={() => onPickDay(picked ? null : day.bucket)}
                  >
                    <span className="defect-trend-plot">
                      {day.rate !== null && (
                        <>
                          <span className="defect-trend-value">{`${rate(day.rate)}%`}</span>
                          <span
                            className="defect-trend-bar"
                            style={{ height: `${String(Math.min(100, (day.rate / max) * 100))}%` }}
                          />
                        </>
                      )}
                    </span>
                    <span className="defect-trend-tick">{tickOf(index)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="defect-trend-table">
            <ManagedTable
              storageKey="omf-mes:inspection-results:columns:trend"
              className="inspection-results-table"
              caption={t.caption(t.titlePlain)}
              columns={trendColumns(unit)}
              rows={[...points]}
              getRowId={(point) => point.bucket}
              empty={null}
            />
          </div>
        ))}
    </section>
  );
};
