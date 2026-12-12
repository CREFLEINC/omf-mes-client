import type { CSSProperties } from 'react';

export const rowNumberStyle = (lastNo: number): CSSProperties =>
  ({
    '--row-no-digits': Math.max(2, String(Math.max(0, Math.trunc(lastNo))).length),
  }) as CSSProperties;
