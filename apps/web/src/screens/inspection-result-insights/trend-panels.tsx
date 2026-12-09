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

/** 날짜를 채울 최대 일수 — 이보다 긴 기간은 검사한 날만 그린다(막대가 너무 가늘어진다). */
const FILL_MAX_DAYS = 62;
const DAY_MS = 86_400_000;
const isDay = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value);

/** 그래프의 한 칸 — 하루(또는 서버가 준 한 묶음). */
export interface TrendDay {
  /** 서버 버킷 — 일 단위면 `YYYY-MM-DD`. */
  bucket: string;
  /** 축 글자 — 일 단위면 「11-06」. */
  label: string;
  /** 불량률(%). 검사가 없던 날은 `null`. */
  rate: number | null;
}

/**
 * 그래프의 x 축 — 기간 안의 모든 날을 차례로 둔다(사용자 2026-12-07 개편 안 A). 검사가 없던 날은 빈 칸이다. 종전에는 검사한 날만
 * 그려 11-06 다음이 곧 11-30 으로 이어졌다. 일 단위(YYYY-MM-DD) 버킷이 아니거나 기간이 길면 받은 그대로다.
 */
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

/** 세로축 끝 값 — 가장 큰 불량률을 넘는 보기 좋은 수(1 · 2 · 5 · 10 …). 불합격이 없으면 1%. */
export const axisMax = (days: readonly TrendDay[]): number => {
  const peak = Math.max(0, ...days.map((day) => day.rate ?? 0));
  if (peak <= 1) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(peak));
  return [1, 2, 5, 10].map((step) => step * magnitude).find((value) => value >= peak) ?? peak;
};

/* 검사 결과 목록과 같은 표 — px 폭 · 끌어 폭 바꾸기 · 순서 옮기기, 기간은 가운데 · 수는 오른쪽(표 정렬 규칙 2026-12-05). */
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
    /* 소수 둘째 자리까지(서버 원값은 긴 소수 · 사용자 2026-11-02). */
    render: (point) => `${rate(point.defectRate)}%`,
  },
];

type TrendView = 'chart' | 'table';

interface TrendStripProps {
  filters: InspectionInsightFilters;
  enabled: boolean;
  /** 고른 날(`YYYY-MM-DD`) — 그 날의 불량 분포를 아래 목록이 보인다. */
  pickedDay: string | null;
  /** 막대를 누르면 그 날을 고른다. 고른 날을 다시 누르면 `null`(전체 기간). */
  onPickDay: (day: string | null) => void;
}

/**
 * 「불량률 추이」 한 줄 — 화면 폭 전체, 낮은 높이(사용자 2026-12-09 개선안 A + C).
 * - 제목 줄 오른쪽에 기간 합계(검사 · 불합격 · 불량률) 한 줄과 [그래프 | 표].
 * - 그래프는 카드 폭에 맞춘다 — 옆으로 밀지 않는다. 막대(날)를 누르면 그 날의 불량 분포를 아래에서 본다.
 * - 제목 옆 「검사 결과 기준」 — 아래 분포(불량 기록 기준)와 세는 대상이 다르다.
 */
export const TrendStrip = ({ filters, enabled, pickedDay, onPickDay }: TrendStripProps) => {
  const trend = useDefectRateTrend(filters, enabled);
  /* 수량 단위 — 한 품목이거나 결과가 모두 한 단위일 때만(uoms.ts · 사용자 2026-11-02). */
  const unit = usePopulationUomCode(filters, enabled);
  const [view, setView] = useState<TrendView>('chart');
  const points = trend.data?.points ?? [];
  const days = toTrendDays(points, filters.from, filters.to);
  const max = axisMax(days);
  /* 축 글자는 칸이 좁으면 솎는다 — 고른 날은 늘 보인다. */
  const labelEvery = days.length <= 16 ? 1 : days.length <= 31 ? 2 : 3;
  const pickedIndex = days.findIndex((day) => day.bucket === pickedDay);
  /* 고른 날 글자 옆(솎은 간격 안)의 글자는 비운다 — 겹치지 않게. */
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
