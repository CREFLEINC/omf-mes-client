import { encodeQr } from '@omf-mes/ui';
import { useMemo } from 'react';

import { HANGUL_FONT_FAMILY } from './lot-label-tspl';
import { isNonAscii, lineHeight, type AnySheet } from './sheet';
import { PRINTER_FONT } from './tspl-preview';

const STRONG = new Set(['itemCode', 'qty', 'qtyUnit', 'aliasName']);

const BASELINE_RATIO = 0.8;

export const SheetPreview = ({
  sheet,
  label,
  className,
}: {
  sheet: AnySheet;
  label: string;
  className?: string;
}) => {
  const content = sheet.qr?.content ?? null;
  const qr = useMemo(() => (content === null ? null : encodeQr(content)), [content]);
  const origin = sheet.qr ?? { x: 0, y: 0, side: 0 };
  const cell = qr === null ? 0 : origin.side / qr.size;

  return (
    <svg
      className={className}
      viewBox={`0 0 ${String(sheet.width)} ${String(sheet.height)}`}
      role="img"
      aria-label={label}
    >
      <rect width={sheet.width} height={sheet.height} rx={8} fill="#fff" stroke="#c9c9cf" />
      {sheet.bars.map((bar, index) => (
        <rect
          key={`bar-${String(index)}`}
          x={bar.x}
          y={bar.y}
          width={bar.width}
          height={bar.height}
          fill="#000"
        />
      ))}
      <g fill="#000">
        {(qr?.modules ?? []).flatMap((row, y) =>
          row.map((isDark, x) =>
            isDark ? (
              <rect
                key={`${String(x)}-${String(y)}`}
                x={origin.x + x * cell}
                y={origin.y + y * cell}
                width={cell + 0.3}
                height={cell + 0.3}
              />
            ) : null,
          ),
        )}
      </g>
      {sheet.texts.map((text, index) => (
        <text
          key={`text-${String(index)}`}
          x={text.x}
          y={text.y + lineHeight(text.point) * BASELINE_RATIO}
          fontFamily={isNonAscii(text.content) ? HANGUL_FONT_FAMILY : PRINTER_FONT}
          fontSize={lineHeight(text.point)}
          fontWeight={STRONG.has(text.field) ? 700 : text.field === 'caption' ? 400 : 600}
          textLength={text.width}
          lengthAdjust="spacingAndGlyphs"
          fill={text.field === 'caption' ? '#333' : '#000'}
        >
          {text.content}
        </text>
      ))}
    </svg>
  );
};
