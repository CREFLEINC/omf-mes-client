import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate, useRouteError } from 'react-router';

import { ScreenLoadError } from './screen-loader';

export const useRetryScreen = (): (() => void) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pathname, search } = useLocation();
  const error = useRouteError();

  return () => {
    if (error instanceof ScreenLoadError) {
      window.location.reload();

      return;
    }

    queryClient.removeQueries({ type: 'inactive' });
    void navigate(`${pathname}${search}`, { replace: true });
  };
};
