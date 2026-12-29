import { materialUnitOf } from '@omf-mes/domain';

import { shortLotNoOf } from '../lot-short-no';
import { canDrawHangul, rasterizeHangul, type LotLabelRasterizer } from './lot-label-tspl';
import {
  PAPER_100X50,
  assertSheetFits,
  captionBlockHeight,
  createSheetDraft,
  drawCaptionCell,
  fitCodeList,
  fitId,
  fitName,
  fittedHeight,
  isSpecPaper,
  layoutWithLineCodes,
  lineHeight,
  measureAscii,
  qrModulesOf,
  RULE,
  safeAreaOf,
  sheetBytes,
  sheetMeasure,
  sheetQty,
  splitWidth,
  type CaptionPart,
  type FittedText,
  type LabelPaperSize,
  type LabelSheet,
  type SheetMeasure,
} from './sheet';

export interface MaterialLotLabelFields {
  itemCode: string;
  itemName: string | null;
  lotNo: string;
  qty: number;
  uomCode: string | null;
  qtyKind: 'initial' | 'current';
  issueSeq: number;
  supplier: string | null;
  supplierLotNo: string | null;
  createdAt: string | null;
  packing: string | null;
  lineCodes?: readonly string[];
}

export type MaterialSheetKind = 'A' | 'B';

export const materialSheetKindOf = (paper: LabelPaperSize): MaterialSheetKind =>
  paper.heightMm >= 90 ? 'A' : 'B';

export const MATERIAL_DEFAULT_PAPER = PAPER_100X50;

export interface MaterialSheetOptions {
  measure?: SheetMeasure;
  bilingual?: boolean;
}

const present = (value: string | null): value is string => value !== null && value.trim() !== '';

const LOT_NAMES = {
  title: 'MATERIAL LOT',
  titleVi: 'Lô nguyên vật liệu',
  no: 'LOT NO',
  noVi: 'Số lô',
};

const BOX_NAMES = {
  title: 'MATERIAL BOX',
  titleVi: 'Thùng nguyên vật liệu',
  no: 'BOX NO',
  noVi: 'Mã thùng',
};

const unitNamesOf = (lotNo: string) =>
  materialUnitOf(lotNo, true) === 'box' ? BOX_NAMES : LOT_NAMES;

const captionsOf = (bilingual: boolean) => {
  const both = (en: string, vi: string): string => (bilingual ? `${en} / ${vi}` : en);

  return {
    itemCode: both('ITEM CODE', 'Mã hàng'),
    itemName: both('ITEM NAME', 'Tên hàng'),
    initialQty: both('INITIAL QTY', 'Số lượng ban đầu'),
    currentQty: both('QTY', 'Số lượng'),
    packing: both('PACKING', 'Đóng gói'),
    line: both('LINE', 'Dòng sản xuất'),
    supplier: both('SUPPLIER', 'Nhà cung cấp'),
    supplierLot: both('SUPPLIER LOT', 'Lô NCC'),
    date: both('DATE', 'Ngày tạo'),
  };
};

