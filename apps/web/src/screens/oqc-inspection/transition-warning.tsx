import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type { TransitionPreview } from './transition-preview';

const t = messages.oqcInspection.transition;

const DIRECTION_TEXT = {
  release: t.directionRelease,
  hold: t.directionHold,
  pending: t.directionPending,
  unknown: t.directionUnknown,
} as const;

const PICKED_DIRECTION_TEXT = {
  release: t.pickedDirectionRelease,
  hold: t.pickedDirectionHold,
  pending: t.pickedDirectionPending,
  unknown: t.directionUnknown,
} as const;

export interface TransitionWarningProps {
  preview: TransitionPreview | null;
  hasLot?: boolean;
}

export type JudgmentGuideProps = TransitionWarningProps;

export const JudgmentGuide = ({ preview, hasLot = true }: JudgmentGuideProps) => {
  if (preview === null) return null;
  const g = t.guide;

  return (
    <section className="oqc-inspection-guide" aria-label={g.title}>
      <p className="oqc-inspection-guide-line" data-tone="warning">
        <Icon name="warning" size={18} aria-hidden="true" />
        <span>
          {g.irreversible}
          <span className="oqc-inspection-guide-sub">{g.irreversibleHint}</span>
        </span>
      </p>
      <hr className="oqc-inspection-guide-divider" />
      <p className="oqc-inspection-guide-line" data-tone="info">
        <Icon name="info" size={18} aria-hidden="true" />
        <span>
          <span>{(hasLot ? DIRECTION_TEXT : PICKED_DIRECTION_TEXT)[preview.direction]}</span>{' '}
          <span>{t.pickingImpact}</span>
        </span>
      </p>
    </section>
  );
};
