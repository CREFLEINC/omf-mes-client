import { formatQty } from './process-model';
import type { StandardCycle } from './segmented-distribution-model';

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
