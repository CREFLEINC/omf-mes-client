import { useEffect, useState } from 'react';

export const useObjectUrl = (blob: Blob | null | undefined): string | undefined => {
  const [url, setUrl] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (blob === null || blob === undefined) {
      setUrl(undefined);
      return undefined;
    }

    const created = URL.createObjectURL(blob);

    setUrl(created);

    return () => {
      URL.revokeObjectURL(created);
    };
  }, [blob]);

  return url;
};
