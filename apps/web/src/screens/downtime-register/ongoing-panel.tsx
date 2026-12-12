import { messages } from '@omf-mes/i18n';

import { PuButton, PuChip, PuNote } from '../../patterns/pop-uniform';

import { toClockLabel } from './formatting';
import type { DowntimeView } from '../../patterns/pop-ongoing-downtime';

const t = messages.downtimeRegister;

export interface OngoingPanelProps {
  downtime: DowntimeView | null;
  isPending: boolean;
  canClose: boolean;
  onClose: () => void;
}

export const OngoingPanel = ({ downtime, isPending, canClose, onClose }: OngoingPanelProps) => {
  if (isPending) return <PuNote>{t.ongoing.loading}</PuNote>;

  if (downtime === null) return null;

  const startedLabel = toClockLabel(downtime.startedAt) ?? downtime.startedAt;
  const name = downtime.reasonName ?? downtime.reasonCode;

  return (
    <section className="dt-ongo" aria-label={t.ongoing.title}>
      <div className="dt-ongo-line">
        <span className="dt-ongo-head">
          <b className="dt-ongo-t">{t.ongoing.title}</b>
          <PuChip tone="info">{t.today.ongoingRow}</PuChip>
        </span>
        <b>{t.ongoing.since(startedLabel)}</b>
        <span>{t.ongoing.reason(name)}</span>
      </div>
      <PuButton size="sm" disabled={!canClose} onClick={onClose}>
        {t.ongoing.close}
      </PuButton>
    </section>
  );
};
