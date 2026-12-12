import { AlertBanner, Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { splitInvalidErrors, type ChangeOutcome } from './change-outcome';

const t = messages.passwordChange;

export interface BannerContent {
  title: string;
  lines: string[];
  canRetry: boolean;
}

export const toBannerContent = (outcome: ChangeOutcome): BannerContent | null => {
  switch (outcome.kind) {
    case 'currentMismatch':
      return null;
    case 'invalid': {
      const { fieldErrors, bannerLines } = splitInvalidErrors(outcome.errors);

      if (bannerLines.length > 0) {
        return { title: t.banner.failureTitle, lines: bannerLines, canRetry: false };
      }

      if (Object.keys(fieldErrors).length > 0) return null;

      return {
        title: t.banner.failureTitle,
        lines: [messages.httpError.description],
        canRetry: true,
      };
    }
    case 'network':
      return {
        title: t.banner.unconfirmedTitle,
        lines: [t.banner.networkUnconfirmed],
        canRetry: true,
      };
    case 'unknown':
      return {
        title: t.banner.unconfirmedTitle,
        lines: [messages.httpError.description],
        canRetry: true,
      };
  }
};

export interface ChangeErrorBannerProps {
  outcome: ChangeOutcome;
  onRetry: () => void;
}

export const ChangeErrorBanner = ({ outcome, onRetry }: ChangeErrorBannerProps) => {
  const content = toBannerContent(outcome);

  if (content === null) return null;

  const action: ReactNode = content.canRetry ? (
    <Button variant="outlined" size="sm" onClick={onRetry}>
      {messages.common.retry}
    </Button>
  ) : undefined;

  return (
    <div className="banner-slot">
      <AlertBanner variant="error" title={content.title} action={action}>
        {content.lines.join(' ')}
      </AlertBanner>
    </div>
  );
};
