import { canDrawHangul, rasterizeHangul, type LotLabelRasterizer } from './lot-label-tspl';
import { lotSheetKindOf } from './production-sheet';
import {
  MIN_POINT,
  PAPER_50X30,
  assertSheetFits,
  createSheetDraft,
  fitId,
  fitName,
  fittedHeight,
  lineHeight,
  measureAscii,
  qrModulesOf,
  safeAreaOf,
  sheetBytes,
  sheetMeasure,
  sheetQty,
  type FittedText,
  type LabelPaperSize,
  type LabelSheet,
  type SheetMeasure,
} from './sheet';

export interface CartSheetFields {
  itemCode: string;
  itemName: string;
  qty: number;
  uomCode: string;
  cartNo: number;
  warehouseCode: string | null;
  pickingOrderNo: string;
  lotCount: number;
  qrContent: string;
  lineNames?: readonly string[];
}

export const CART_TITLE = 'CART';

const MIN_QR_CELL = 4;
const QR_QUIET_CELLS = 4;

const SIZES = {
  S: {
    gap: 2,
    name: 11,
    nameFloor: 8,
    code: 8,
    codeFloor: 7,
    qty: 28,
    qtyFloor: 13,
    cart: 16,
    cartFloor: 12,
    line: 8,
    lineFloor: 7,
    foot: 7,
    cell: 4,
    showsLotCount: false,
  },
  B: {
    gap: 6,
    name: 22,
    nameFloor: 14,
    code: 14,
    codeFloor: 10,
    qty: 56,
    qtyFloor: 24,
    cart: 32,
    cartFloor: 22,
    line: 16,
    lineFloor: 11,
    foot: 12,
    cell: 8,
    showsLotCount: true,
  },
} as const;

const fitPoint = (
  content: string,
  point: number,
  floor: number,
  maxWidth: number,
  maxHeight: number,
  measure: SheetMeasure,
): number | null => {
  for (let size = point; size >= floor; size -= 1)
    if (measure(content, size) <= maxWidth && lineHeight(size) <= maxHeight) return size;

  return null;
};

const fitDestination = (
  warehouseCode: string | null,
  lineNames: readonly string[],
  point: number,
  floor: number,
  max: number,
  measure: SheetMeasure,
): FittedText | null => {
  const textOf = (shown: number): string =>
    [
      warehouseCode ?? '',
      lineNames.slice(0, shown).join(', '),
      shown < lineNames.length ? `+${String(lineNames.length - shown)}` : '',
    ]
      .filter((each) => each !== '')
      .join(' ');

  if (textOf(lineNames.length) === '') return null;

  for (let shown = lineNames.length; shown > 0; shown -= 1)
    for (let size = point; size >= floor; size -= 1)
      if (measure(textOf(shown), size) <= max)
        return { point: size, lines: [textOf(shown)], fits: true };

  return fitName(textOf(Math.min(1, lineNames.length)), floor, max, measure, { maxLines: 3 });
};

