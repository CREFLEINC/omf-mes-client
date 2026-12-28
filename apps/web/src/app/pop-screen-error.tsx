import { recordScreenError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect } from 'react';
import { useLocation, useNavigate, useRouteError } from 'react-router';

import { usePopIdentity } from '../patterns/pop-identity';
import { POP_HOME_PATH } from '../patterns/pop-screen-catalog';
import { PuButton, PuEmpty } from '../patterns/pop-uniform';
import { usePopViewMode } from '../patterns/pop-view-mode';
import { useRetryScreen } from './screen-retry';

const t = messages.popChrome.screenError;

const useLogRouteError = (): void => {
  const error = useRouteError();
  useEffect(() => {
    console.error(error);
    recordScreenError(error);
  }, [error]);
};

export const PopScreenError = () => {
  useLogRouteError();
  const retry = useRetryScreen();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isPc = usePopViewMode(usePopIdentity().warehouseId) === 'pc';

  return (
    <div className="pop-screen-error">
      <PuEmpty icon="warn" title={t.title} hint={t.hint}>
        <div className="pop-screen-error__actions">
          <PuButton variant="primary" onClick={retry}>
            {t.retry}
          </PuButton>
          {!isPc && pathname !== POP_HOME_PATH && (
            <PuButton
              onClick={() => {
                void navigate(POP_HOME_PATH);
              }}
            >
              {t.home}
            </PuButton>
          )}
        </div>
      </PuEmpty>
    </div>
  );
};

export const PopCrash = () => {
  useLogRouteError();

  return (
    <div className="pop-screen-error pop-screen-error--full">
      <PuEmpty icon="warn" title={t.title} hint={t.hint}>
        <div className="pop-screen-error__actions">
          <PuButton
            variant="primary"
            onClick={() => {
              window.location.reload();
            }}
          >
            {t.restart}
          </PuButton>
        </div>
      </PuEmpty>
    </div>
  );
};

export const PopTerminalRevoked = ({
  message,
  onRegister,
}: {
  message: string;
  onRegister: () => void;
}) => {
  const revoked = messages.popChrome.terminalRevoked;

  return (
    <div className="pop-screen-error pop-screen-error--full" role="alert">
      <PuEmpty icon="warn" title={revoked.title} hint={message}>
        <div className="pop-screen-error__actions">
          <PuButton variant="primary" onClick={onRegister}>
            {revoked.register}
          </PuButton>
        </div>
      </PuEmpty>
    </div>
  );
};
