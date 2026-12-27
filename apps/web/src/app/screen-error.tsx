import { Button, EmptyState, Icon } from '@crefle/web-ui';
import { recordScreenError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useEffect } from 'react';
import { useRouteError } from 'react-router';

import { useRetryScreen } from './screen-retry';

import './screen-error.css';

const t = messages.httpError;

const useLogRouteError = (): void => {
  const error = useRouteError();
  useEffect(() => {
    console.error(error);
    recordScreenError(error);
  }, [error]);
};

const warning = <Icon name="error" size={40} />;

export const ScreenError = () => {
  useLogRouteError();
  const retry = useRetryScreen();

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
      />
    </div>
  );
};

export const AppCrash = () => {
  useLogRouteError();

  return (
    <div className="screen-error screen-error--full" role="alert">
      <EmptyState
        size="lg"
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
