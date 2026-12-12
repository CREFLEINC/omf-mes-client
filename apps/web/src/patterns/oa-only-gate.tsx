import { AlertBanner, Breadcrumb, PageHeader } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { useOaAccess, usePlantMode } from './oa-access';
import { usePageHub } from './page-hub';

export interface OaOnlyGateProps {
  title: string;
  breadcrumbRoot: string;
  children: ReactNode;
}

export const OaOnlyGate = ({ title, breadcrumbRoot, children }: OaOnlyGateProps) => {
  const access = useOaAccess();
  const plantMode = usePlantMode();
  const hub = usePageHub();
  if (access === 'oa' || access === 'unknown') return <>{children}</>;
  return (
    <>
      {hub === null && (
        <PageHeader
          title={title}
          breadcrumb={
            <Breadcrumb
              items={[{ label: breadcrumbRoot }, { label: title }]}
              aria-label={messages.common.shell.breadcrumb}
            />
          }
        />
      )}
      {access === 'checking' ? (
        <p className="field-note">{messages.common.oaOnly.checking}</p>
      ) : (
        <AlertBanner variant="info">
          {plantMode.mixed ? messages.common.oaOnly.partsModeNotice : messages.common.oaOnly.notice}
        </AlertBanner>
      )}
    </>
  );
};
