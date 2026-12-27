import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';

export const useRetryScreen = (): (() => void) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pathname, search } = useLocation();

  return () => {
    queryClient.removeQueries({ type: 'inactive' });
    void navigate(`${pathname}${search}`, { replace: true });
  };
};
