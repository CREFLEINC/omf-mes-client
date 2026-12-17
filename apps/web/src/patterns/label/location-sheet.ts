import {
  PAPER_50X30,
  createSheetDraft,
  CAPTION_HEIGHT,
  captionBlockHeight,
  drawCaptionCell,
  fitId,
  fitName,
  fittedHeight,
  lineHeight,
  measureAscii,
  MIN_POINT,
  qrModulesOf,
  RULE,
  safeAreaOf,
  type CaptionPart,
  type FittedText,
  type LabelPaperSize,
  type LabelSheet,
  type SheetMeasure,
} from './sheet';

export interface LocationSheetFields {
  warehouseCode: string;
  locationCode: string;
  aliasName: string | null;
  issueSeq: number;
}

export type LocationSheetKind = 'B' | 'S';

export const locationSheetKindOf = (paper: LabelPaperSize): LocationSheetKind =>
  paper.widthMm >= 90 ? 'B' : 'S';

export const LOCATION_DEFAULT_PAPER = PAPER_50X30;

const aliasOf = (fields: LocationSheetFields): string | null => {
  const alias = fields.aliasName?.trim() ?? '';

  return alias === '' ? null : alias;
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

const pointFor = (height: number, cap: number): number => {
  let point = cap;
  while (point > MIN_POINT && lineHeight(point) > height) point -= 1;

  return point;
};

const halvesOf = (total: number): [number, number] => {
  const first = Math.floor((total - RULE) / 2);

  return [first, total - RULE - first];
};

const layoutS = (
  fields: LocationSheetFields,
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
  const alias = aliasOf(fields);

  const cell = 4;
  const modules = qrModulesOf(fields.locationCode);
  const side = modules * cell;
  const quiet = 4 * cell;
  const qrWidth = side + 2 * quiet;
  const upperHeight = y1 - y0;
  if (qrWidth > upperHeight) draft.overflow.push(`QR 칸 ${String(qrWidth - upperHeight)}점 부족`);
  const qr = {
    x: x1 - qrWidth + quiet,
    y: y0 + Math.floor((upperHeight - qrWidth) / 2) + quiet,
    side,
    cell,
    content: fields.locationCode,
  };

  const leftWidth = fullWidth - qrWidth;
  const textWidth = leftWidth - 2 * pad;
  const titleHeight = lineHeight(8) + 6;
  draft.text('title', x0 + pad, y0 + 3, 8, 'LOCATION');
  draft.text('issueSeq', x0 + leftWidth - pad, y0 + 3, 8, `#${String(fields.issueSeq)}`, 'right');
  draft.hline(x0, x0 + leftWidth, y0 + titleHeight);

  const bodyTop = y0 + titleHeight + RULE;
  const [upperRow, lowerRow] = halvesOf(y1 - bodyTop);
  const fitBig = (point: number): FittedText =>
    alias === null
      ? draft.check(
          fitId(fields.locationCode, point, textWidth, measure, { shrinkTo: Math.min(point, 10) }),
          '위치 코드',
        )
      : fitName(alias, point, textWidth, measure, { floor: Math.min(point, 10) });
  const fitWarehouse = (point: number): FittedText =>
    fitId(`WH ${fields.warehouseCode}`, point, textWidth, measure, {
      shrinkTo: Math.min(point, 10),
      maxLines: 1,
    });
  const firstBig = fitBig(pointFor(Math.min(upperRow, lowerRow) - 4, 20));
  const warehouse = fitWarehouse(firstBig.point);
  const big = warehouse.point < firstBig.point ? fitBig(warehouse.point) : firstBig;

  const placeRow = (top: number, height: number, fitted: FittedText, field: string): void => {
    const used = fittedHeight(fitted);
    if (used > height) draft.overflow.push('왼쪽 칸 부족');
    const y = top + Math.max(0, Math.floor((height - used) / 2));
    draft.lines(field, x0 + pad, y, fitted);
  };

  placeRow(bodyTop, upperRow, big, alias === null ? 'locationCode' : 'aliasName');
  const lowerTop = bodyTop + upperRow + RULE;
  draft.hline(x0, x0 + leftWidth, bodyTop + upperRow);
  placeRow(lowerTop, lowerRow, warehouse, 'warehouseCode');

  return sheetOf(paper, area, draft, qr);
};

const layoutB = (
  fields: LocationSheetFields,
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
  const modules = qrModulesOf(fields.locationCode);
  let cell = 8;
  while (cell > 6 && titleHeight + RULE + (modules + 8) * cell > innerHeight) cell -= 1;
  const side = modules * cell;
  const quiet = 4 * cell;
  const columnWidth = side + 2 * quiet;
  if (titleHeight + RULE + columnWidth > innerHeight) draft.overflow.push('QR 칸 부족');
  draft.text('title', x0 + pad, y0 + 4, 8, 'LOCATION');
  if (bilingual) draft.text('title', x0 + pad, y0 + 4 + lineHeight(8) + 2, 7, 'Vị trí');
  draft.text('issueSeq', x0 + columnWidth - pad, y0 + 4, 8, `#${String(fields.issueSeq)}`, 'right');
  draft.hline(x0, x0 + columnWidth, y0 + titleHeight);
  const qrTop = y0 + titleHeight + RULE;
  const qr = {
    x: x0 + quiet,
    y: qrTop + Math.floor((y1 - qrTop - columnWidth) / 2) + quiet,
    side,
    cell,
    content: fields.locationCode,
  };
  draft.vline(x0 + columnWidth, y0, y1);

  const tableX = x0 + columnWidth + RULE;
  const textWidth = x1 - tableX - 2 * pad;
  const alias = aliasOf(fields);
  const [upperCell, lowerCell] = halvesOf(innerHeight);
  const start = pointFor(Math.min(upperCell, lowerCell) - CAPTION_HEIGHT - 2 * pad, 40);
  const fitUpper = (point: number): FittedText =>
    alias === null
      ? draft.check(
          fitId(fields.locationCode, point, textWidth, measure, { shrinkTo: Math.min(point, 16) }),
          '위치 코드',
        )
      : fitName(alias, point, textWidth, measure, { floor: Math.min(point, 16) });
  const fitWarehouse = (point: number): FittedText =>
    fitId(fields.warehouseCode, point, textWidth, measure, {
      shrinkTo: Math.min(point, 16),
      maxLines: 1,
    });
  const firstUpper = fitUpper(start);
  const warehouse = fitWarehouse(firstUpper.point);
  const upperFitted = warehouse.point < firstUpper.point ? fitUpper(warehouse.point) : firstUpper;
  const upper: { caption: string; parts: CaptionPart[] } = {
    caption: alias === null ? both('LOCATION CODE', 'Mã vị trí') : both('ALIAS', 'Tên gọi'),
    parts: [{ fitted: upperFitted, field: alias === null ? 'locationCode' : 'aliasName' }],
  };
  const lower = {
    caption: both('WAREHOUSE', 'Kho'),
    parts: [{ fitted: warehouse, field: 'warehouseCode' }],
  };

  const cells = [
    { ...upper, top: y0, height: upperCell },
    { ...lower, top: y0 + upperCell + RULE, height: lowerCell },
  ];
  for (const each of cells) {
    const need = captionBlockHeight(each.parts) + 2 * pad;
    if (need > each.height) draft.overflow.push(`세로 ${String(need - each.height)}점 넘침`);
    drawCaptionCell(draft, tableX, each.top, each.height, each.caption, each.parts, pad);
  }
  draft.hline(tableX, x1, y0 + upperCell);

  return sheetOf(paper, area, draft, qr);
};

export const layoutLocationSheet = (
  fields: LocationSheetFields,
  paper: LabelPaperSize = LOCATION_DEFAULT_PAPER,
  {
    measure = measureAscii,
    bilingual = false,
  }: { measure?: SheetMeasure; bilingual?: boolean } = {},
): LabelSheet =>
  locationSheetKindOf(paper) === 'B'
    ? layoutB(fields, paper, measure, bilingual)
    : layoutS(fields, paper, measure);
