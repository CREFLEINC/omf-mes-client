/**
 * 툴(금형 · 지그) QR 라벨 — **100 × 50(B) · 50 × 30(S) 두 판, 선으로 나눈 표**. 위치 라벨(`location-sheet`)과 같은
 * 틀이고, 어느 판을 찍을지는 프린터에 걸린 라벨지 크기가 정한다(`toolSheetKindOf`).
 *
 * ```
 * B 100 × 50                                   S 50 × 30
 * ┌──────────┬───────────────────────────┐     ┌──────────────┬───────┐
 * │TOOL    #1│ TOOL CODE · Mã công cụ    │     │ TOOL      #1 │       │
 * │Công cụ   │ MD-0001 (24pt)            │     ├──────────────┤  QR   │
 * ├──────────┼───────────────────────────┤     │ MD-0001(16pt)│       │
 * │          │ TOOL NAME · Tên công cụ   │     │ 사출 금형 A    │       │
 * │   QR     │ 사출 금형 A (12pt)          │     └──────────────┴───────┘
 * │          ├───────────────────────────┤
 * │          │ TYPE · Loại   금형          │
 * └──────────┴───────────────────────────┘
 * ```
 *
 * ⭐ 툴코드를 가장 크게 찍는다 — QR 이 안 읽힐 때 툴 사용실적(P-05-01)에서 손으로 치는 값이다.
 * ⛔ QR 에는 툴코드만 싣는다 — 툴 사용실적이 스캔 값을 그대로 툴코드 조회에 넣는다(`tool-usage/queries`).
 */
import {
  PAPER_50X30,
  captionBlockHeight,
  createSheetDraft,
  drawCaptionCell,
  fitId,
  fitName,
  fittedHeight,
  lineHeight,
  measureAscii,
  qrModulesOf,
  RULE,
  safeAreaOf,
  type CaptionPart,
  type LabelPaperSize,
  type LabelSheet,
  type SheetMeasure,
} from './sheet';

export interface ToolSheetFields {
  toolCode: string;
  /** 툴명 — 한글일 수 있다(그 줄은 그림으로 찍힌다). */
  toolName: string;
  /** 도구 유형 이름(금형 · 지그 …). 없으면 그 칸을 뺀다. */
  toolTypeName: string | null;
  issueSeq: number;
}

export type ToolSheetKind = 'B' | 'S';

/** 걸린 라벨지가 정한다 — 가로 90 mm 이상이면 100 × 50 판, 아니면 50 × 30 판. */
export const toolSheetKindOf = (paper: LabelPaperSize): ToolSheetKind =>
  paper.widthMm >= 90 ? 'B' : 'S';

/** 라벨지를 모를 때(셸 밖) 쓰는 판. */
export const TOOL_DEFAULT_PAPER = PAPER_50X30;

const typeOf = (fields: ToolSheetFields): string | null => {
  const name = fields.toolTypeName?.trim() ?? '';

  return name === '' ? null : name;
};

const sheetOf = (
  paper: LabelPaperSize,
  area: ReturnType<typeof safeAreaOf>,
  draft: ReturnType<typeof createSheetDraft>,
  qr: LabelSheet['qr'],
): LabelSheet => ({
  paper,
  width: area.width,
  height: area.height,
  texts: draft.texts,
  bars: draft.bars,
  qr,
  overflow: draft.overflow,
});

/** 50 × 30 — 왼쪽 위 제목 · 회차, 아래 툴코드(크게) · 툴명(한 줄), 오른쪽 QR. */
const layoutS = (
  fields: ToolSheetFields,
  paper: LabelPaperSize,
  measure: SheetMeasure,
): LabelSheet => {
  const area = safeAreaOf(paper);
  const draft = createSheetDraft(measure);
  const pad = 4;
  draft.frame(area.left, area.top, area.right, area.bottom);
  const x0 = area.left + RULE;
  const x1 = area.right - RULE;
  const y0 = area.top + RULE;
  const y1 = area.bottom - RULE;
  const fullWidth = x1 - x0;
  const innerHeight = y1 - y0;

  const cell = 4;
  const modules = qrModulesOf(fields.toolCode);
  const side = modules * cell;
  const quiet = 4 * cell;
  const qrWidth = side + 2 * quiet;
  if (qrWidth > innerHeight) draft.overflow.push(`QR 칸 ${String(qrWidth - innerHeight)}점 부족`);
  const qr = {
    x: x1 - qrWidth + quiet,
    y: y0 + Math.floor((innerHeight - qrWidth) / 2) + quiet,
    side,
    cell,
    content: fields.toolCode,
  };

  const leftWidth = fullWidth - qrWidth;
  const textWidth = leftWidth - 2 * pad;
  const titleHeight = lineHeight(8) + 6;
  draft.text('title', x0 + pad, y0 + 3, 8, 'TOOL');
  draft.text('issueSeq', x0 + leftWidth - pad, y0 + 3, 8, `#${String(fields.issueSeq)}`, 'right');
  draft.hline(x0, x0 + leftWidth, y0 + titleHeight);

  const code = draft.check(
    fitId(fields.toolCode, 16, textWidth, measure, { shrinkTo: 10 }),
    '툴코드',
  );
  const name = fitName(fields.toolName, 8, textWidth, measure, { floor: 7, maxLines: 1 });
  const rows = [
    { fitted: code, field: 'toolCode' },
    { fitted: name, field: 'toolName' },
  ];
  const bodyTop = y0 + titleHeight + RULE;
  const bodyHeight = y1 - bodyTop;
  const used = rows.reduce((sum, row) => sum + fittedHeight(row.fitted), 0);
  const gap = Math.floor((bodyHeight - used) / (rows.length + 1));
  if (gap < 1) draft.overflow.push('왼쪽 칸 부족');
  let y = bodyTop + Math.max(1, gap);
  for (const row of rows) {
    draft.lines(row.field, x0 + pad, y, row.fitted);
    y += fittedHeight(row.fitted) + Math.max(1, gap);
  }
  draft.vline(x0 + leftWidth, y0, y1);

  return sheetOf(paper, area, draft, qr);
};

