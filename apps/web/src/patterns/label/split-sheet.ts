import { shortLotNoOf } from '../lot-short-no';
import { canDrawHangul, rasterizeHangul, type LotLabelRasterizer } from './lot-label-tspl';
import { layoutSmallLotSheet, lotSheetKindOf } from './production-sheet';
import {
  PAPER_50X30,
  RULE,
  assertSheetFits,
  createSheetDraft,
  fitId,
  groupThousands,
  lineHeight,
  measureAscii,
  safeAreaOf,
  sheetBytes,
  sheetMeasure,
  type LabelPaperSize,
  type LabelSheet,
  type SheetMeasure,
  type TextSheet,
} from './sheet';

export interface RemainingSheetFields {
  itemCode: string;
  lotNo: string;
  qty: number;
  uomCode: string | null;
  issuedAt: string | null;
  issueSeq: number;
  locationCode?: string | null;
  locationAliasName?: string | null;
}

export const REMAINING_TITLE = 'REMAINING QTY';

export const ISSUE_TITLE = 'MATERIAL ISSUE';

export interface IssueSheetFields {
  itemCode: string;
  lotNo: string;
  qty: number;
  uomCode: string | null;
  issuedOn: string | null;
  issueSeq: number;
  lineCodes?: readonly string[];
}

const MONTH_DAY_START = 'YYYY-'.length;

export const layoutIssueSheet = (
  fields: IssueSheetFields,
  paper: LabelPaperSize = PAPER_50X30,
  measure: SheetMeasure = measureAscii,
): LabelSheet => {
  const short = shortLotNoOf(fields.lotNo);
  const layout = (shortLotNo: string | null): LabelSheet =>
    layoutSmallLotSheet(
      {
        title: ISSUE_TITLE,
        itemCode: fields.itemCode,
        itemName: null,
        qty: fields.qty,
        uomCode: fields.uomCode,
        date: fields.issuedOn,
        mark: `#${String(fields.issueSeq)}`,
        lotNo: fields.lotNo,
        shortLotNo,
        lineCodes: fields.lineCodes ?? [],
        dateBesideLine: fields.issuedOn?.slice(MONTH_DAY_START) ?? null,
      },
      paper,
      measure,
    );
  const sheet = layout(short);

  return short === null || sheet.overflow.length === 0 ? sheet : layout(null);
};

export const buildIssueLabelBytes = (
  fields: IssueSheetFields,
  paper: LabelPaperSize = PAPER_50X30,
): Uint8Array => sheetBytes(assertSheetFits(layoutIssueSheet(fields, paper)));

export const isSmallLabelPaper = (paper: LabelPaperSize | null): paper is LabelPaperSize =>
  paper !== null && lotSheetKindOf(paper) === 'S';

const QTY_POINT = 30;
const QTY_FLOOR = 12;
const UNIT_FLOOR = 10;
const DESCENT_RATIO = 0.2;

interface FittedQty {
  point: number;
  unitPoint: number;
  gap: number;
  width: number;
}

const fitQty = (
  amount: string,
  unit: string,
  maxWidth: number,
  maxHeight: number,
  measure: SheetMeasure,
  maxPoint: number,
  minPoint: number,
): FittedQty | null => {
  for (let point = maxPoint; point >= minPoint; point -= 1) {
    const unitPoint = Math.max(UNIT_FLOOR, Math.round(point / 2));
    const gap = unit === '' ? 0 : Math.round(point / 3);
    const width = measure(amount, point) + gap + (unit === '' ? 0 : measure(unit, unitPoint));

    if (width <= maxWidth && lineHeight(point) <= maxHeight)
      return { point, unitPoint, gap, width };
  }

  return null;
};

export interface QtyBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const drawLargeQty = (
  draft: ReturnType<typeof createSheetDraft>,
  { qty: value, uomCode }: { qty: number; uomCode: string | null },
  box: QtyBox,
  measure: SheetMeasure,
  maxPoint: number = QTY_POINT,
  minPoint: number = QTY_FLOOR,
): void => {
  const amount = groupThousands(value);
  const unit = uomCode?.trim() ?? '';
  const qty = fitQty(amount, unit, box.width, box.height, measure, maxPoint, minPoint);

  if (qty === null) {
    draft.overflow.push('수량');
    return;
  }

  const x = box.x + Math.floor((box.width - qty.width) / 2);
  const y = box.y + Math.floor((box.height - lineHeight(qty.point)) / 2);
  const drop = lineHeight(qty.point) - lineHeight(qty.unitPoint);

  draft.text('qty', x, y, qty.point, amount);
  if (unit !== '')
    draft.text(
      'qtyUnit',
      x + measure(amount, qty.point) + qty.gap,
      y + drop - Math.round(drop * DESCENT_RATIO),
      qty.unitPoint,
      unit,
    );
};

