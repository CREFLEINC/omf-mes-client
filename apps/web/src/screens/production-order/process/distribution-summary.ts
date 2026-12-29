import { messages } from '@omf-mes/i18n';
import { formatQty } from './process-model';
import type {
  CapacityShortage,
  CellChangeover,
  DistributionSegment,
  DistributionTarget,
} from './segmented-distribution-model';

const t = messages.erpWoDistribution.summary;

const qty = (value: number, unit: string) =>
  `${formatQty(Number(value.toFixed(6)))} ${unit}`.trim();

export const segmentQuantity = (segment: DistributionSegment): number =>
  Number(segment.quantity) || 0;

export const limitLabel = (target: DistributionTarget): string =>
  target.availableQty !== undefined && target.pending < target.availableQty
    ? t.planQty
    : t.remainingQty;

export interface OverLimit {
  owner: string;
  title: string;
  detail: string;
}

export const overLimits = (
  targets: readonly DistributionTarget[],
  segments: readonly DistributionSegment[],
): OverLimit[] =>
  targets.flatMap((target) => {
    const owned = segments.filter((segment) => segment.owner === target.id && !segment.applied);
    const total = Number(
      owned.reduce((sum, segment) => sum + segmentQuantity(segment), 0).toFixed(6),
    );
    const over = Number((total - target.pending).toFixed(6));
    if (over <= 0) return [];
    const lineName = (segment: DistributionSegment) =>
      target.lines.find((line) => String(line.id) === segment.lineId)?.name ?? t.noLine;
    const parts = owned
      .filter((segment) => segmentQuantity(segment) > 0)
      .map((segment) => `${lineName(segment)} ${qty(segmentQuantity(segment), target.unit)}`);
    const prefix = targets.length > 1 ? `${target.orderNo ?? target.label} ` : '';
    return [
      {
        owner: target.id,
        title: t.over(prefix, limitLabel(target), qty(over, target.unit)),
        detail:
          parts.length > 1
            ? `${parts.join(' + ')} = ${qty(total, target.unit)}`
            : t.overDetail(
                qty(total, target.unit),
                limitLabel(target),
                qty(target.pending, target.unit),
              ),
      },
    ];
  });

export const shortageMessage = (
  targets: readonly DistributionTarget[],
  shortage: CapacityShortage,
): { title: string; detail: string } => {
  const target = targets.find((item) => item.id === shortage.owner);
  const unit = target?.unit ?? '';
  const prefix = targets.length > 1 && target ? `${target.orderNo ?? target.label} ` : '';
  const lineName = target?.lines.find((line) => String(line.id) === shortage.lineId)?.name;
  const where = lineName ? t.lineOf(lineName) : '';
  return {
    title: (shortage.byLot ? t.lotShortage : t.shortage)(
      `${prefix}${where}`,
      qty(shortage.capacity, unit),
      qty(shortage.quantity, unit),
    ),
    detail: t.shortageDetail,
  };
};

export const availableFromTag = (busyUntil: number): { label: string; hint: string } => {
  const [date = '', time = ''] = new Date(busyUntil * 1000).toISOString().split('T');
  const at = `${date.slice(5).replace('-', '.')} ${time.slice(0, 5)}`;
  return { label: t.availableFrom(at), hint: t.previousPlanEnds(at) };
};

export const changeoverTag = (change: CellChangeover): string =>
  `${change.purge && change.moldChange ? t.moldAndPurge : change.purge ? t.purge : t.moldChange} ${durationText(change.seconds)}`;

export const durationText = (seconds: number): string => {
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return (
    [hours ? t.hours(hours) : '', rest ? t.minutes(rest) : ''].filter(Boolean).join(' ') ||
    t.zeroMinutes
  );
};
