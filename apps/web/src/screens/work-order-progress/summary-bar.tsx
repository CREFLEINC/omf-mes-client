import { messages } from '@omf-mes/i18n';

import { defectRateOf } from './row-view';
import type { WorkOrderListSummary } from './types';

const t = messages.workOrderProgress.summary;

const COUNT_FORMAT = new Intl.NumberFormat('ko-KR');
const RATE_FORMAT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });

interface Tile {
  label: string;
  value: string;
  unit?: string;
  alert?: boolean;
}

const qtyTile = (label: string, value: number | undefined): Tile[] =>
  value === undefined ? [] : [{ label, value: COUNT_FORMAT.format(value) }];

const extraTile = (label: string, value: number | undefined): Tile[] =>
  value === undefined || value === 0 ? [] : qtyTile(label, value);

export interface SummaryBarProps {
  summary: WorkOrderListSummary | undefined;
}

export const SummaryBar = ({ summary }: SummaryBarProps) => {
  if (summary === undefined) return null;

  const rate = summary.achievementRate;
  const delayed = summary.delayedCount;
  const undeterminable = summary.undeterminableDelayCount;
  const defectRate = defectRateOf(summary);

  const tiles: Tile[] = [
    { label: t.total, value: COUNT_FORMAT.format(summary.totalCount), unit: t.countUnit },
    ...(rate === undefined || !Number.isFinite(rate)
      ? []
      : [{ label: t.achievementRate, value: RATE_FORMAT.format(rate * 100), unit: t.rateUnit }]),
    ...qtyTile(t.goodQty, summary.goodQty),
    ...qtyTile(t.defectQty, summary.defectQty),
    ...(defectRate === undefined
      ? []
      : [{ label: t.defectRate, value: RATE_FORMAT.format(defectRate * 100), unit: t.rateUnit }]),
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
