import { useId, useMemo } from 'react';

import { encodeQr } from './qr-encode';

export interface QrCodeProps {
  value: string;
  size?: string;
  label: string;
  className?: string;
}

const QUIET_ZONE = 4;

export const QrCode = ({ value, size = '12rem', label, className }: QrCodeProps) => {
  const titleId = useId();
  const matrix = useMemo(() => encodeQr(value), [value]);
  const span = matrix.size + QUIET_ZONE * 2;

  const cells: string[] = [];

  for (let row = 0; row < matrix.size; row += 1) {
    for (let col = 0; col < matrix.size; col += 1) {
      if (matrix.modules[row]?.[col] === true) {
        cells.push(`M${String(col + QUIET_ZONE)} ${String(row + QUIET_ZONE)}h1v1h-1z`);
      }
    }
  }

  return (
    <svg
      className={className}
      role="img"
      aria-labelledby={titleId}
      viewBox={`0 0 ${String(span)} ${String(span)}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
    >
      <title id={titleId}>{label}</title>
      <rect width={span} height={span} fill="#ffffff" />
      <path d={cells.join('')} fill="#000000" />
    </svg>
  );
};
