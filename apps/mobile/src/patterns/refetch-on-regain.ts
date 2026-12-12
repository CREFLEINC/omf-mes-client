import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { useServerReachable } from './online-status';

export const useRefetchOnRegain = (): void => {
  const reachable = useServerReachable();
  const queryClient = useQueryClient();
  const before = useRef(reachable);

  useEffect(() => {
    const regained = !before.current && reachable;
    before.current = reachable;

    if (!regained) {
      return;
    }

    void queryClient.refetchQueries({
      type: 'active',
      predicate: (query) => query.state.status === 'error',
    });
  }, [queryClient, reachable]);
};
