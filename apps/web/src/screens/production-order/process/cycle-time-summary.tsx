import { formatQty } from './process-model';
import type { StandardCycle } from './segmented-distribution-model';

/**
 * 표준 C/T 값 글자 — 기준 수량이 1이면 「12초/개」, 4면 「60초/4개」(EA 가 아니면 「60초/4 KG」). 정해지지 않았으면 「미설정」.
 */
export const cycleTimeText = (cycle: StandardCycle | null, unit: string): string => {
  if (cycle === null) return '미설정';
  const per =
    cycle.qty === 1
      ? unit === 'EA'
        ? '개'
        : unit
      : unit === 'EA'
        ? `${formatQty(cycle.qty)}개`
        : `${formatQty(cycle.qty)} ${unit}`;
  return `${formatQty(cycle.seconds)}초/${per}`;
};

export function CycleTimeSummary({ cycle, unit }: { cycle: StandardCycle | null; unit: string }) {
  return (
    <div className="erp-wo-cycle-time-inline">
      <span>표준 C/T</span>
      <strong>{cycleTimeText(cycle, unit)}</strong>
    </div>
  );
}
