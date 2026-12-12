import { formatQty } from './process-model';
import type {
  CapacityShortage,
  CellChangeover,
  DistributionSegment,
  DistributionTarget,
} from './segmented-distribution-model';

const qty = (value: number, unit: string) =>
  `${formatQty(Number(value.toFixed(6)))} ${unit}`.trim();

export const segmentQuantity = (segment: DistributionSegment): number =>
  Number(segment.quantity) || 0;

export const limitLabel = (target: DistributionTarget): string =>
  target.availableQty !== undefined && target.pending < target.availableQty
    ? '이번 계획 수량'
    : '남은 수량';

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
      target.lines.find((line) => String(line.id) === segment.lineId)?.name ?? '생산 라인 미선택';
    const parts = owned
      .filter((segment) => segmentQuantity(segment) > 0)
      .map((segment) => `${lineName(segment)} ${qty(segmentQuantity(segment), target.unit)}`);
    const prefix = targets.length > 1 ? `${target.orderNo ?? target.label} ` : '';
    return [
      {
        owner: target.id,
        title: `${prefix}분배 수량이 ${limitLabel(target)}보다 ${qty(over, target.unit)} 많습니다.`,
        detail:
          parts.length > 1
            ? `${parts.join(' + ')} = ${qty(total, target.unit)}`
            : `분배 ${qty(total, target.unit)}, ${limitLabel(target)} ${qty(target.pending, target.unit)}`,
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
  const where = lineName ? `생산 라인 ${lineName}의 ` : '';
  return {
    title: `${prefix}${where}기간 안 최대 생산 가능 수량이 ${qty(shortage.capacity, unit)}라 ${qty(shortage.quantity, unit)}를 분배하지 못했습니다.`,
    detail: '분배 기간을 늘리거나 생산 라인을 추가해 주세요.',
  };
};

export const changeoverTag = (change: CellChangeover): string =>
  `${change.purge && change.moldChange ? '금형 교체, 퍼징' : change.purge ? '퍼징' : '금형 교체'} ${durationText(change.seconds)}`;

export const durationText = (seconds: number): string => {
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours}시간` : '', rest ? `${rest}분` : ''].filter(Boolean).join(' ') || '0분';
};
