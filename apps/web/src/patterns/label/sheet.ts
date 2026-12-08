/**
 * 라벨 한 장을 **선으로 나눈 표**로 짜는 자(12-04 LOT 라벨 출력 규격 · 사용자 결정 2026-12-04).
 *
 * ⭐ 자재 LOT(L01) · 생산 LOT(L02) · 위치(LOC) 라벨이 이 파일의 셈을 함께 쓴다 — 글 맞추기(줄이기 → 줄 바꾸기),
 *    선 · QR 자리, 명령(TSPL) 짜기. 라벨마다 정하는 것은 «어느 칸에 무엇을»뿐이다(`material-sheet` ·
 *    `production-sheet` · `location-sheet`).
 *
 * ⭐ **식별번호는 자르지 않는다.** 정한 크기까지 줄여 한 줄에 넣고, 안 들면 구분자 뒤에서 줄을 바꾼다. 정한 줄
 *    수를 넘으면 `overflow` 에 까닭을 남기고, 인쇄하는 쪽이 그 장을 찍지 않는다(`LabelOverflowError`). 옛 판의
 *    `~` 자르기는 없앴다(사용자 결정 2026-12-04 「줄바꿈으로」).
 * ⭐ 이름(품명 · 공급사명)은 낱말에서 줄을 바꾸고, 7pt 두 줄로도 넘치면 끝을 「…」로 줄인다 — 식별번호가
 *    아니고 QR 로 다시 찾을 수 있다.
 *
 * ⛔ **여백은 여기서 정하지 않는다** — HT800 실기에서 맞춘 `LABEL_MARGIN`(`lot-label-tspl`)을 쓴다. 표 테두리는
 *    그 여백 안쪽 경계에 긋는다.
 * ⛔ **QR 여유 칸(사방 4칸)에는 글 · 선을 두지 않는다.** 칸 자리를 셀 때 여유 칸을 포함해 센다.
 */
import { tsplBitmapCommand } from './tspl-bitmap';
import { LABEL_MARGIN, escapeTspl, qrModules, type LotLabelRasterizer } from './lot-label-tspl';

/** 라벨지 크기(mm). */
export interface LabelPaperSize {
  widthMm: number;
  heightMm: number;
}

export const PAPER_100X100: LabelPaperSize = { widthMm: 100, heightMm: 100 };
export const PAPER_100X50: LabelPaperSize = { widthMm: 100, heightMm: 50 };
export const PAPER_50X30: LabelPaperSize = { widthMm: 50, heightMm: 30 };

/** 203 dpi 점 수. */
export const dotsOf = (millimetres: number): number => Math.round((millimetres / 25.4) * 203);

/** 내장 글꼴 글자 높이(점) — point 를 203 dpi 로 옮긴다. */
export const lineHeight = (point: number): number => Math.ceil(point * (203 / 72));

/** 203 dpi 에서 이 아래는 읽히지 않는다. 50 × 30 맨 아래 식별번호 줄만 예외로 더 작게 둔다(`minPoint`). */
export const MIN_POINT = 7;

/** 줄을 바꿨을 때 위아래 줄 사이 — 글자가 닿지 않게. */
export const LINE_LEAD = 2;

/** 선 두께(점). 바깥 테두리도 같다. */
export const RULE = 2;

/** 글 한 줄을 `point` 로 찍었을 때의 폭(점). 그림으로 찍힐 줄은 그린 폭을 재야 한다(`sheetMeasure`). */
export type SheetMeasure = (content: string, point: number) => number;

/** 내장 글꼴 `"0"` 폭 어림 — 글자당 point × 0.5. 올려서 칸을 넘지 않는 쪽으로 기운다. */
export const measureAscii: SheetMeasure = (content, point) =>
  Math.ceil(content.length * point * 0.5 * (203 / 72));

const NON_ASCII = /[^\x20-\x7e]/u;

export const isNonAscii = (content: string): boolean => NON_ASCII.test(content);

/** 맞춘 글 — 크기 · 줄들 · 들어갔는가. */
export interface FittedText {
  point: number;
  lines: string[];
  fits: boolean;
}

/** 줄들의 높이 — 줄 사이 `LINE_LEAD` 포함. */
export const fittedHeight = (fitted: FittedText): number =>
  fitted.lines.length * lineHeight(fitted.point) + (fitted.lines.length - 1) * LINE_LEAD;

/**
 * 식별번호를 끊을 마디.
 *
 * - `|` `/` `_` 빈칸 뒤에서 끊는다. `-` 도 뒤에서 끊되, 분할 꼬리(`-S1`)는 앞에서 끊어 통째로 둔다.
 * - 생산 LOT 번호(`M` + 숫자 20 + 영숫자 13)는 구분자가 없어 공장 · 날짜(앞 15자) 뒤에서 끊는다.
 */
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

/** 마디를 폭에 맞춰 감는다. 마디 하나가 폭보다 길면 그 마디 안에서 끊는다. */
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

