import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

export const useResetAfterSend = (queuedCount: number, queryKey: QueryKey): void => {
  const queryClient = useQueryClient();
  const before = useRef(queuedCount);
  const key = useRef(queryKey);
  key.current = queryKey;

  useEffect(() => {
    const left = queuedCount < before.current;
    before.current = queuedCount;

    if (left) void queryClient.resetQueries({ queryKey: key.current });
  }, [queryClient, queuedCount]);
};
