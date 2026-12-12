import { AlertBanner } from '@crefle/web-ui';
import type { ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { SaveErrorBanner } from '../../patterns/master';

const t = messages.inspectionStandard;

const KNOWN_CODES: Record<string, string> = {
  CONFIRMED_VERSION_REQUIRED: t.serverErrors.confirmedVersionRequired,
  LINE_REQUIRED: t.serverErrors.lineRequired,
};

const BannerLines = ({ lines }: { lines: string[] }): ReactNode => {
  if (lines.length <= 1) return lines[0] ?? null;

  return (
    <ul>
      {lines.map((line, index) => (
        <li key={`${String(index)}-${line}`}>{line}</li>
      ))}
    </ul>
  );
};

export interface PlanActionBannerProps {
  error: ApiError | null;
  onReload?: () => void;
}

export const PlanActionBanner = ({ error, onReload }: PlanActionBannerProps) => {
  if (error === null) return null;

  if (error.kind === 'validation') {
    const lines: string[] = [];

    for (const item of error.errors) {
      const known = KNOWN_CODES[item.code];

      if (known !== undefined) lines.push(known);
      else if (item.message !== '') lines.push(item.message);
    }

    if (lines.length > 0) {
      return (
        <div className="banner-slot">
          <AlertBanner variant="error" title={messages.httpError.title}>
            <BannerLines lines={lines} />
          </AlertBanner>
        </div>
      );
    }
  }

  return <SaveErrorBanner error={error} onReload={onReload} />;
};
