import { EmptyState, Icon } from '@crefle/web-ui';
import { recordScreenError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useLocation, useNavigate, useRouteError } from 'react-router';

import { Button } from '../patterns/button';

import './screen-error.css';

const t = messages.httpError;

const HOME_PATH = '/screens';
const SIGN_IN_PATH = '/';

const useLogRouteError = (): void => {
  const error = useRouteError();
  useEffect(() => {
    console.error(error);
    recordScreenError(error);
  }, [error]);
};

export const useRetryScreen = (): (() => void) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pathname, search } = useLocation();

  return () => {
    queryClient.removeQueries({ type: 'inactive' });
    void navigate(`${pathname}${search}`, { replace: true });
  };
};

const warning = <Icon name="error" size={40} />;

export const ScreenError = () => {
  useLogRouteError();
  const retry = useRetryScreen();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const canGoHome = pathname !== HOME_PATH && pathname !== SIGN_IN_PATH;

  return (
    <div className="screen-error" role="alert">
      <EmptyState
        icon={warning}
        title={t.screenTitle}
        description={t.screenHint}
        action={
          <Button variant="outlined" onClick={retry}>
            {messages.common.retry}
          </Button>
        }
        secondaryAction={
          canGoHome ? (
            <Button
              variant="text"
              onClick={() => {
                void navigate(HOME_PATH);
              }}
            >
              {t.screenHome}
            </Button>
          ) : undefined
        }
      />
    </div>
  );
};

export const AppCrash = () => {
  useLogRouteError();

  return (
    <div className="screen-error screen-error--full" role="alert">
      <EmptyState
        icon={warning}
        title={t.screenTitle}
        description={t.screenHint}
        action={
          <Button
            variant="outlined"
            onClick={() => {
              window.location.reload();
            }}
          >
            {t.screenRestart}
          </Button>
        }
      />
    </div>
  );
};
