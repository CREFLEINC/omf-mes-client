import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

const t = messages.screenPatterns.actionBar;

export interface ActionBarProps {
  remaining: string | null;
  remainingLink?: ReactNode;
  remainingId: string;
  leading?: ReactNode;
  children: ReactNode;
}

export const ActionBar = ({
  remaining,
  remainingLink,
  remainingId,
  leading,
  children,
}: ActionBarProps) => (
  <div className="action-bar" role="region" aria-label={t.region}>
    <div className="action-bar-left">
      <p className="action-bar-remaining" id={remainingId} aria-live="polite">
        {remaining}
        {remainingLink !== undefined && remaining !== null && (
          <span className="action-bar-link">{remainingLink}</span>
        )}
      </p>
      {leading}
    </div>
    <div className="action-bar-actions">{children}</div>
  </div>
);
