import { messages } from '@omf-mes/i18n';
import { formatQty } from './process-model';
import type { StandardCycle } from './segmented-distribution-model';

const t = messages.erpWoMaster.cycleTime;

export const cycleTimeText = (cycle: StandardCycle | null, unit: string): string => {
  if (cycle === null) return messages.erpWoMaster.common.notSet;
  const per =
    cycle.qty === 1
      ? unit === 'EA'
        ? t.onePiece
        : unit
      : unit === 'EA'
        ? t.pieces(formatQty(cycle.qty))
        : `${formatQty(cycle.qty)} ${unit}`;
  return t.perUnit(formatQty(cycle.seconds), per);
};

export function CycleTimeSummary({ cycle, unit }: { cycle: StandardCycle | null; unit: string }) {
  return (
    <div className="erp-wo-cycle-time-inline">
      <span>{t.label}</span>
      <strong>{cycleTimeText(cycle, unit)}</strong>
    </div>
  );
}
