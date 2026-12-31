import { canDrawHangul, rasterizeHangul, type LotLabelRasterizer } from './lot-label-tspl';
import { lotSheetKindOf } from './production-sheet';
import {
  MIN_POINT,
  PAPER_50X30,
  assertSheetFits,
  createSheetDraft,
  fitCodeList,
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
    nameWrap: 7,
    code: 8,
    codeFloor: 7,
    qty: 28,
    cart: 7,
    line: 7,
    lineFloor: 7,
    foot: 7,
    cell: 4,
    showsLotCount: false,
  },
  B: {
    gap: 6,
    name: 22,
    nameFloor: 14,
    nameWrap: 14,
    code: 14,
    codeFloor: 10,
    qty: 56,
    cart: 16,
    line: 14,
    lineFloor: 11,
    foot: 12,
    cell: 8,
    showsLotCount: true,
  },
} as const;

const fitQtyPoint = (
  content: string,
  point: number,
  maxWidth: number,
  maxHeight: number,
  measure: SheetMeasure,
): number | null => {
  for (let size = point; size >= MIN_POINT; size -= 1)
    if (measure(content, size) <= maxWidth && lineHeight(size) <= maxHeight) return size;

  return null;
};

const fitLineNames = (
  names: readonly string[],
  point: number,
  floor: number,
  max: number,
  measure: SheetMeasure,
): FittedText | null => {
  const listed = fitCodeList(names, point, max, measure, { shrinkTo: floor });
  const [first] = names;

  if (listed !== null || first === undefined) return listed;

  const rest = names.length > 1 ? ` +${String(names.length - 1)}` : '';
  const name = fitName(first, MIN_POINT, max - measure(rest, MIN_POINT), measure, { maxLines: 1 });

  return { ...name, lines: [`${name.lines[0] ?? ''}${rest}`] };
};

const layoutSheet = (
  fields: CartSheetFields,
  paper: LabelPaperSize,
  measure: SheetMeasure,
): LabelSheet => {
  const size = SIZES[lotSheetKindOf(paper)];
  const { gap } = size;
  const area = safeAreaOf(paper);
  const draft = createSheetDraft(measure);
  const fullWidth = area.right - area.left;

  const nameOnce = fitName(fields.itemName, size.name, fullWidth, measure, {
    floor: size.nameFloor,
  });
  const name =
    nameOnce.lines.length === 1
      ? nameOnce
      : fitName(fields.itemName, size.nameWrap, fullWidth, measure);
  draft.lines('itemName', area.left, area.top, name);
  const bodyTop = area.top + fittedHeight(name) + gap;

  const modules = qrModulesOf(fields.qrContent);
  const cells = modules + QR_QUIET_CELLS;
  const room = area.bottom - bodyTop;
  let cell: number = size.cell;
  while (cell > MIN_QR_CELL && cells * cell > Math.min(room, fullWidth * 0.45)) cell -= 1;
  if (cells * cell > room || cells * cell > fullWidth * 0.6) draft.overflow.push('QR 칸이 모자람');
  const side = modules * cell;
  const qr = {
    x: area.right - side,
    y: area.bottom - side,
    side,
    cell,
    content: fields.qrContent,
  };
  const textWidth = qr.x - QR_QUIET_CELLS * cell - area.left;

  const code = draft.check(
    fitId(fields.itemCode, size.code, textWidth, measure, { shrinkTo: size.codeFloor }),
    '품목코드',
  );
  draft.lines('itemCode', area.left, bodyTop, code);
  const qtyTop = bodyTop + fittedHeight(code) + gap;

  const orderNo = draft.check(
    fitId(
      size.showsLotCount
        ? `${fields.pickingOrderNo}  ${String(fields.lotCount)} LOT`
        : fields.pickingOrderNo,
      size.foot,
      textWidth,
      measure,
      {
        shrinkTo: MIN_POINT,
        maxLines: 1,
      },
    ),
    '피킹번호',
  );
  let top = area.bottom - fittedHeight(orderNo);
  draft.lines('pickingOrderNo', area.left, top, orderNo);

  const lines = fitLineNames(fields.lineNames ?? [], size.line, size.lineFloor, textWidth, measure);
  if (lines !== null) {
    top -= fittedHeight(lines) + gap;
    draft.lines('productionLine', area.left, top, lines);
  }

  const cart = draft.check(
    fitId(
      [`${CART_TITLE} ${String(fields.cartNo)}`, fields.warehouseCode ?? ''].join('  ').trim(),
      size.cart,
      textWidth,
      measure,
      { shrinkTo: MIN_POINT, maxLines: 1 },
    ),
    '대차 번호',
  );
  top -= fittedHeight(cart) + gap;
  draft.lines('cart', area.left, top, cart);

  const qty = sheetQty(fields.qty, fields.uomCode);
  const qtyPoint = fitQtyPoint(qty, size.qty, textWidth, top - qtyTop, measure);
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

export const layoutCartSheet = (
  fields: CartSheetFields,
  paper: LabelPaperSize = PAPER_50X30,
  measure: SheetMeasure = measureAscii,
): LabelSheet => layoutSheet(fields, paper, measure);

export const cartRasterizer = (): LotLabelRasterizer | undefined =>
  canDrawHangul() ? rasterizeHangul : undefined;

export const buildCartLabelBytes = (
  fields: CartSheetFields,
  paper: LabelPaperSize = PAPER_50X30,
  rasterize: LotLabelRasterizer | undefined = cartRasterizer(),
): Uint8Array =>
  sheetBytes(assertSheetFits(layoutCartSheet(fields, paper, sheetMeasure(rasterize))), rasterize);