export const layoutRemainingSheet = (
  fields: RemainingSheetFields,
  paper: LabelPaperSize = PAPER_50X30,
  measure: SheetMeasure = measureAscii,
): TextSheet => {
  const area = safeAreaOf(paper);
  const draft = createSheetDraft(measure);
  const pad = 6;
  draft.frame(area.left, area.top, area.right, area.bottom);
  const x0 = area.left + RULE;
  const x1 = area.right - RULE;
  const y0 = area.top + RULE;
  const y1 = area.bottom - RULE;
  const fullWidth = x1 - x0;

  const lotPad = 4;
  const lotFit = draft.check(
    fitId(fields.lotNo, 6, fullWidth - 2 * lotPad, measure, {
      shrinkTo: 5,
      maxLines: 1,
      minPoint: 5,
    }),
    '식별번호가 한 줄에 안 듦',
  );
  const lotTop = y1 - lineHeight(lotFit.point) - 4;
  draft.text('lotNo', x0 + lotPad, lotTop + 2, lotFit.point, fields.lotNo);
  draft.hline(x0, x1, lotTop - RULE);

  const titleHeight = lineHeight(8) + 6;
  draft.text('title', x0 + pad, y0 + 3, 8, REMAINING_TITLE);
  draft.text('issueSeq', x1 - pad, y0 + 3, 8, `#${String(fields.issueSeq)}`, 'right');
  draft.hline(x0, x1, y0 + titleHeight);

  const locationFits = [fields.locationAliasName, fields.locationCode]
    .map((name) => name?.trim() ?? '')
    .filter((name) => name !== '')
    .map((name) =>
      fitId(name, 12, fullWidth - 2 * pad, measure, { shrinkTo: 8, maxLines: 1, minPoint: 8 }),
    );
  const locationChoice = locationFits.find((fitted) => fitted.fits) ?? locationFits[0];
  const locationFit = locationChoice === undefined ? null : draft.check(locationChoice, '위치');
  if (locationFit !== null)
    draft.text(
      'location',
      x0 + pad,
      y0 + titleHeight + RULE + 2,
      locationFit.point,
      locationFit.lines[0] ?? '',
    );
  const bodyTop =
    y0 + titleHeight + RULE + (locationFit === null ? 0 : lineHeight(locationFit.point) + 2);
  const bodyBottom = lotTop - RULE;
  const issuedAt = fields.issuedAt ?? '';
  const issuedWidth = issuedAt === '' ? 0 : measure(issuedAt, 7) + 10;
  const itemFit = draft.check(
    fitId(fields.itemCode, 9, fullWidth - 2 * pad - issuedWidth, measure, {
      shrinkTo: 7,
      maxLines: 1,
    }),
    '품목코드',
  );
  const rowHeight = lineHeight(9);
  const rowTop = bodyBottom - rowHeight - 4;
  draft.text(
    'itemCode',
    x0 + pad,
    rowTop + rowHeight - lineHeight(itemFit.point),
    itemFit.point,
    itemFit.lines[0] ?? '',
  );
  if (issuedAt !== '')
    draft.text('issuedAt', x1 - pad, rowTop + rowHeight - lineHeight(7), 7, issuedAt, 'right');

  const qtyTop = bodyTop + 2;
  drawLargeQty(
    draft,
    fields,
    { x: x0 + pad, y: qtyTop, width: fullWidth - 2 * pad, height: rowTop - 2 - qtyTop },
    measure,
  );

  return {
    paper,
    width: area.width,
    height: area.height,
    texts: draft.texts,
    bars: draft.bars,
    qr: null,
    overflow: draft.overflow,
  };
};

export const buildRemainingLabelBytes = (
  fields: RemainingSheetFields,
  paper: LabelPaperSize = PAPER_50X30,
  rasterize: LotLabelRasterizer | undefined = canDrawHangul() ? rasterizeHangul : undefined,
): Uint8Array =>
  sheetBytes(
    assertSheetFits(layoutRemainingSheet(fields, paper, sheetMeasure(rasterize))),
    rasterize,
  );
