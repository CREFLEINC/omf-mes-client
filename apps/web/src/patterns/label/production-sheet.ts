import {
  PAPER_50X30,
  createSheetDraft,
  fitId,
  fittedHeight,
  lineHeight,
  measureAscii,
  qrModulesOf,
  RULE,
  safeAreaOf,
  sheetQty,
  type FittedText,
  type LabelPaperSize,
  type LabelSheet,
  type SheetMeasure,
} from './sheet';

export interface SmallLotSheetFields {
  title: string;
  itemCode: string;
  qty: number | null;
  uomCode: string | null;
  date: string | null;
  mark: string;
  lotNo: string;
}

export const layoutSmallLotSheet = (
  fields: SmallLotSheetFields,
  paper: LabelPaperSize = PAPER_50X30,
  measure: SheetMeasure = measureAscii,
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

  const lotFit = draft.check(
    fitId(fields.lotNo, 6, fullWidth - 2 * pad, measure, { shrinkTo: 5, maxLines: 1, minPoint: 5 }),
    '식별번호가 한 줄에 안 듦',
  );
  const lotRowHeight = lineHeight(lotFit.point) + 4;
  const lotTop = y1 - lotRowHeight;
  draft.text('lotNo', x0 + pad, lotTop + 2, lotFit.point, fields.lotNo);
  draft.hline(x0, x1, lotTop - RULE);

  const cell = 4;
  const modules = qrModulesOf(fields.lotNo);
  const side = modules * cell;
  const quiet = 4 * cell;
  const qrWidth = side + 2 * quiet;
  const upperHeight = lotTop - RULE - y0;
  if (qrWidth > upperHeight) draft.overflow.push(`QR 칸 ${String(qrWidth - upperHeight)}점 부족`);
  const qr = {
    x: x1 - qrWidth + quiet,
    y: y0 + Math.floor((upperHeight - qrWidth) / 2) + quiet,
    side,
    cell,
    content: fields.lotNo,
  };

  const leftWidth = fullWidth - qrWidth;
  const textWidth = leftWidth - 2 * pad;
  const titleFit = fitId(fields.title, 8, textWidth, measure, { shrinkTo: 7, maxLines: 1 });
  const titleHeight = lineHeight(titleFit.point) + 6;
  draft.lines('title', x0 + pad, y0 + 3, titleFit);
  draft.hline(x0, x0 + leftWidth, y0 + titleHeight);

  const captionWidth = measure('QTY', 7) + 4;
  const markPoint = 8;
  const rows: { fitted: FittedText; field: string; caption?: string; mark?: string }[] = [
    {
      fitted: draft.check(
        fitId(fields.itemCode, 10, textWidth, measure, { shrinkTo: 8 }),
        '품목코드',
      ),
      field: 'itemCode',
    },
  ];
  if (fields.qty !== null)
    rows.push({
      caption: 'QTY',
      fitted: draft.check(
        fitId(sheetQty(fields.qty, fields.uomCode), 10, textWidth - captionWidth, measure, {
          shrinkTo: 7,
          maxLines: 1,
        }),
        '수량',
      ),
      field: 'qty',
    });
  rows.push({
    fitted: fitId(fields.date ?? '', 7, textWidth - measure(fields.mark, markPoint) - 8, measure, {
      maxLines: 1,
    }),
    field: 'date',
    mark: fields.mark,
  });

  const bodyTop = y0 + titleHeight + RULE;
  const bodyHeight = lotTop - RULE - bodyTop;
  const used = rows.reduce((sum, row) => sum + fittedHeight(row.fitted), 0);
  const gap = Math.floor((bodyHeight - used) / (rows.length + 1));
  if (gap < 1)
    draft.overflow.push(`왼쪽 칸 ${String(rows.length + 1 - (bodyHeight - used))}점 부족`);
  let y = bodyTop + Math.max(1, gap);
  for (const row of rows) {
    if (row.caption !== undefined)
      draft.text(
        'caption',
        x0 + pad,
        y + lineHeight(row.fitted.point) - lineHeight(7),
        7,
        row.caption,
      );
    if (row.fitted.lines[0] !== '')
      draft.lines(
        row.field,
        row.caption === undefined ? x0 + pad : x0 + pad + captionWidth,
        y,
        row.fitted,
      );
    if (row.mark !== undefined)
      draft.text(
        'issueSeq',
        x0 + leftWidth - pad,
        y + lineHeight(row.fitted.point) - lineHeight(markPoint),
        markPoint,
        row.mark,
        'right',
      );
    y += fittedHeight(row.fitted) + Math.max(1, gap);
  }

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

export interface ProductionSheetFields {
  itemCode: string;
  lotNo: string;
  qty: number | null;
  uomCode: string | null;
  issueSeq: number;
  wip: { operationSeq: number | null } | null;
  producedOn: string | null;
}

export const productionTitleOf = (wip: ProductionSheetFields['wip']): string => {
  if (wip === null) return 'PRODUCTION LOT';

  return wip.operationSeq === null ? 'WIP LOT' : `WIP LOT OP${String(wip.operationSeq)}`;
};

export const layoutProductionSheet = (fields: ProductionSheetFields): LabelSheet =>
  layoutSmallLotSheet({
    title: productionTitleOf(fields.wip),
    itemCode: fields.itemCode,
    qty: fields.qty,
    uomCode: fields.uomCode,
    date: fields.producedOn,
    mark: `#${String(fields.issueSeq)}`,
    lotNo: fields.lotNo,
  });
