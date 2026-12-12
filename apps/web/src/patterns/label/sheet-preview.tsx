import { encodeQr } from '@omf-mes/ui';
import { useMemo } from 'react';

import { lineHeight, type LabelSheet } from './sheet';

const STRONG = new Set(['itemCode', 'qty', 'aliasName']);

export const SheetPreview = ({
  sheet,
  label,
  className,
}: {
  sheet: LabelSheet;
  label: string;
  className?: string;
}) => {
  const qr = useMemo(() => encodeQr(sheet.qr.content), [sheet.qr.content]);
  const cell = sheet.qr.side / qr.size;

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
        {qr.modules.flatMap((row, y) =>
          row.map((isDark, x) =>
            isDark ? (
              <rect
                key={`${String(x)}-${String(y)}`}
                x={sheet.qr.x + x * cell}
                y={sheet.qr.y + y * cell}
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
          y={text.y}
          dominantBaseline="text-before-edge"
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
