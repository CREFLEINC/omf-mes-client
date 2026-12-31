import { useEffect, useState } from 'react';

const SETTLE_MS = 250;

export const useSettled = (term: string): string => {
  const [settled, setSettled] = useState(term);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(term);
    }, SETTLE_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [term]);

  return settled;
};
