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
  toolName: string;
  toolTypeName: string | null;
  issueSeq: number;
}

export interface ToolSheetWording {
  title: string;
  titleVi: string;
  code: string;
  codeVi: string;
  name: string;
  nameVi: string;
  codeField: string;
}

export const TOOL_SHEET_WORDING: ToolSheetWording = {
  title: 'TOOL',
  titleVi: 'Công cụ',
  code: 'TOOL CODE',
  codeVi: 'Mã công cụ',
  name: 'TOOL NAME',
  nameVi: 'Tên công cụ',
  codeField: '툴코드',
};

export const EQUIPMENT_SHEET_WORDING: ToolSheetWording = {
  title: 'EQUIPMENT',
  titleVi: 'Thiết bị',
  code: 'EQUIP CODE',
  codeVi: 'Mã thiết bị',
  name: 'EQUIP NAME',
  nameVi: 'Tên thiết bị',
  codeField: '설비코드',
};

export type ToolSheetKind = 'B' | 'S';

export const toolSheetKindOf = (paper: LabelPaperSize): ToolSheetKind =>
  paper.widthMm >= 90 ? 'B' : 'S';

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

const layoutS = (
  fields: ToolSheetFields,
  paper: LabelPaperSize,
  measure: SheetMeasure,
  wording: ToolSheetWording,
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
  draft.text('title', x0 + pad, y0 + 3, 8, wording.title);
  draft.text('issueSeq', x0 + leftWidth - pad, y0 + 3, 8, `#${String(fields.issueSeq)}`, 'right');
  draft.hline(x0, x0 + leftWidth, y0 + titleHeight);

  const code = draft.check(
    fitId(fields.toolCode, 16, textWidth, measure, { shrinkTo: 10 }),
    wording.codeField,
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

const layoutB = (
  fields: ToolSheetFields,
  paper: LabelPaperSize,
  measure: SheetMeasure,
  bilingual: boolean,
  wording: ToolSheetWording,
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
  draft.text('title', x0 + pad, y0 + 4, 8, wording.title);
  if (bilingual) draft.text('title', x0 + pad, y0 + 4 + lineHeight(8) + 2, 7, wording.titleVi);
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
      caption: both(wording.code, wording.codeVi),
      parts: [
        {
          fitted: draft.check(
            fitId(fields.toolCode, 24, textWidth, measure, { shrinkTo: 14 }),
            wording.codeField,
          ),
          field: 'toolCode',
        },
      ],
    },
    {
      caption: both(wording.name, wording.nameVi),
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

export const layoutToolSheet = (
  fields: ToolSheetFields,
  paper: LabelPaperSize = TOOL_DEFAULT_PAPER,
  {
    measure = measureAscii,
    bilingual = false,
    wording = TOOL_SHEET_WORDING,
  }: { measure?: SheetMeasure; bilingual?: boolean; wording?: ToolSheetWording } = {},
): LabelSheet =>
  toolSheetKindOf(paper) === 'B'
    ? layoutB(fields, paper, measure, bilingual, wording)
    : layoutS(fields, paper, measure, wording);
