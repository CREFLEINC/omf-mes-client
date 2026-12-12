import type { ApiError } from '@omf-mes/api-client';
import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { SaveErrorBanner } from '../../patterns/master';

const t = messages.usersRoles;

export const LAST_ADMIN_CODE = 'LAST_ADMIN';

export interface PermissionSaveBannerProps {
  error: ApiError | null;
}

const isLastAdmin = (error: ApiError): boolean =>
  'errors' in error && error.errors.some((item) => item.code === LAST_ADMIN_CODE);

export const PermissionSaveBanner = ({ error }: PermissionSaveBannerProps): ReactNode => {
  if (error === null) return null;

  if (!isLastAdmin(error)) return <SaveErrorBanner error={error} />;

  return (
    <AlertBanner variant="error" title={t.permission.lastAdmin.title}>
      {t.permission.lastAdmin.description}
    </AlertBanner>
  );
};
