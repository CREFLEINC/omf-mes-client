import { tsplBitmapCommand } from './tspl-bitmap';
import { LABEL_MARGIN, escapeTspl, qrModules, type LotLabelRasterizer } from './lot-label-tspl';

export interface LabelPaperSize {
  widthMm: number;
  heightMm: number;
}

export const PAPER_100X100: LabelPaperSize = { widthMm: 100, heightMm: 100 };
export const PAPER_100X50: LabelPaperSize = { widthMm: 100, heightMm: 50 };
export const PAPER_50X30: LabelPaperSize = { widthMm: 50, heightMm: 30 };

export const dotsOf = (millimetres: number): number => Math.round((millimetres / 25.4) * 203);

export const lineHeight = (point: number): number => Math.ceil(point * (203 / 72));

export const MIN_POINT = 7;

export const LINE_LEAD = 2;

export const RULE = 2;

export type SheetMeasure = (content: string, point: number) => number;

export const measureAscii: SheetMeasure = (content, point) =>
  Math.ceil(content.length * point * 0.5 * (203 / 72));

const NON_ASCII = /[^\x20-\x7e]/u;

export const isNonAscii = (content: string): boolean => NON_ASCII.test(content);

export interface FittedText {
  point: number;
  lines: string[];
  fits: boolean;
}

export const fittedHeight = (fitted: FittedText): number =>
  fitted.lines.length * lineHeight(fitted.point) + (fitted.lines.length - 1) * LINE_LEAD;

export const idTokens = (content: string, kind?: 'productionLot'): string[] => {
  if (kind === 'productionLot' && /^M\d{20}[A-Z0-9]{13}$/u.test(content))
    return [content.slice(0, 15), content.slice(15)];

  const tokens: string[] = [];
  let current = '';

  for (let index = 0; index < content.length; index += 1) {
    const char = content.charAt(index);
    const rest = content.slice(index);

    if (char === '-' && /^-S\d/u.test(rest) && current !== '') {
      tokens.push(current);
      current = '';
    }
    current += char;
    if ('|/_ '.includes(char) || (char === '-' && !/^-S\d/u.test(rest))) {
      tokens.push(current);
      current = '';
    }
  }
  if (current !== '') tokens.push(current);

  return tokens;
};

const wrapTokens = (
  tokens: readonly string[],
  point: number,
  max: number,
  measure: SheetMeasure,
): string[] => {
  const lines: string[] = [];
  let line = '';

  for (const token of tokens) {
    if (measure(line + token, point) <= max) {
      line += token;
      continue;
    }
    if (line !== '') lines.push(line);
    line = '';
    let rest = token;

    while (rest.length > 1 && measure(rest, point) > max) {
      let length = rest.length - 1;

      while (length > 1 && measure(rest.slice(0, length), point) > max) length -= 1;
      lines.push(rest.slice(0, length));
      rest = rest.slice(length);
    }
    line = rest;
  }
  if (line !== '') lines.push(line);

  return lines;
};

const wrapBalanced = (
  tokens: readonly string[],
  point: number,
  max: number,
  measure: SheetMeasure,
): string[] => {
  let best = wrapTokens(tokens, point, max, measure);

  if (best.length < 2) return best;

  const widest = Math.max(...tokens.map((token) => measure(token, point)));

  for (let width = max - 2; width >= widest; width -= 2) {
    const lines = wrapTokens(tokens, point, width, measure);

    if (lines.length !== best.length) break;
    best = lines;
  }

  return best;
};

export interface FitIdOptions {
  shrinkTo?: number;
  maxLines?: number;
  minPoint?: number;
  kind?: 'productionLot';
}

export const fitId = (
  content: string,
  point: number,
  max: number,
  measure: SheetMeasure,
  { shrinkTo = point, maxLines = 2, minPoint = MIN_POINT, kind }: FitIdOptions = {},
): FittedText => {
  for (let size = point; size >= shrinkTo; size -= 1)
    if (measure(content, size) <= max) return { point: size, lines: [content], fits: true };

  const tokens = idTokens(content, kind);

  for (let size = shrinkTo; size >= minPoint; size -= 1) {
    const lines = wrapBalanced(tokens, size, max, measure);

    if (lines.length <= maxLines) return { point: size, lines, fits: true };
  }

  return {
    point: minPoint,
    lines: wrapBalanced(tokens, minPoint, max, measure),
    fits: false,
  };
};

export const fitCodeList = (
  codes: readonly string[],
  point: number,
  max: number,
  measure: SheetMeasure,
  { shrinkTo = point, asciiOnly = false }: { shrinkTo?: number; asciiOnly?: boolean } = {},
): FittedText | null => {
  const printable = asciiOnly ? codes.filter((code) => !isNonAscii(code)) : codes;

  for (let shown = printable.length; shown > 0; shown -= 1) {
    const hidden = codes.length - shown;
    const listed = printable.slice(0, shown).join(', ');
    const content = hidden === 0 ? listed : `${listed} +${String(hidden)}`;

    for (let size = point; size >= shrinkTo; size -= 1)
      if (measure(content, size) <= max) return { point: size, lines: [content], fits: true };
  }

  return null;
};

