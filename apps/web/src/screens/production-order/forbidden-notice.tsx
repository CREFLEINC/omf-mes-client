import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { ApiRequestError } from '../../patterns/request';

const t = messages.erpWorkOrderFlow.access;

export const isForbidden = (error: unknown): boolean =>
  error instanceof ApiRequestError && error.httpStatus === 403;

export const ForbiddenNotice = ({ menuPath }: { menuPath: string | null }) => (
  <AlertBanner variant="error" title={t.forbiddenTitle}>
    {menuPath === null ? t.forbiddenNoMenu : t.forbidden(menuPath)}
  </AlertBanner>
);
