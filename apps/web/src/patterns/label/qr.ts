
import { encodeQr } from '@omf-mes/ui';

import { fillRect, type LabelBitmap } from './bitmap';

export const QUIET_ZONE = 4;

export const drawQr = (
  bitmap: LabelBitmap,
  payload: string,
  x: number,
  y: number,
  box: number,
): void => {
  const matrix = encodeQr(payload);
  const withQuiet = matrix.size + QUIET_ZONE * 2;
  const cell = Math.max(1, Math.floor(box / withQuiet));
  const drawn = withQuiet * cell;
  const originX = x + Math.floor((box - drawn) / 2) + QUIET_ZONE * cell;
  const originY = y + Math.floor((box - drawn) / 2) + QUIET_ZONE * cell;

  for (const [row, cells] of matrix.modules.entries()) {
    for (const [column, isDark] of cells.entries()) {
      if (!isDark) continue;

      fillRect(bitmap, originX + column * cell, originY + row * cell, cell, cell);
    }
  }
};