/** 100 × 50 — 왼쪽 열 제목 · QR, 오른쪽은 칸 위 이름표 표(툴코드 칸에 남는 높이를 더 준다). */
const layoutB = (
  fields: ToolSheetFields,
  paper: LabelPaperSize,
  measure: SheetMeasure,
  bilingual: boolean,
): LabelSheet => {
  const area = safeAreaOf(paper);
  const draft = createSheetDraft(measure);
  const pad = 8;
  draft.frame(area.left, area.top, area.right, area.bottom);
  const x0 = area.left + RULE;
  const x1 = area.right - RULE;
  const y0 = area.top + RULE;
  const y1 = area.bottom - RULE;
  const innerHeight = y1 - y0;
  const both = (en: string, vi: string): string => (bilingual ? `${en} / ${vi}` : en);

  const titleHeight = 4 + lineHeight(8) + (bilingual ? 2 + lineHeight(7) : 0) + 4;
  const modules = qrModulesOf(fields.toolCode);
  let cell = 8;
  while (cell > 6 && titleHeight + RULE + (modules + 8) * cell > innerHeight) cell -= 1;
  const side = modules * cell;
  const quiet = 4 * cell;
  const columnWidth = side + 2 * quiet;
  if (titleHeight + RULE + columnWidth > innerHeight) draft.overflow.push('QR 칸 부족');
  draft.text('title', x0 + pad, y0 + 4, 8, 'TOOL');
  if (bilingual) draft.text('title', x0 + pad, y0 + 4 + lineHeight(8) + 2, 7, 'Công cụ');
  draft.text('issueSeq', x0 + columnWidth - pad, y0 + 4, 8, `#${String(fields.issueSeq)}`, 'right');
  draft.hline(x0, x0 + columnWidth, y0 + titleHeight);
  const qrTop = y0 + titleHeight + RULE;
  const qr = {
    x: x0 + quiet,
    y: qrTop + Math.floor((y1 - qrTop - columnWidth) / 2) + quiet,
    side,
    cell,
    content: fields.toolCode,
  };
  draft.vline(x0 + columnWidth, y0, y1);

  const tableX = x0 + columnWidth + RULE;
  const textWidth = x1 - tableX - 2 * pad;
  const toolType = typeOf(fields);
  const cells: { caption: string; parts: CaptionPart[] }[] = [
    {
      caption: both('TOOL CODE', 'Mã công cụ'),
      parts: [
        {
          fitted: draft.check(
            fitId(fields.toolCode, 24, textWidth, measure, { shrinkTo: 14 }),
            '툴코드',
          ),
          field: 'toolCode',
        },
      ],
    },
    {
      caption: both('TOOL NAME', 'Tên công cụ'),
      parts: [
        {
          fitted: fitName(fields.toolName, 12, textWidth, measure, { floor: 9 }),
          field: 'toolName',
        },
      ],
    },
  ];
  if (toolType !== null) {
    cells.push({
      caption: both('TYPE', 'Loại'),
      parts: [
        { fitted: fitName(toolType, 10, textWidth, measure, { maxLines: 1 }), field: 'toolType' },
      ],
    });
  }

  const natural =
    cells.reduce((sum, each) => sum + captionBlockHeight(each.parts) + 2 * pad, 0) +
    (cells.length - 1) * RULE;
  if (natural > innerHeight) draft.overflow.push(`세로 ${String(natural - innerHeight)}점 넘침`);
  const extra = Math.max(0, innerHeight - natural);
  /* 남는 높이는 큰 칸(툴코드)에 두 몫. */
  const shares = cells.map((_, index) => (index === 0 ? 2 : 1));
  const total = shares.reduce((sum, share) => sum + share, 0);
  let given = 0;
  let y = y0;
  cells.forEach((each, index) => {
    const add =
      index === cells.length - 1
        ? extra - given
        : Math.floor((extra * (shares[index] ?? 1)) / total);
    given += add;
    const height = captionBlockHeight(each.parts) + 2 * pad + add;
    drawCaptionCell(draft, tableX, y, height, each.caption, each.parts, pad);
    y += height;
    if (index < cells.length - 1) {
      draft.hline(tableX, x1, y);
      y += RULE;
    }
  });

  return sheetOf(paper, area, draft, qr);
};

/**
 * 툴 QR 라벨 한 장의 **자리**. `paper` 는 프린터에 걸린 라벨지 — 가로 90 mm 이상이면 B 판, 아니면 S 판을 그 크기에
 * 짠다.
 */
export const layoutToolSheet = (
  fields: ToolSheetFields,
  paper: LabelPaperSize = TOOL_DEFAULT_PAPER,
  {
    measure = measureAscii,
    bilingual = false,
  }: { measure?: SheetMeasure; bilingual?: boolean } = {},
): LabelSheet =>
  toolSheetKindOf(paper) === 'B'
    ? layoutB(fields, paper, measure, bilingual)
    : layoutS(fields, paper, measure);