export const fitName = (
  content: string,
  point: number,
  max: number,
  measure: SheetMeasure,
  { floor = point, maxLines = 2 }: { floor?: number; maxLines?: number } = {},
): FittedText => {
  const one = content.replace(/\s+/gu, ' ').trim();

  for (let size = point; size >= floor; size -= 1)
    if (measure(one, size) <= max) return { point: size, lines: [one], fits: true };

  const words = one.split(/(?<= )/u);
  const wrap = (size: number): string[] =>
    wrapTokens(words, size, max, measure).map((line) => line.trimEnd());

  for (let size = floor; size >= MIN_POINT; size -= 1) {
    const lines = wrap(size);

    if (lines.length <= maxLines) return { point: size, lines, fits: true };
  }

  const lines = wrap(MIN_POINT).slice(0, maxLines);
  const glyphs = Array.from(lines[maxLines - 1] ?? '');

  while (glyphs.length > 0 && measure(`${glyphs.join('')}…`, MIN_POINT) > max) glyphs.pop();
  lines[maxLines - 1] = `${glyphs.join('').trimEnd()}…`;

  return { point: MIN_POINT, lines, fits: true };
};

export const groupThousands = (qty: number): string =>
  String(qty).replace(/^-?\d+/u, (whole) => whole.replace(/\B(?=(?:\d{3})+$)/gu, ','));

export const sheetQty = (qty: number, uomCode: string | null): string =>
  uomCode === null || uomCode.trim() === ''
    ? groupThousands(qty)
    : `${groupThousands(qty)} ${uomCode}`;

export interface SheetText {
  field: string;
  x: number;
  y: number;
  point: number;
  content: string;
  width: number;
}

export interface SheetBar {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SheetQr {
  x: number;
  y: number;
  side: number;
  cell: number;
  content: string;
}

export interface LabelSheet {
  paper: LabelPaperSize;
  width: number;
  height: number;
  texts: SheetText[];
  bars: SheetBar[];
  qr: SheetQr;
  overflow: string[];
}

export type TextSheet = Omit<LabelSheet, 'qr'> & { qr: null };

export type AnySheet = LabelSheet | TextSheet;

export class LabelOverflowError extends Error {
  constructor(reasons: readonly string[]) {
    super(`라벨 칸에 들지 않아 인쇄하지 않았습니다: ${reasons.join(', ')}`);
    this.name = 'LabelOverflowError';
  }
}

export const isSpecPaper = (paper: LabelPaperSize): boolean =>
  [PAPER_100X100, PAPER_100X50, PAPER_50X30].some(
    (spec) => spec.widthMm === paper.widthMm && spec.heightMm === paper.heightMm,
  );

export const assertSheetFits = <Sheet extends AnySheet>(sheet: Sheet): Sheet => {
  if (sheet.overflow.length > 0 && isSpecPaper(sheet.paper))
    throw new LabelOverflowError(sheet.overflow);

  return sheet;
};

export const safeAreaOf = (paper: LabelPaperSize) => {
  const width = dotsOf(paper.widthMm);
  const height = dotsOf(paper.heightMm);

  return {
    width,
    height,
    left: LABEL_MARGIN.left,
    right: width - LABEL_MARGIN.right,
    top: LABEL_MARGIN.top,
    bottom: height - LABEL_MARGIN.bottom,
  };
};

export const createSheetDraft = (measure: SheetMeasure) => {
  const texts: SheetText[] = [];
  const bars: SheetBar[] = [];
  const overflow: string[] = [];

  const text = (
    field: string,
    x: number,
    y: number,
    point: number,
    content: string,
    align: 'left' | 'right' = 'left',
  ): SheetText => {
    const width = measure(content, point);
    const placed = { field, x: align === 'right' ? x - width : x, y, point, content, width };

    texts.push(placed);

    return placed;
  };

  const lines = (
    field: string,
    x: number,
    y: number,
    fitted: FittedText,
    align: 'left' | 'right' = 'left',
  ): number => {
    fitted.lines.forEach((line, index) => {
      text(field, x, y + index * (lineHeight(fitted.point) + LINE_LEAD), fitted.point, line, align);
    });

    return fittedHeight(fitted);
  };

  const hline = (x1: number, x2: number, y: number): void => {
    bars.push({ x: x1, y, width: x2 - x1, height: RULE });
  };
  const vline = (x: number, y1: number, y2: number): void => {
    bars.push({ x, y: y1, width: RULE, height: y2 - y1 });
  };
  const frame = (left: number, top: number, right: number, bottom: number): void => {
    hline(left, right, top);
    hline(left, right, bottom - RULE);
    vline(left, top, bottom);
    vline(right - RULE, top, bottom);
  };
  const check = (fitted: FittedText, what: string): FittedText => {
    if (!fitted.fits) overflow.push(what);

    return fitted;
  };

  return { texts, bars, overflow, text, lines, hline, vline, frame, check };
};

export const layoutWithLineCodes = <Fields extends { lineCodes?: readonly string[] }>(
  fields: Fields,
  layout: (fields: Fields) => LabelSheet,
): LabelSheet => {
  const sheet = layout(fields);

  if (sheet.overflow.length === 0 || (fields.lineCodes ?? []).length === 0) return sheet;

  const plain = layout({ ...fields, lineCodes: [] });

  return plain.overflow.length < sheet.overflow.length ? plain : sheet;
};

export const qrModulesOf = qrModules;

export const CAPTION_HEIGHT = lineHeight(7) + 3;

export interface CaptionPart {
  fitted: FittedText;
  field: string;
}

export const captionBlockHeight = (parts: readonly CaptionPart[]): number =>
  CAPTION_HEIGHT +
  parts.reduce((sum, part) => sum + fittedHeight(part.fitted), 0) +
  (parts.length - 1) * 3;

export const drawCaptionCell = (
  draft: ReturnType<typeof createSheetDraft>,
  x: number,
  y: number,
  height: number,
  caption: string,
  parts: readonly CaptionPart[],
  pad: number,
): void => {
  const block = captionBlockHeight(parts);
  let top = y + Math.max(pad, Math.floor((height - block) / 2));

  draft.text('caption', x + pad, top, 7, caption);
  top += CAPTION_HEIGHT;
  for (const part of parts) top += draft.lines(part.field, x + pad, top, part.fitted) + 3;
};

export const splitWidth = (total: number, needA: number, needB: number): [number, number] => {
  if (needA + needB <= total) {
    const a = needA + Math.floor((total - needA - needB) / 2);

    return [a, total - a];
  }
  const a = Math.round((total * needA) / (needA + needB));

  return [a, total - a];
};

const headerOf = (paper: LabelPaperSize): string[] => [
  `SIZE ${String(paper.widthMm)} mm,${String(paper.heightMm)} mm`,
  'GAP 3 mm,0 mm',
  'DIRECTION 1',
  'REFERENCE 0,0',
  'CLS',
];

const textCommand = (line: SheetText): string =>
  `TEXT ${String(line.x)},${String(line.y)},"0",0,${String(line.point)},${String(line.point)},"${escapeTspl(line.content)}"`;

const barCommand = (bar: SheetBar): string =>
  `BAR ${String(bar.x)},${String(bar.y)},${String(bar.width)},${String(bar.height)}`;

const qrCommand = (qr: SheetQr): string =>
  `QRCODE ${String(qr.x)},${String(qr.y)},M,${String(qr.cell)},A,0,M2,"${escapeTspl(qr.content)}"`;

const encodeAscii = (value: string): Uint8Array =>
  Uint8Array.from(value, (char) => char.charCodeAt(0));

const concatBytes = (parts: readonly Uint8Array[]): Uint8Array => {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;

  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }

