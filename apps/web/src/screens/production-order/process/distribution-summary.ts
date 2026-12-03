/**
 * 자동 분배 요약 — 분배 수량과 미계획 수량, 넘친 까닭(사용자 지시 2026-12-02 「분배 수량이 이번 분배 가능 수량을 초과했습니다.
 * 이 안내가 뜰 때, 이유가 함께 표시되도록」 · 「미계획 수량, 분배 수량 합계, 미분배 수량 더 눈에 띄도록」).
 */
import { formatQty } from './process-model';
import type {
  CapacityShortage,
  CellChangeover,
  DistributionSegment,
  DistributionTarget,
} from './segmented-distribution-model';

const qty = (value: number, unit: string) =>
  `${formatQty(Number(value.toFixed(6)))} ${unit}`.trim();

/** 조건의 분배 수량 — 적용 전 조건만. 숫자가 아니면 0. */
export const segmentQuantity = (segment: DistributionSegment): number =>
  Number(segment.quantity) || 0;

/** 분배 한도의 이름 — 다건 화면에서 이번 계획 수량을 줄였으면 「이번 계획 수량」, 아니면 「남은 수량」(사용자 지시 2026-12-03). */
export const limitLabel = (target: DistributionTarget): string =>
  target.availableQty !== undefined && target.pending < target.availableQty
    ? '이번 계획 수량'
    : '남은 수량';

export interface OverLimit {
  owner: string;
  /** 「분배 수량이 남은 수량보다 500 EA 많습니다.」 */
  title: string;
  /** 「production-line-1 2,000 EA + production-line-2 500 EA = 2,500 EA」 */
  detail: string;
}

/**
 * 분배 수량이 한도를 넘은 ERP W/O 마다 까닭 — 어느 라인에 몇씩 나눠 얼마가 되었는지 식으로 보인다.
 * 다건이면 제목 앞에 ERP W/O 번호를 붙인다.
 */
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

/** 최대 수량이 모자란 까닭 — 「기간 안 최대 생산 가능 수량이 1,560 EA라 440 EA를 분배하지 못했습니다.」 */
export const shortageMessage = (
  targets: readonly DistributionTarget[],
  shortage: CapacityShortage,
): { title: string; detail: string } => {
  const target = targets.find((item) => item.id === shortage.owner);
  const unit = target?.unit ?? '';
  const prefix = targets.length > 1 && target ? `${target.orderNo ?? target.label} ` : '';
  /* 어느 생산 라인에서 모자랐는지 — 「생산 라인 L1의 기간 안 …」(사용자 지시 2026-12-02). 라인을 모르면 뺀다. */
  const lineName = target?.lines.find((line) => String(line.id) === shortage.lineId)?.name;
  const where = lineName ? `생산 라인 ${lineName}의 ` : '';
  return {
    title: `${prefix}${where}기간 안 최대 생산 가능 수량이 ${qty(shortage.capacity, unit)}라 ${qty(shortage.quantity, unit)}를 분배하지 못했습니다.`,
    detail: '분배 기간을 늘리거나 생산 라인을 추가해 주세요.',
  };
};

/** 교대 길이 — 「13시간」 「11시간 40분」. */
/** 칸에서 뺀 생산 전환 — 「퍼징 15분」, 「금형 교체 30분」, 둘 다면 「금형 교체, 퍼징 45분」. */
export const changeoverTag = (change: CellChangeover): string =>
  `${change.purge && change.moldChange ? '금형 교체, 퍼징' : change.purge ? '퍼징' : '금형 교체'} ${durationText(change.seconds)}`;

export const durationText = (seconds: number): string => {
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours}시간` : '', rest ? `${rest}분` : ''].filter(Boolean).join(' ') || '0분';
};