const layoutSheet = (
  fields: CartSheetFields,
  paper: LabelPaperSize,
  measure: SheetMeasure,
  nameLines: number,
  isLast: boolean,
): LabelSheet => {
  const size = SIZES[lotSheetKindOf(paper)];
  const { gap } = size;
  const area = safeAreaOf(paper);
  const draft = createSheetDraft(measure);
  const fullWidth = area.right - area.left;
  const fullHeight = area.bottom - area.top;

  const modules = qrModulesOf(fields.qrContent);
  const cells = modules + QR_QUIET_CELLS;
  const cartRoom = lineHeight(size.cartFloor);
  let cell: number = size.cell;
  while (
    cell > MIN_QR_CELL &&
    (cells * cell + cartRoom > fullHeight || cells * cell > fullWidth * 0.45)
  )
    cell -= 1;
  if (cells * cell + cartRoom > fullHeight || cells * cell > fullWidth * 0.6)
    draft.overflow.push('QR 칸이 모자람');
  const side = modules * cell;
  const quiet = QR_QUIET_CELLS * cell;
  const qr = {
    x: area.right - side,
    y: area.bottom - side,
    side,
    cell,
    content: fields.qrContent,
  };

  const cart = `${CART_TITLE} ${String(fields.cartNo)}`;
  const cartWidth = side + quiet;
  const cartPoint = fitPoint(
    cart,
    size.cart,
    MIN_POINT,
    cartWidth,
    qr.y - quiet - area.top,
    measure,
  );
  if (cartPoint === null) draft.overflow.push('대차 번호');
  else
    draft.text(
      'cart',
      Math.min(
        qr.x + Math.floor((side - measure(cart, cartPoint)) / 2),
        area.right - measure(cart, cartPoint),
      ),
      qr.y - quiet - lineHeight(cartPoint),
      cartPoint,
      cart,
    );

  const textWidth = fullWidth - side - quiet;
  const name = fitName(fields.itemName, size.name, textWidth, measure, {
    floor: size.nameFloor,
    maxLines: nameLines,
  });
  draft.lines('itemName', area.left, area.top, name);
  const codeTop = area.top + fittedHeight(name) + gap;
  const code = draft.check(
    fitId(fields.itemCode, size.code, textWidth, measure, { shrinkTo: size.codeFloor }),
    '품목코드',
  );
  draft.lines('itemCode', area.left, codeTop, code);
  const qtyTop = codeTop + fittedHeight(code) + gap;

  const orderNo = draft.check(
    fitId(
      size.showsLotCount
        ? `${fields.pickingOrderNo}  ${String(fields.lotCount)} LOT`
        : fields.pickingOrderNo,
      size.foot,
      textWidth,
      measure,
      { shrinkTo: MIN_POINT, maxLines: 1 },
    ),
    '피킹번호',
  );
  let top = area.bottom - fittedHeight(orderNo);
  draft.lines('pickingOrderNo', area.left, top, orderNo);

  const destination = fitDestination(
    fields.warehouseCode,
    fields.lineNames ?? [],
    size.line,
    size.lineFloor,
    textWidth,
    measure,
  );
  if (destination !== null) {
    top -= fittedHeight(destination) + gap;
    draft.lines('destination', area.left, top, destination);
  }

  const qty = sheetQty(fields.qty, fields.uomCode);
  const qtyPoint = fitPoint(
    qty,
    size.qty,
    isLast ? MIN_POINT : size.qtyFloor,
    textWidth,
    top - qtyTop,
    measure,
  );
  if (qtyPoint === null) draft.overflow.push('수량');
  else
    draft.text(
      'qty',
      area.left,
      qtyTop + Math.floor((top - qtyTop - lineHeight(qtyPoint)) / 2),
      qtyPoint,
      qty,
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

const MOST_NAME_LINES = 3;

export const layoutCartSheet = (
  fields: CartSheetFields,
  paper: LabelPaperSize = PAPER_50X30,
  measure: SheetMeasure = measureAscii,
): LabelSheet => {
  for (let nameLines = MOST_NAME_LINES; nameLines > 0; nameLines -= 1) {
    const sheet = layoutSheet(fields, paper, measure, nameLines, false);

    if (sheet.overflow.length === 0) return sheet;
  }

  return layoutSheet(fields, paper, measure, 1, true);
};

export const cartRasterizer = (): LotLabelRasterizer | undefined =>
  canDrawHangul() ? rasterizeHangul : undefined;

export const buildCartLabelBytes = (
  fields: CartSheetFields,
  paper: LabelPaperSize = PAPER_50X30,
  rasterize: LotLabelRasterizer | undefined = cartRasterizer(),
): Uint8Array =>
  sheetBytes(assertSheetFits(layoutCartSheet(fields, paper, sheetMeasure(rasterize))), rasterize);
