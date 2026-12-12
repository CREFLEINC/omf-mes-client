import { AlertBanner, Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';

import { LOGIN_PATH, resolveSignedInPath, type SessionRedirectState } from './return-path';
import { useSession } from './session-context';

const t = messages.session;

const SessionGate = ({ children }: { children: ReactNode }) => (
  <main className="session-gate">{children}</main>
);

const RestoringNotice = () => (
  <SessionGate>
    <p role="status">{t.restoring}</p>
  </SessionGate>
);

const UnknownNotice = ({ onRetry }: { onRetry: () => void }) => (
  <SessionGate>
    <AlertBanner
      variant="warning"
      title={t.unknown.title}
      action={
        <Button variant="text" size="sm" onClick={onRetry}>
          {t.unknown.retry}
        </Button>
      }
    >
      {t.unknown.body}
    </AlertBanner>
  </SessionGate>
);

export const RequireSession = ({ children }: { children: ReactNode }) => {
  const { status, endedBySignOut, previousUserId, retryRestore } = useSession();
  const location = useLocation();

  if (status === 'restoring') return <RestoringNotice />;
  if (status === 'unknown') return <UnknownNotice onRetry={retryRestore} />;

  if (status === 'anonymous' && endedBySignOut) return <Navigate to={LOGIN_PATH} replace />;

  if (status === 'anonymous') {
    const state: SessionRedirectState = {
      from: `${location.pathname}${location.search}`,
      ...(previousUserId === null ? {} : { userId: previousUserId }),
    };

    return <Navigate to={LOGIN_PATH} replace state={state} />;
  }

  return children;
};

export const GuestOnly = ({ children }: { children: ReactNode }) => {
  const { status, session } = useSession();
  const location = useLocation();

  if (status === 'restoring') return <RestoringNotice />;

  if (status === 'authenticated' && session !== null)
    return <Navigate to={resolveSignedInPath(location.state, session)} replace />;

  return children;
};
