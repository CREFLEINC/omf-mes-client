import type { ApiError } from '@omf-mes/api-client';
import { AlertBanner, Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { SaveErrorBanner } from '../../patterns/master';
import { isAlreadyRequested } from './requested-lots';

const t = messages.disposalIssue;

export interface WriteErrorBannerProps {
  error: ApiError | null;
  onReload: () => void;
}

export const WriteErrorBanner = ({ error, onReload }: WriteErrorBannerProps) => {
  if (!isAlreadyRequested(error)) return <SaveErrorBanner error={error} onReload={onReload} />;

  return (
    <div className="banner-slot">
      <AlertBanner
        variant="error"
        action={
          <Button variant="outlined" size="sm" onClick={onReload}>
            {messages.conflict.reloadAction}
          </Button>
        }
      >
        {t.errors.alreadyRequested}
      </AlertBanner>
    </div>
  );
};
