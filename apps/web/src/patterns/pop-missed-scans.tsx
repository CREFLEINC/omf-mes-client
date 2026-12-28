import { messages } from '@omf-mes/i18n';

import { PuButton, PuNote } from './pop-uniform';

const t = messages.popUniform.scan;

export const PopMissedScans = ({
  codes,
  onDismiss,
}: {
  codes: readonly string[];
  onDismiss: () => void;
}) =>
  codes.length === 0 ? null : (
    <PuNote
      tone="bad"
      live
      action={
        <PuButton size="sm" onClick={onDismiss}>
          {t.dismissMissed}
        </PuButton>
      }
    >
      {t.missed(codes.length, codes.join(', '))}
    </PuNote>
  );
