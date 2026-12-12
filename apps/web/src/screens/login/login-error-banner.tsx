import { AlertBanner, Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import type { LoginOutcome } from './login-outcome';

const t = messages.login;

interface BannerContent {
  title: string;
  body: string;
  canRetry: boolean;
}

const toContent = (outcome: LoginOutcome): BannerContent => {
  switch (outcome.kind) {
    case 'credentials':
      return { title: t.banner.credentialsTitle, body: t.banner.credentials, canRetry: false };
    case 'server':
      return { title: t.banner.serverTitle, body: t.banner.server, canRetry: true };
  }
};

export interface LoginErrorBannerProps {
  outcome: LoginOutcome;
  onRetry: () => void;
}

export const LoginErrorBanner = ({ outcome, onRetry }: LoginErrorBannerProps) => {
  const content = toContent(outcome);

  const action: ReactNode = content.canRetry ? (
    <Button variant="outlined" size="sm" onClick={onRetry}>
      {messages.common.retry}
    </Button>
  ) : undefined;

  return (
    <div className="banner-slot">
      <AlertBanner variant="error" title={content.title} action={action}>
        {content.body}
      </AlertBanner>
    </div>
  );
};
