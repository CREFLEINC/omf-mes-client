import {
  PAPER_50X30,
  createSheetDraft,
  fitCodeList,
  fitId,
  fitName,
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
  itemName: string | null;
  qty: number | null;
  uomCode: string | null;
  date: string | null;
  mark: string;
  lotNo: string;
  shortLotNo?: string | null;
  lineCodes?: readonly string[];
  dateBesideLine?: string | null;
}

export type LotSheetKind = 'B' | 'S';

export const lotSheetKindOf = (paper: LabelPaperSize): LotSheetKind =>
  paper.widthMm >= 90 ? 'B' : 'S';

export const PRODUCTION_DEFAULT_PAPER = PAPER_50X30;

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
  const datePoint = 7;
  const lineRowGap = 6;
  const markWidth = measure(fields.mark, markPoint);
  const lineRow = [fields.dateBesideLine ?? fields.date ?? '', ''].flatMap((date) => {
    const line = fitCodeList(
      fields.lineCodes ?? [],
      markPoint,
      textWidth -
        markWidth -
        lineRowGap -
        (date === '' ? 0 : measure(date, datePoint) + lineRowGap),
      measure,
      { shrinkTo: datePoint, asciiOnly: true },
    );

    return line === null ? [] : [{ date, line }];
  })[0];
  const short = fields.shortLotNo ?? null;
  const rows: {
    fitted: FittedText;
    field: string;
    caption?: string;
    mark?: string;
    line?: FittedText;
  }[] = [
    {
      fitted: draft.check(
        fitId(fields.itemCode, 10, textWidth, measure, { shrinkTo: 8 }),
        '품목코드',
      ),
      field: 'itemCode',
    },
    ...(short === null
      ? []
      : [
          {
            fitted: draft.check(
              fitId(short, 8, textWidth, measure, { shrinkTo: 7, maxLines: 1 }),
              '짧은 LOT 번호',
            ),
            field: 'shortLotNo',
          },
        ]),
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
  rows.push(
    lineRow === undefined
      ? {
          fitted: fitId(fields.date ?? '', datePoint, textWidth - markWidth - 8, measure, {
            maxLines: 1,
          }),
          field: 'date',
          mark: fields.mark,
        }
      : {
          fitted: { point: datePoint, lines: [lineRow.date], fits: true },
          field: 'date',
          mark: fields.mark,
          line: lineRow.line,
        },
  );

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
    if (row.line !== undefined) {
      draft.lines(
        'productionLine',
        x0 + pad,
        y + lineHeight(row.fitted.point) - lineHeight(row.line.point),
        row.line,
      );
      if (row.fitted.lines[0] !== '')
        draft.lines(
          row.field,
          x0 + leftWidth - pad - markWidth - lineRowGap,
          y,
          row.fitted,
          'right',
        );
    } else if (row.fitted.lines[0] !== '')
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

const present = (value: string | null): value is string => value !== null && value.trim() !== '';

export const layoutWideLotSheet = (
  fields: SmallLotSheetFields,
  paper: LabelPaperSize,
  measure: SheetMeasure = measureAscii,
): LabelSheet => {
  const area = safeAreaOf(paper);
  const draft = createSheetDraft(measure);
  const pad = 6;
  draft.frame(area.left, area.top, area.right, area.bottom);
  const x0 = area.left + RULE;
  const x1 = area.right - RULE;
  const y0 = area.top + RULE;
  const y1 = area.bottom - RULE;
  const innerHeight = y1 - y0;

  const titleHeight = 4 + lineHeight(8) + 4;
  const modules = qrModulesOf(fields.lotNo);
  let cell = 6;
  while (cell > 5 && titleHeight + RULE + (modules + 8) * cell > innerHeight) cell -= 1;
  const side = modules * cell;
  const quiet = 4 * cell;
  const columnWidth = side + 2 * quiet;
  if (titleHeight + RULE + columnWidth > innerHeight) draft.overflow.push('QR 칸 부족');
  const markWidth = present(fields.mark) ? measure(fields.mark, 8) + 6 : 0;
  const titleFit = fitId(fields.title, 8, columnWidth - 2 * pad - markWidth, measure, {
    shrinkTo: 7,
    maxLines: 1,
  });
  draft.text(
    'title',
    x0 + pad,
    y0 + 4 + lineHeight(8) - lineHeight(titleFit.point),
    titleFit.point,
    titleFit.lines[0] ?? '',
  );
  if (present(fields.mark))
    draft.text('issueSeq', x0 + columnWidth - pad, y0 + 4, 8, fields.mark, 'right');
  draft.hline(x0, x0 + columnWidth, y0 + titleHeight);
  const qrTop = y0 + titleHeight + RULE;
  const qr = {
    x: x0 + quiet,
    y: qrTop + Math.floor((y1 - qrTop - columnWidth) / 2) + quiet,
    side,
    cell,
    content: fields.lotNo,
  };
  draft.vline(x0 + columnWidth, y0, y1);

  const tableX = x0 + columnWidth + RULE;
  const captionWidth = measureAscii('LOT NO', 7) + 2 * pad;
  const valueX = tableX + captionWidth + RULE;
  const valueWidth = x1 - valueX - 2 * pad;

  const rows: { caption: string; parts: { fitted: FittedText; field: string }[] }[] = [
    {
      caption: 'ITEM',
      parts: [
        {
          fitted: draft.check(
            fitId(fields.itemCode, 14, valueWidth, measure, { shrinkTo: 10 }),
            '품목코드',
          ),
          field: 'itemCode',
        },
      ],
    },
  ];
  if (present(fields.itemName))
    rows.push({
      caption: 'NAME',
      parts: [
        {
          fitted: fitName(fields.itemName, 10, valueWidth, measure, { floor: 8 }),
          field: 'itemName',
        },
      ],
    });
  if (fields.qty !== null)
    rows.push({
      caption: 'QTY',
      parts: [
        {
          fitted: draft.check(
            fitId(sheetQty(fields.qty, fields.uomCode), 14, valueWidth, measure, {
              shrinkTo: 10,
              maxLines: 1,
            }),
            '수량',
          ),
          field: 'qty',
        },
      ],
    });
  if (present(fields.date))
    rows.push({
      caption: 'DATE',
      parts: [
        {
          fitted: fitId(fields.date, 9, valueWidth, measure, { maxLines: 1 }),
          field: 'date',
        },
      ],
    });
  rows.push({
    caption: 'LOT NO',
    parts: [
      {
        fitted: draft.check(
          fitId(fields.lotNo, 9, valueWidth, measure, { shrinkTo: 7 }),
          'LOT 번호',
        ),
        field: 'lotNo',
      },
    ],
  });

  const contentHeight = (row: (typeof rows)[number]): number =>
    row.parts.reduce((sum, part) => sum + fittedHeight(part.fitted), 0) +
    (row.parts.length - 1) * 2;
  let rowPad = 6;
  let natural = 0;
  for (; rowPad >= 1; rowPad -= 1) {
    natural =
      rows.reduce((sum, row) => sum + contentHeight(row) + 2 * rowPad, 0) +
      (rows.length - 1) * RULE;
    if (natural <= innerHeight) break;
  }
  if (natural > innerHeight) draft.overflow.push(`세로 ${String(natural - innerHeight)}점 넘침`);
  const extra = Math.max(0, innerHeight - natural);
  const per = Math.floor(extra / rows.length);
  draft.vline(tableX + captionWidth, y0, y1);
  let y = y0;
  rows.forEach((row, index) => {
    const height =
      contentHeight(row) +
      2 * Math.max(rowPad, 1) +
      per +
      (index === rows.length - 1 ? extra - per * rows.length : 0);
    const top = y + Math.floor((height - contentHeight(row)) / 2);
    const firstPoint = row.parts[0]?.fitted.point ?? 7;
    draft.text(
      'caption',
      tableX + pad,
      top + Math.floor((lineHeight(firstPoint) - lineHeight(7)) / 2),
      7,
      row.caption,
    );
    let partTop = top;
    for (const part of row.parts)
      partTop += draft.lines(part.field, valueX + pad, partTop, part.fitted) + 2;
    y += height;
    if (index < rows.length - 1) {
      draft.hline(tableX, x1, y);
      y += RULE;
    }
  });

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

export const layoutLotSheet = (
  fields: SmallLotSheetFields,
  paper: LabelPaperSize = PRODUCTION_DEFAULT_PAPER,
  measure: SheetMeasure = measureAscii,
): LabelSheet =>
  lotSheetKindOf(paper) === 'B'
    ? layoutWideLotSheet(fields, paper, measure)
    : layoutSmallLotSheet(fields, paper, measure);

export interface ProductionSheetFields {
  itemCode: string;
  itemName: string | null;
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

export const layoutProductionSheet = (
  fields: ProductionSheetFields,
  paper: LabelPaperSize = PRODUCTION_DEFAULT_PAPER,
  measure: SheetMeasure = measureAscii,
): LabelSheet =>
  layoutLotSheet(
    {
      title: productionTitleOf(fields.wip),
      itemCode: fields.itemCode,
      itemName: fields.itemName,
      qty: fields.qty,
      uomCode: fields.uomCode,
      date: fields.producedOn,
      mark: `#${String(fields.issueSeq)}`,
      lotNo: fields.lotNo,
    },
    paper,
    measure,
  );