/**
 * 같은 줄 수에서 가장 좁은 폭으로 다시 감는다 — 줄 길이가 고르고, 마지막 줄에 꼬리(`-S1`)만 남지 않는다.
 */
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
  /** 한 줄에 넣으려고 줄이는 하한. 기본은 바라는 크기 그대로. */
  shrinkTo?: number;
  maxLines?: number;
  /** 줄을 바꿔도 이 아래로는 줄이지 않는다. 기본 7pt. */
  minPoint?: number;
  kind?: 'productionLot';
}

/**
 * 식별번호(품목코드 · LOT 번호 · 공급사 LOT · 위치 코드 · 수량) 맞추기 — **자르지 않는다.**
 *
 * `point` 에서 `shrinkTo` 까지 줄여 한 줄에 넣고, 안 들면 `shrinkTo` 부터 `minPoint` 까지 줄 바꾸기를 해 본다.
 * 그래도 `maxLines` 를 넘으면 `fits: false` — 부르는 쪽이 `overflow` 에 남긴다.
 */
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

/**
 * 이름(품명 · 공급사명 · 별칭) 맞추기 — 한 줄에 들도록 `floor` 까지 줄이고, 안 들면 낱말에서 줄을 바꾼다.
 * 7pt `maxLines` 줄로도 넘치면 끝을 「…」로 줄인다(이름만 허용 — 식별번호는 `fitId`).
 */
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

/** 천 단위 쉼표 — 소수는 받은 그대로(1500.25 → `1,500.25`). 단말 언어를 따르지 않는다. */
export const groupThousands = (qty: number): string =>
  String(qty).replace(/^-?\d+/u, (whole) => whole.replace(/\B(?=(?:\d{3})+$)/gu, ','));

/** 수량 글 — `1,500 EA`. 단위를 모르면 숫자만. */
export const sheetQty = (qty: number, uomCode: string | null): string =>
  uomCode === null || uomCode.trim() === ''
    ? groupThousands(qty)
    : `${groupThousands(qty)} ${uomCode}`;

/** 자리를 잡은 글 한 줄 — `x`·`y` 는 왼쪽 윗변, `width` 는 잰 폭. */
export interface SheetText {
  field: string;
  x: number;
  y: number;
  point: number;
  content: string;
  width: number;
}

/** 선 — TSPL `BAR`. */
export interface SheetBar {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** QR — `side` 는 칸 수 어림 × 칸 점. 여유 칸은 포함하지 않는다(그 둘레 `4 × cell` 을 비워 둔다). */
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
  /** 칸에 들지 않은 까닭 — 비어 있지 않으면 그 장은 찍지 않는다. */
  overflow: string[];
}

/** 칸에 들지 않아 찍지 않는다 — 인쇄 실패 사유로 보고된다. */
export class LabelOverflowError extends Error {
  constructor(reasons: readonly string[]) {
    super(`라벨 칸에 들지 않아 인쇄하지 않았습니다: ${reasons.join(', ')}`);
    this.name = 'LabelOverflowError';
  }
}

/** 규격 라벨지(100 × 100 · 100 × 50 · 50 × 30)인가. */
export const isSpecPaper = (paper: LabelPaperSize): boolean =>
  [PAPER_100X100, PAPER_100X50, PAPER_50X30].some(
    (spec) => spec.widthMm === paper.widthMm && spec.heightMm === paper.heightMm,
  );

/**
 * 찍을 수 있는 장인가 — 아니면 던진다.
 *
 * ⚠ 임시(사용자 지시 2026-12-08) — 사무실에 80 × 40 라벨지만 있어 로직 검증을 위해 **규격 밖 라벨지에서는
 *    넘쳐도 찍는다**. 80 × 40 자재 LOT 라벨은 표 아래 줄이 바닥 선 밖으로 1~4 mm 나가지만 아래 여백(6 mm) 안이라
 *    종이 위에 찍힌다. 규격 라벨지가 들어오면 이 예외를 걷는다.
 */
export const assertSheetFits = (sheet: LabelSheet): LabelSheet => {
  if (sheet.overflow.length > 0 && isSpecPaper(sheet.paper))
    throw new LabelOverflowError(sheet.overflow);

  return sheet;
};

/** 인쇄 여백 안쪽 경계(점) — 표 바깥 테두리 자리. */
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

/** 장 한 장을 짜는 동안 글 · 선을 모은다. */
export const createSheetDraft = (measure: SheetMeasure) => {
  const texts: SheetText[] = [];
  const bars: SheetBar[] = [];
  const overflow: string[] = [];

  /** 글 한 줄 — 오른쪽 맞춤이면 `x` 가 오른쪽 끝이다. */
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

  /** 맞춘 글 줄들을 위에서부터 놓고 쓴 높이를 돌려준다. */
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
  /** 바깥 테두리 — 선은 경계 안쪽으로 긋는다. */
  const frame = (left: number, top: number, right: number, bottom: number): void => {
    hline(left, right, top);
    hline(left, right, bottom - RULE);
    vline(left, top, bottom);
    vline(right - RULE, top, bottom);
  };
  /** 들지 않은 값을 남긴다. */
  const check = (fitted: FittedText, what: string): FittedText => {
    if (!fitted.fits) overflow.push(what);

    return fitted;
  };

  return { texts, bars, overflow, text, lines, hline, vline, frame, check };
};

