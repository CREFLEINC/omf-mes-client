import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { PuActionBar, PuButton } from '../../patterns/pop-uniform';

const t = messages.workStart.actions;

export interface ActionBarProps {
  mode: 'start' | 'resume' | 'restart' | 'checking' | 'continue';
  isBlocked: boolean;
  isSaving: boolean;
  onSubmit: () => void;
  describedBy: string;
  leading?: ReactNode;
  secondary?: ReactNode;
}

export const ActionBar = ({
  mode,
  isBlocked,
  isSaving,
  onSubmit,
  describedBy,
  leading,
  secondary,
}: ActionBarProps) => (
  <PuActionBar lead={leading}>
    {secondary}
    <PuButton
      variant="primary"
      disabled={isBlocked || isSaving}
      aria-describedby={describedBy}
      onClick={onSubmit}
    >
      {isSaving ? t.starting : mode === 'continue' ? t.continueToSession : t[mode]}
    </PuButton>
  </PuActionBar>
);
