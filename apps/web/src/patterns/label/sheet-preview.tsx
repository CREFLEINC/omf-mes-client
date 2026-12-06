import { encodeQr } from '@omf-mes/ui';
import { useMemo } from 'react';

import { lineHeight, type LabelSheet } from './sheet';

/** 굵게 그리는 칸 — 품목코드 · 수량 · 별칭(종이에서 가장 크게 나오는 값). 나머지 글도 내장 글꼴은 굵다. */
const STRONG = new Set(['itemCode', 'qty', 'aliasName']);

/**
 * 라벨 한 장(`LabelSheet`)을 **종이와 같은 자리**에 그린다 — 인쇄와 같은 자리 셈(`layout…Sheet`)을 받으므로 줄 크기 ·
 * 줄 바꿈 · 선 · QR 자리가 종이와 같다.
 *
 * ⭐ QR 은 실제 격자(식별번호)를 그린다 — 휴대폰으로 찍어 읽히는지 볼 수 있다.
 * ⚠ 글자 모양은 프린터 내장 글꼴과 같지 않다 — 화면 글꼴을 잰 폭(`width`)에 맞춰 눌러 그린다.
 */
export const SheetPreview = ({
  sheet,
  label,
  className,
}: {
  sheet: LabelSheet;
  /** 읽어 주는 이름(보통 식별번호). */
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