const layoutA = (
  fields: MaterialLotLabelFields,
  paper: LabelPaperSize,
  measure: SheetMeasure,
  bilingual: boolean,
  pad = 10,
): LabelSheet => {
  const area = safeAreaOf(paper);
  const draft = createSheetDraft(measure);
  const caption = captionsOf(bilingual);
  const names = unitNamesOf(fields.lotNo);
  draft.frame(area.left, area.top, area.right, area.bottom);
  const x0 = area.left + RULE;
  const x1 = area.right - RULE;
  const fullWidth = x1 - x0;
  const textWidth = fullWidth - 2 * pad;

  interface Row {
    height: number;
    block?: boolean;
    draw: (y: number, height: number) => void;
  }
  const rows: Row[] = [];

  const seq = `#${String(fields.issueSeq)}`;
  const headHeight = lineHeight(11) + (bilingual ? 2 + lineHeight(8) : 0);
  rows.push({
    height: headHeight,
    draw: (y, height) => {
      const top = y + Math.floor((height - headHeight) / 2);
      draft.text(
        'title',
        x0 + Math.floor((fullWidth - measure(names.title, 11)) / 2),
        top,
        11,
        names.title,
      );
      if (bilingual)
        draft.text(
          'title',
          x0 + Math.floor((fullWidth - measure(names.titleVi, 8)) / 2),
          top + lineHeight(11) + 2,
          8,
          names.titleVi,
        );
      draft.text(
        'issueSeq',
        x1 - pad,
        y + Math.floor((height - lineHeight(9)) / 2),
        9,
        seq,
        'right',
      );
    },
  });

  const full = (label: string, parts: CaptionPart[]): void => {
    rows.push({
      height: captionBlockHeight(parts),
      draw: (y, height) => {
        drawCaptionCell(draft, x0, y, height, label, parts, pad);
      },
    });
  };

  full(caption.itemCode, [
    {
      fitted: draft.check(
        fitId(fields.itemCode, 16, textWidth, measure, { shrinkTo: 12 }),
        '품목코드',
      ),
      field: 'itemCode',
    },
  ]);
  if (present(fields.itemName))
    full(caption.itemName, [
      { fitted: fitName(fields.itemName, 10, textWidth, measure, { floor: 8 }), field: 'itemName' },
    ]);
  full(bilingual ? `${names.no} / ${names.noVi}` : names.no, [
    {
      fitted: draft.check(fitId(fields.lotNo, 11, textWidth, measure, { shrinkTo: 9 }), 'LOT 번호'),
      field: 'lotNo',
    },
  ]);

  const qtyText = sheetQty(fields.qty, fields.uomCode);
  const qtyCaption = fields.qtyKind === 'initial' ? caption.initialQty : caption.currentQty;
  if (present(fields.packing)) {
    const packing = fields.packing;
    const [widthA, widthB] = splitWidth(
      fullWidth - RULE,
      Math.max(measure(qtyCaption, 7), measure(qtyText, 16)) + 2 * pad,
      Math.max(measure(caption.packing, 7), measure(packing, 10)) + 2 * pad,
    );
    const qtyParts = [
      {
        fitted: draft.check(
          fitId(qtyText, 16, widthA - 2 * pad, measure, { shrinkTo: 12, maxLines: 1 }),
          '수량',
        ),
        field: 'qty',
      },
    ];
    const packParts = [
      {
        fitted: draft.check(
          fitId(packing, 10, widthB - 2 * pad, measure, { shrinkTo: 8, maxLines: 1 }),
          '포장 구성',
        ),
        field: 'packing',
      },
    ];
    rows.push({
      height: Math.max(captionBlockHeight(qtyParts), captionBlockHeight(packParts)),
      draw: (y, height) => {
        drawCaptionCell(draft, x0, y, height, qtyCaption, qtyParts, pad);
        draft.vline(x0 + widthA, y, y + height);
        drawCaptionCell(draft, x0 + widthA + RULE, y, height, caption.packing, packParts, pad);
      },
    });
  } else {
    full(qtyCaption, [
      {
        fitted: draft.check(
          fitId(qtyText, 16, textWidth, measure, { shrinkTo: 12, maxLines: 1 }),
          '수량',
        ),
        field: 'qty',
      },
    ]);
  }

  const cell = 7;
  const modules = qrModulesOf(fields.lotNo);
  const side = modules * cell;
  const quiet = 4 * cell;
  const qrWidth = side + 2 * quiet;
  const leftWidth = fullWidth - RULE - qrWidth;
  const leftText = leftWidth - 2 * pad;
  const left: { label: string; parts: CaptionPart[] }[] = [];
  const lineFit = fitCodeList(fields.lineCodes ?? [], 10, leftText, measure, {
    shrinkTo: 8,
    asciiOnly: !bilingual,
  });
  if (lineFit !== null)
    left.push({ label: caption.line, parts: [{ fitted: lineFit, field: 'productionLine' }] });
  if (present(fields.supplier))
    left.push({
      label: caption.supplier,
      parts: [
        {
          fitted: fitName(fields.supplier, 10, leftText, measure, { floor: 8 }),
          field: 'supplier',
        },
      ],
    });
  if (present(fields.supplierLotNo))
    left.push({
      label: caption.supplierLot,
      parts: [
        {
          fitted: draft.check(
            fitId(fields.supplierLotNo, 10, leftText, measure, { shrinkTo: 8 }),
            '공급사 LOT',
          ),
          field: 'supplierLotNo',
        },
      ],
    });
  if (present(fields.createdAt))
    left.push({
      label: caption.date,
      parts: [
        {
          fitted: fitId(fields.createdAt, 10, leftText, measure, { maxLines: 1 }),
          field: 'createdAt',
        },
      ],
    });
  let qr = { x: 0, y: 0, side, cell, content: fields.lotNo };
  const leftNatural =
    left.reduce((sum, cellRow) => sum + captionBlockHeight(cellRow.parts) + 2 * pad, 0) +
    Math.max(0, left.length - 1) * RULE;
  rows.push({
    height: Math.max(leftNatural, qrWidth) - 2 * pad,
    block: true,
    draw: (y, height) => {
      draft.vline(x0 + leftWidth, y, y + height);
      const qrTop = y + Math.floor((height - qrWidth) / 2) + quiet;
      qr = { x: x0 + leftWidth + RULE + quiet, y: qrTop, side, cell, content: fields.lotNo };
      if (left.length === 0) return;
      const each = Math.floor((height - (left.length - 1) * RULE) / left.length);
      let top = y;
      left.forEach((cellRow, index) => {
        const cellHeight = index === left.length - 1 ? y + height - top : each;
        drawCaptionCell(draft, x0, top, cellHeight, cellRow.label, cellRow.parts, pad);
        top += cellHeight;
        if (index < left.length - 1) {
          draft.hline(x0, x0 + leftWidth, top);
          top += RULE;
        }
      });
    },
  });

  const inner = area.bottom - area.top - 2 * RULE;
  const natural =
    rows.reduce((sum, row) => sum + row.height + 2 * pad, 0) + (rows.length - 1) * RULE;
  if (natural > inner && pad > 6) return layoutA(fields, paper, measure, bilingual, pad - 1);
  if (natural > inner) draft.overflow.push(`세로 ${String(natural - inner)}점 넘침`);
  const extra = Math.max(0, inner - natural);
  const per = Math.floor(extra / rows.length);
  let y = area.top + RULE;
  rows.forEach((row, index) => {
    const height =
      row.height + 2 * pad + per + (index === rows.length - 1 ? extra - per * rows.length : 0);
    row.draw(y, height);
    y += height;
    if (index < rows.length - 1) {
      draft.hline(x0, x1, y);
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

const layoutB = (
  fields: MaterialLotLabelFields,
  paper: LabelPaperSize,
  measure: SheetMeasure,
  bilingual: boolean,
  short: string | null,
): LabelSheet => {
  const area = safeAreaOf(paper);
  const draft = createSheetDraft(measure);
  const pad = 6;
  const names = unitNamesOf(fields.lotNo);
  draft.frame(area.left, area.top, area.right, area.bottom);
  const x0 = area.left + RULE;
  const x1 = area.right - RULE;
  const y0 = area.top + RULE;
  const y1 = area.bottom - RULE;
  const innerHeight = y1 - y0;

  const titleHeight = 4 + lineHeight(8) + (bilingual ? 2 + lineHeight(7) : 0) + 4;
  const modules = qrModulesOf(fields.lotNo);
  let cell = 6;
  while (cell > 5 && titleHeight + RULE + (modules + 8) * cell > innerHeight) cell -= 1;
  const side = modules * cell;
  const quiet = 4 * cell;
  const columnWidth = side + 2 * quiet;
  if (titleHeight + RULE + columnWidth > innerHeight) draft.overflow.push('QR 칸 부족');
  draft.text('title', x0 + pad, y0 + 4, 8, names.title);
  if (bilingual) draft.text('title', x0 + pad, y0 + 4 + lineHeight(8) + 2, 7, names.titleVi);
  draft.text('issueSeq', x0 + columnWidth - pad, y0 + 4, 8, `#${String(fields.issueSeq)}`, 'right');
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
  const captionWidth = measureAscii('INITIAL QTY', 7) + 2 * pad;
  const valueX = tableX + captionWidth + RULE;
  const valueWidth = x1 - valueX - 2 * pad;

  interface Row {
    caption: string;
    parts: { fitted: FittedText; field: string }[];
    aside?: { fitted: FittedText; field: string };
  }
  const rows: Row[] = [];
  rows.push({
    caption: 'ITEM',
    parts: [
      {
        fitted: draft.check(
          fitId(fields.itemCode, 12, valueWidth, measure, { shrinkTo: 10 }),
          '품목코드',
        ),
        field: 'itemCode',
      },
    ],
  });
  if (present(fields.itemName))
    rows.push({
      caption: 'NAME',
      parts: [
        {
          fitted: fitName(fields.itemName, 9, valueWidth, measure, { floor: 8 }),
          field: 'itemName',
        },
      ],
    });
  const qtyText = sheetQty(fields.qty, fields.uomCode);
  const packFit = present(fields.packing)
    ? draft.check(
        fitId(fields.packing, 8, valueWidth, measure, { shrinkTo: 7, maxLines: 1 }),
        '포장 구성',
      )
    : null;
  const packWidth = packFit === null ? 0 : measure(packFit.lines[0] ?? '', packFit.point) + 16;
  let sameLine: FittedText | null = null;
  for (let point = 12; point >= 10 && sameLine === null; point -= 1)
    if (measure(qtyText, point) <= valueWidth - packWidth)
      sameLine = { point, lines: [qtyText], fits: true };
  const qtyCaption = fields.qtyKind === 'initial' ? 'INITIAL QTY' : 'QTY';
  if (sameLine !== null)
    rows.push({
      caption: qtyCaption,
      parts: [{ fitted: sameLine, field: 'qty' }],
      ...(packFit === null ? {} : { aside: { fitted: packFit, field: 'packing' } }),
    });
  else
    rows.push({
      caption: qtyCaption,
      parts: [
        {
          fitted: draft.check(
            fitId(qtyText, 12, valueWidth, measure, { shrinkTo: 10, maxLines: 1 }),
            '수량',
          ),
          field: 'qty',
        },
        ...(packFit === null ? [] : [{ fitted: packFit, field: 'packing' }]),
      ],
    });
  const lineFit = fitCodeList(fields.lineCodes ?? [], 9, valueWidth, measure, {
    shrinkTo: 8,
    asciiOnly: !bilingual,
  });
  if (lineFit !== null)
    rows.push({ caption: 'LINE', parts: [{ fitted: lineFit, field: 'productionLine' }] });
  if (present(fields.supplier))
    rows.push({
      caption: 'SUPPLIER',
      parts: [
        {
          fitted: fitName(fields.supplier, 9, valueWidth, measure, { floor: 8 }),
          field: 'supplier',
        },
      ],
    });
  if (present(fields.supplierLotNo))
    rows.push({
      caption: 'SUP. LOT',
      parts: [
        {
          fitted: draft.check(
            fitId(fields.supplierLotNo, 9, valueWidth, measure, { shrinkTo: 8 }),
            '공급사 LOT',
          ),
          field: 'supplierLotNo',
        },
      ],
    });
  if (present(fields.createdAt))
    rows.push({
      caption: 'DATE',
      parts: [
        {
          fitted: fitId(fields.createdAt, 9, valueWidth, measure, { maxLines: 1 }),
          field: 'createdAt',
        },
      ],
    });
  rows.push({
    caption: names.no,
    parts: [
      ...(short === null
        ? []
        : [
            {
              fitted: draft.check(
                fitId(short, 8, valueWidth, measure, { shrinkTo: 7, maxLines: 1 }),
                '짧은 LOT 번호',
              ),
              field: 'shortLotNo',
            },
          ]),
      {
        fitted: draft.check(
          fitId(fields.lotNo, short === null ? 9 : 7, valueWidth, measure, { shrinkTo: 7 }),
          'LOT 번호',
        ),
        field: 'lotNo',
      },
    ],
  });

  const contentHeight = (row: Row): number =>
    row.parts.reduce((sum, part) => sum + fittedHeight(part.fitted), 0) +
    (row.parts.length - 1) * 2;
  let rowPad = 4;
  let natural = 0;
  for (; rowPad >= 1; rowPad -= 1) {
    natural =
      rows.reduce((sum, row) => sum + contentHeight(row) + 2 * rowPad, 0) +
      (rows.length - 1) * RULE;
    if (natural <= innerHeight) break;
  }
  rowPad = Math.max(rowPad, 1);
  if (natural > innerHeight) draft.overflow.push(`세로 ${String(natural - innerHeight)}점 넘침`);
  const extra = Math.max(0, innerHeight - natural);
  const per = Math.floor(extra / rows.length);
  draft.vline(tableX + captionWidth, y0, y1);
  let y = y0;
  rows.forEach((row, index) => {
    const height =
      contentHeight(row) +
      2 * rowPad +
      per +
      (index === rows.length - 1 ? extra - per * rows.length : 0);
    const top = y + Math.floor((height - contentHeight(row)) / 2);
    const first = row.parts[0]?.fitted;
    const firstPoint = first?.point ?? 7;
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
    if (row.aside !== undefined)
      draft.lines(
        row.aside.field,
        x1 - pad,
        top + lineHeight(firstPoint) - lineHeight(row.aside.fitted.point),
        row.aside.fitted,
        'right',
      );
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

const layoutBWithShortLotNo = (
  fields: MaterialLotLabelFields,
  paper: LabelPaperSize,
  measure: SheetMeasure,
  bilingual: boolean,
): LabelSheet => {
  const short = shortLotNoOf(fields.lotNo);
  const sheet = layoutB(fields, paper, measure, bilingual, short);

  return short === null || sheet.overflow.length === 0
    ? sheet
    : layoutB(fields, paper, measure, bilingual, null);
};

const layoutByKind = (
  fields: MaterialLotLabelFields,
  paper: LabelPaperSize,
  measure: SheetMeasure,
  bilingual: boolean,
): LabelSheet =>
  materialSheetKindOf(paper) === 'A'
    ? layoutA(fields, paper, measure, bilingual)
    : layoutBWithShortLotNo(fields, paper, measure, bilingual);

export const layoutMaterialSheet = (
  fields: MaterialLotLabelFields,
  paper: LabelPaperSize = MATERIAL_DEFAULT_PAPER,
  { measure = measureAscii, bilingual = false }: MaterialSheetOptions = {},
): LabelSheet =>
  layoutWithLineCodes(fields, (shown) => layoutByKind(shown, paper, measure, bilingual));

export const materialSheetOverflow = (
  fields: MaterialLotLabelFields,
  paper: LabelPaperSize | null = null,
  rasterize: LotLabelRasterizer | undefined = canDrawHangul() ? rasterizeHangul : undefined,
): readonly string[] => {
  const sheet = layoutMaterialSheet(fields, paper ?? MATERIAL_DEFAULT_PAPER, {
    measure: sheetMeasure(rasterize),
    bilingual: rasterize !== undefined,
  });

  return isSpecPaper(sheet.paper) ? sheet.overflow : [];
};

export const buildMaterialLotLabelBytes = (
  fields: MaterialLotLabelFields,
  paper: LabelPaperSize | null = null,
  rasterize: LotLabelRasterizer | undefined = canDrawHangul() ? rasterizeHangul : undefined,
): Uint8Array =>
  sheetBytes(
    assertSheetFits(
      layoutMaterialSheet(fields, paper ?? MATERIAL_DEFAULT_PAPER, {
        measure: sheetMeasure(rasterize),
        bilingual: rasterize !== undefined,
      }),
    ),
    rasterize,
  );
