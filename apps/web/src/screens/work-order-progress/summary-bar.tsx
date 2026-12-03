import { messages } from '@omf-mes/i18n';

import type { WorkOrderListSummary } from './types';

const t = messages.workOrderProgress.summary;

const COUNT_FORMAT = new Intl.NumberFormat('ko-KR');
/** 달성률은 퍼센트 숫자만(「61.4」) — 단위 「%」는 작게 따로 붙인다. */
const RATE_FORMAT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });

interface Tile {
  label: string;
  value: string;
  unit?: string;
  /** 지연이 있을 때 — 타일을 연한 빨강으로. 이 화면에서 빨강은 지연 하나다. */
  alert?: boolean;
}

const qtyTile = (label: string, value: number | undefined): Tile[] =>
  value === undefined ? [] : [{ label, value: COUNT_FORMAT.format(value) }];

/** 값이 있을 때만 여는 칸 — 0 을 늘어놓지 않는다(목록의 보류 · 스크랩 · 재작업 열과 같은 규칙). */
const extraTile = (label: string, value: number | undefined): Tile[] =>
  value === undefined || value === 0 ? [] : qtyTile(label, value);

export interface SummaryBarProps {
  /** 목록과 함께 받은 요약. 아직 못 받았으면 줄째 그리지 않는다 — 빈 칸을 0 으로 읽게 두지 않는다. */
  summary: WorkOrderListSummary | undefined;
}

/**
 * 요약 — 조건에 맞는 W/O **전체**의 건수 · 달성률 · 수량 · 지연 건수를 KPI 타일로(A안, 사용자 결정 2026-12-03).
 * 타일마다 이름 위 · 큰 숫자 아래, 달성률도 막대 없이 숫자만(양품 타일과 같은 모양). 지연이 있으면 그 타일만 연한 빨강이다.
 *
 * ⭐ **쪽과 무관하다.** 서버가 조건 전체를 세어 목록과 같은 트랜잭션에서 준다(계약의 `summary`) —
 * 화면이 이 쪽의 줄을 더해 만들지 않는다. 50건 안에서의 합은 128건의 합이 아니다.
 *
 * ⛔ **달성률을 다시 나누지 않는다**(L-2). 서버가 준 값을 모양만 바꾼다.
 *
 * ⚠ 수량 합계의 기간 축은 「계획 시작」이다 — 그 기간에 시작하기로 한 W/O 의 실적 합이다.
 */
export const SummaryBar = ({ summary }: SummaryBarProps) => {
  if (summary === undefined) return null;

  const rate = summary.achievementRate;
  const delayed = summary.delayedCount;
  const undeterminable = summary.undeterminableDelayCount;

  const tiles: Tile[] = [
    { label: t.total, value: COUNT_FORMAT.format(summary.totalCount), unit: t.countUnit },
    ...(rate === undefined || !Number.isFinite(rate)
      ? []
      : [{ label: t.achievementRate, value: RATE_FORMAT.format(rate * 100), unit: t.rateUnit }]),
    ...qtyTile(t.goodQty, summary.goodQty),
    ...qtyTile(t.defectQty, summary.defectQty),
    ...extraTile(t.holdQty, summary.holdQty),
    ...extraTile(t.scrapQty, summary.scrapQty),
    ...extraTile(t.reworkQty, summary.reworkQty),
    ...(delayed === undefined
      ? []
      : [
          {
            label: t.delayed,
            value: COUNT_FORMAT.format(delayed),
            unit: t.countUnit,
            /* 지연이 있을 때만 빨강 — 0 건은 여느 값처럼 적는다. 「전체 N건 중」 줄은 두지 않는다(사용자 지시 2026-12-03). */
            alert: delayed > 0,
          },
        ]),
    ...(undeterminable === undefined || undeterminable === 0
      ? []
      : [
          {
            label: t.undeterminable,
            value: COUNT_FORMAT.format(undeterminable),
            unit: t.countUnit,
          },
        ]),
  ];

  return (
    <section aria-label={t.label} className="work-order-progress-summary">
      <dl className="work-order-progress-kpis">
        {tiles.map((tile) => (
          <div
            key={tile.label}
            className={`work-order-progress-kpi${tile.alert === true ? ' is-alert' : ''}`}
          >
            <dt>{tile.label}</dt>
            <dd className={tile.alert === true ? 'work-order-progress-late' : undefined}>
              {tile.value}
              {tile.unit !== undefined && <small>{tile.unit}</small>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
};
