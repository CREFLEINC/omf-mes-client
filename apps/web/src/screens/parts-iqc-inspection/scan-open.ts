import { useEffect, useRef, useState } from 'react';

export type ScanOpen = { requestId: number; lotId: number | null; key: number };

export const useScanOpen = (selectedId: number | null) => {
  const [scanOpen, setScanOpen] = useState<ScanOpen | null>(null);
  const previousId = useRef(selectedId);
  useEffect(() => {
    const moved = previousId.current !== selectedId;
    previousId.current = selectedId;
    if (moved && scanOpen !== null && scanOpen.requestId !== selectedId) setScanOpen(null);
  }, [scanOpen, selectedId]);
  return { scanOpen, setScanOpen };
};
