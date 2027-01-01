import { useEffect, useRef, useState } from 'react';

import { useServerReachable } from './online-status';

export const LIST_REFRESH_MS = 10_000;

interface RefreshableList {
  isPending: boolean;
  refetch: (options: { cancelRefetch: boolean }) => Promise<unknown>;
}

export const useListRefresh = (
  { isPending, refetch }: RefreshableList,
  refreshOnOpen = false,
): boolean => {
  const active = useServerReachable() && !isPending;
  const [wasLoaded] = useState(!isPending);
  const latest = useRef(refetch);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    latest.current = refetch;
  });

  useEffect(() => {
    if (wasLoaded && refreshOnOpen) void latest.current({ cancelRefetch: false });
  }, [wasLoaded, refreshOnOpen]);

  useEffect(() => {
    if (!active) return;

    let stopped = false;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      setRefreshing(true);
      void latest.current({ cancelRefetch: false }).finally(() => {
        if (!stopped) setRefreshing(false);
      });
    }, LIST_REFRESH_MS);

    return () => {
      stopped = true;
      setRefreshing(false);
      window.clearInterval(timer);
    };
  }, [active]);

  return refreshing;
};