/** QR 한 변 칸 수 어림(오류 정정 M) — 실제 버전은 프린터가 정하므로 큰 쪽으로 기운다. */
export const qrModulesOf = qrModules;

/** 이름표가 위에 붙는 칸(100 × 100 · 위치 100 × 50)의 이름표 높이 — 7pt + 3점. */
export const CAPTION_HEIGHT = lineHeight(7) + 3;

/** 이름표가 위에 붙는 칸 — 이름표 아래 값들. */
export interface CaptionPart {
  fitted: FittedText;
  field: string;
}

export const captionBlockHeight = (parts: readonly CaptionPart[]): number =>
  CAPTION_HEIGHT +
  parts.reduce((sum, part) => sum + fittedHeight(part.fitted), 0) +
  (parts.length - 1) * 3;

/** 이름표 + 값들을 칸 가운데 높이에 놓는다. */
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

/** 두 칸에 폭 나누기 — 둘 다 들면 남는 폭을 반씩, 안 들면 필요한 폭 비율로 나눈다. */
export const splitWidth = (total: number, needA: number, needB: number): [number, number] => {
  if (needA + needB <= total) {
    const a = needA + Math.floor((total - needA - needB) / 2);

    return [a, total - a];
  }
  const a = Math.round((total * needA) / (needA + needB));

  return [a, total - a];
};

/* ── 명령 짜기 ── */

/**
 * 한 장의 첫 줄들 — 대지 · 갭 · 방향은 셸이 그 단말 용지 설정으로 갈아 끼운다(`apps/pop/src/main/label-media.ts`).
 * 여기 적는 것은 셸 밖(관리웹 그림 · 시험)에서 읽힐 때의 값이다.
 */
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

/**
 * 한 장의 명령 — **TEXT 만 쓰는 판**(ASCII 밖 글자는 `?`). 생산 LOT 라벨 · 견본이 쓴다.
 *
 * ⭐ 차례: 머리 → 글 → 선 → QR → `PRINT`. 선을 글 뒤에 두는 까닭은 `sheetBytes` 머리말에 있다.
 */
export const sheetCommands = (sheet: LabelSheet): string =>
  [
    ...headerOf(sheet.paper),
    ...sheet.texts.map(textCommand),
    ...sheet.bars.map(barCommand),
    qrCommand(sheet.qr),
    'PRINT 1,1',
    '',
  ].join('\r\n');

type Raster = ReturnType<LotLabelRasterizer>;

/** 같은 글 · 크기는 한 번만 그린다 — 폭 재기와 명령 짜기가 같은 판을 쓴다. */
export const drawOnce = (rasterize: LotLabelRasterizer) => {
  const drawn = new Map<string, Raster>();

  return (content: string, point: number): Raster => {
    const key = `${String(point)}\u0000${content}`;

    if (!drawn.has(key)) drawn.set(key, rasterize(content, lineHeight(point)));

    return drawn.get(key) ?? null;
  };
};

/**
 * 인쇄와 같은 셈의 `measure` — ASCII 밖 글자가 든 줄은 그린 폭, 나머지는 내장 글꼴 어림.
 * 그리지 못하는 단말이면(`rasterize` 없음 · 못 그림) 내장 글꼴 어림(그 줄은 `?` 로 찍힌다).
 */
export const sheetMeasure = (rasterize: LotLabelRasterizer | undefined): SheetMeasure => {
  if (rasterize === undefined) return measureAscii;

  const draw = drawOnce(rasterize);

  return (content, point) => {
    if (!isNonAscii(content)) return measureAscii(content, point);

    const drawn = draw(content, point);

    return drawn === null ? measureAscii(content, point) : drawn.width;
  };
};

/**
 * 한 장을 **바이트로** — ASCII 밖 글자가 든 줄만 그림(`BITMAP`)으로 찍는다. 그림이 없거나 모든 줄이 ASCII 면
 * `sheetCommands` 를 인코딩한 것과 바이트까지 같다.
 *
 * ⭐ 그림은 판 위 여백(`rise`)만큼 올려 찍어 글자 윗변을 TEXT 줄과 같은 자리에 둔다(한글 윗획 · HT800 2026-09-18).
 * ⭐ **선(`BAR`)은 글 뒤에 긋는다** — `BITMAP` 은 흰 점까지 덮어써서(방식 0), 그림 줄이 먼저 오면 그 판의
 *    흰 여백이 선을 지운다.
 */
export const sheetBytes = (sheet: LabelSheet, rasterize?: LotLabelRasterizer): Uint8Array => {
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
    encodeAscii([...sheet.bars.map(barCommand), qrCommand(sheet.qr), 'PRINT 1,1', ''].join('\r\n')),
  );

  return concatBytes(parts);
};
