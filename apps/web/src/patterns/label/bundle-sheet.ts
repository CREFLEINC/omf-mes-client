import { lotSheetKindOf } from './production-sheet';
import {
  MIN_POINT,
  PAPER_50X30,
  RULE,
  assertSheetFits,
  createSheetDraft,
  fitCodeList,
  fitId,
  fittedHeight,
  layoutWithLineCodes,
  lineHeight,
  measureAscii,
  qrModulesOf,
  safeAreaOf,
  sheetBytes,
  type LabelPaperSize,
  type LabelSheet,
  type SheetMeasure,
} from './sheet';
import { drawLargeQty } from './split-sheet';

export interface BundleSheetFields {
  itemCode: string;
  qty: number;
  uomCode: string;
  lotCount: number;
  goodsIssueNo: string;
  issuedOn: string | null;
  issueSeq: number;
  qrContent: string;
  lineCodes?: readonly string[];
}

export const BUNDLE_TITLE = 'BUNDLE';

export const LINE_CAPTION = 'LINE';

const MIN_QR_CELL = 4;
const QR_QUIET_CELLS = 8;

const SIZES = {
  S: {
    pad: 4,
    small: 8,
    foot: 7,
    footPad: 1,
    footFloor: 5,
    item: 11,
    itemFloor: 8,
    caption: 7,
    lineFloor: 7,
    qty: 30,
    cell: 4,
  },
  B: {
    pad: 10,
    small: 13,
    foot: 13,
    footPad: 3,
    footFloor: 8,
    item: 22,
    itemFloor: 12,
    caption: 9,
    lineFloor: 10,
    qty: 64,
    cell: 8,
  },
} as const;

const layoutSheet = (
  fields: BundleSheetFields,
  paper: LabelPaperSize,
  measure: SheetMeasure,
): LabelSheet => {
  const size = SIZES[lotSheetKindOf(paper)];
  const { pad } = size;
  const area = safeAreaOf(paper);
  const draft = createSheetDraft(measure);
  draft.frame(area.left, area.top, area.right, area.bottom);
  const x0 = area.left + RULE;
  const x1 = area.right - RULE;
  const y0 = area.top + RULE;
  const y1 = area.bottom - RULE;
  const fullWidth = x1 - x0;
  const rowHeight = lineHeight(size.small) + 6;

  const issued = `${fields.issuedOn ?? ''} #${String(fields.issueSeq)}`.trim();
  const issuedWidth = measure(issued, size.foot) + 2 * pad;
  const footTop = y1 - lineHeight(size.foot) - 2 * size.footPad;
  const issueNo = draft.check(
    fitId(fields.goodsIssueNo, size.foot, fullWidth - 2 * pad - issuedWidth, measure, {
      shrinkTo: size.footFloor,
      maxLines: 1,
      minPoint: size.footFloor,
    }),
    '출고번호',
  );
  draft.text('goodsIssueNo', x0 + pad, footTop + size.footPad, issueNo.point, fields.goodsIssueNo);
  draft.text('date', x1 - pad, footTop + size.footPad, size.foot, issued, 'right');
  draft.hline(x0, x1, footTop - RULE);

  const upperHeight = footTop - RULE - y0;
  const modules = qrModulesOf(fields.qrContent);
  const cells = modules + QR_QUIET_CELLS;
  let cell: number = size.cell;
  while (cell > MIN_QR_CELL && cells * cell > Math.min(upperHeight, fullWidth * 0.45)) cell -= 1;
  const qrWidth = cells * cell;
  if (qrWidth > upperHeight) draft.overflow.push(`QR 칸 ${String(qrWidth - upperHeight)}점 부족`);
  const quiet = (QR_QUIET_CELLS / 2) * cell;
  const qr = {
    x: x1 - qrWidth + quiet,
    y: y0 + Math.floor((upperHeight - qrWidth) / 2) + quiet,
    side: modules * cell,
    cell,
    content: fields.qrContent,
  };

  const leftWidth = fullWidth - qrWidth;
  const textWidth = leftWidth - 2 * pad;
  draft.text('title', x0 + pad, y0 + 3, size.small, BUNDLE_TITLE);
  draft.text(
    'lotCount',
    x0 + leftWidth - pad,
    y0 + 3,
    size.small,
    `${String(fields.lotCount)} LOT`,
    'right',
  );
  draft.hline(x0, x0 + leftWidth, y0 + rowHeight);

  const itemTop = y0 + rowHeight + RULE + pad;
  const item = draft.check(
    fitId(fields.itemCode, size.item, textWidth, measure, { shrinkTo: size.itemFloor }),
    '품목코드',
  );
  draft.lines('itemCode', x0 + pad, itemTop, item);

  const lineTop = itemTop + fittedHeight(item) + 2;
  const captionWidth = measure(LINE_CAPTION, size.caption) + pad;
  const line = fitCodeList(fields.lineCodes ?? [], size.small, textWidth - captionWidth, measure, {
    shrinkTo: size.lineFloor,
    asciiOnly: true,
  });
  if (line !== null) {
    draft.text(
      'caption',
      x0 + pad,
      lineTop + lineHeight(line.point) - lineHeight(size.caption),
      size.caption,
      LINE_CAPTION,
    );
    draft.lines('productionLine', x0 + pad + captionWidth, lineTop, line);
  }

  const qtyTop = line === null ? lineTop : lineTop + fittedHeight(line) + 2;
  drawLargeQty(
    draft,
    fields,
    { x: x0 + pad, y: qtyTop, width: textWidth, height: footTop - RULE - 2 - qtyTop },
    measure,
    size.qty,
    MIN_POINT,
  );

  return {
    paper,
    width: area.width,
    height: area.height,
    texts: draft.texts,
    bars: draft.bars,
    qr,
    overflow: draft.overflow,
  };
};

export const layoutBundleSheet = (
  fields: BundleSheetFields,
  paper: LabelPaperSize = PAPER_50X30,
  measure: SheetMeasure = measureAscii,
): LabelSheet => layoutWithLineCodes(fields, (shown) => layoutSheet(shown, paper, measure));

export const buildBundleLabelBytes = (
  fields: BundleSheetFields,
  paper: LabelPaperSize = PAPER_50X30,
): Uint8Array => sheetBytes(assertSheetFits(layoutBundleSheet(fields, paper)));