  return bytes;
};

const qrCommands = (qr: SheetQr | null): string[] => (qr === null ? [] : [qrCommand(qr)]);

export const sheetCommands = (sheet: AnySheet): string =>
  [
    ...headerOf(sheet.paper),
    ...sheet.texts.map(textCommand),
    ...sheet.bars.map(barCommand),
    ...qrCommands(sheet.qr),
    'PRINT 1,1',
    '',
  ].join('\r\n');

type Raster = ReturnType<LotLabelRasterizer>;

export const drawOnce = (rasterize: LotLabelRasterizer) => {
  const drawn = new Map<string, Raster>();

  return (content: string, point: number): Raster => {
    const key = `${String(point)}\u0000${content}`;

    if (!drawn.has(key)) drawn.set(key, rasterize(content, lineHeight(point)));

    return drawn.get(key) ?? null;
  };
};

export const sheetMeasure = (rasterize: LotLabelRasterizer | undefined): SheetMeasure => {
  if (rasterize === undefined) return measureAscii;

  const draw = drawOnce(rasterize);

  return (content, point) => {
    if (!isNonAscii(content)) return measureAscii(content, point);

    const drawn = draw(content, point);

    return drawn === null ? measureAscii(content, point) : drawn.width;
  };
};

export const sheetBytes = (sheet: AnySheet, rasterize?: LotLabelRasterizer): Uint8Array => {
  if (rasterize === undefined) return encodeAscii(sheetCommands(sheet));

  const draw = drawOnce(rasterize);
  const crlf = encodeAscii('\r\n');
  const parts: Uint8Array[] = [encodeAscii(headerOf(sheet.paper).join('\r\n')), crlf];

  for (const line of sheet.texts) {
    const drawn = isNonAscii(line.content) ? draw(line.content, line.point) : null;

    parts.push(
      drawn === null
        ? encodeAscii(textCommand(line))
        : tsplBitmapCommand(drawn, line.x, Math.max(0, line.y - (drawn.rise ?? 0))),
      crlf,
    );
  }
  parts.push(
    encodeAscii(
      [...sheet.bars.map(barCommand), ...qrCommands(sheet.qr), 'PRINT 1,1', ''].join('\r\n'),
    ),
  );

  return concatBytes(parts);
};
