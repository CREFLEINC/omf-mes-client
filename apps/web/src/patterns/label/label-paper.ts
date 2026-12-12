import { useEffect, useState } from 'react';

import { labelMediaShell } from '../pop-label-media';
import type { LabelPaperSize } from './sheet';

export const readLabelPaper = async (
  shellPrinterName?: string | null,
): Promise<LabelPaperSize | null> => {
  const shell = labelMediaShell();

  if (shell === null) return null;

  try {
    const state = await shell.read(shellPrinterName ?? undefined);

    return { widthMm: state.media.widthMm, heightMm: state.media.heightMm };
  } catch {
    return null;
  }
};

export const useLabelPaper = (shellPrinterName?: string | null): LabelPaperSize | null => {
  const [paper, setPaper] = useState<LabelPaperSize | null>(null);

  useEffect(() => {
    let alive = true;

    void readLabelPaper(shellPrinterName).then((next) => {
      if (alive) setPaper(next);
    });

    return () => {
      alive = false;
    };
  }, [shellPrinterName]);

  return paper;
};
