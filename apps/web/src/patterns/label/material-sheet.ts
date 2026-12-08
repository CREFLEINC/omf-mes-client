/**
 * 자재 LOT 라벨(L01) — **100 × 100(A) · 100 × 50(B) 두 판, 선으로 나눈 표**(12-04 LOT 라벨 출력 규격 · 사용자 결정
 * 2026-12-04). 어느 판을 찍을지는 프린터에 걸린 라벨지 크기가 정한다(`materialSheetKindOf`).
 *
 * ```
 * A 100 × 100                              B 100 × 50
 * ┌───────────────────────────────┐       ┌────────┬─────────────┬──────────────────┐
 * │      MATERIAL LOT          #1 │       │MATERIAL│ ITEM        │ 0092060200       │
 * │      Lô nguyên vật liệu       │       │LOT  #1 ├─────────────┼──────────────────┤
 * ├───────────────────────────────┤       ├────────┤ NAME        │ BUSH:Φ6:D-CUT…   │
 * │ ITEM CODE · Mã hàng           │       │        ├─────────────┼──────────────────┤
 * │ 0092060200                    │       │  QR    │ INITIAL QTY │ 16,000 EA  BAG 8…│
 * ├───────────────────────────────┤       │        ├─────────────┼──────────────────┤
 * │ ITEM NAME · Tên hàng          │       │        │ SUPPLIER    │ …                │
 * ├───────────────────────────────┤       │        │ SUP. LOT · DATE · LOT NO …     │
 * │ LOT NO · Số lô                │       └────────┴─────────────┴──────────────────┘
 * ├───────────────┬───────────────┤
 * │ INITIAL QTY   │ PACKING       │
 * ├───────────────┼───────────────┤
 * │ SUPPLIER      │               │
 * ├───────────────┤      QR       │
 * │ SUPPLIER LOT  │               │
 * ├───────────────┤               │
 * │ DATE          │               │
 * └───────────────┴───────────────┘
 * ```
 *
 * ⭐ Package ID 칸은 두지 않는다 — LOT 하나가 박스 하나라 LOT 번호와 같은 값이다.
 * ⭐ 일시는 LOT 생성 일시다 — 라벨을 입하 전에 찍어 입하 일시가 아직 없다.
 * ⛔ QR 에는 LOT 번호만 싣는다(모바일 · POP 스캔이 그 값을 그대로 LOT 번호로 읽는다).
 */
import { canDrawHangul, rasterizeHangul, type LotLabelRasterizer } from './lot-label-tspl';
import {
  PAPER_100X50,
  assertSheetFits,
  captionBlockHeight,
  createSheetDraft,
  drawCaptionCell,
  fitId,
  fitName,
  fittedHeight,
  isSpecPaper,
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
  /** 품명 — 한국어 · 베트남어일 수 있다(그 줄은 그림으로 찍힌다). 없으면 칸을 뺀다. */
  itemName: string | null;
  /** QR 과 LOT 번호 칸에 싣는다. */
  lotNo: string;
  /** 받은 수 그대로 — 쉼표는 여기서 넣고 소수는 건드리지 않는다. */
  qty: number;
  uomCode: string | null;
  /**
   * `initial` — 최초 수량(`INITIAL QTY`). `current` — 부분 출고 · 수량 변경 뒤 남은 수량(`QTY`,
   * omf-all-around#407). 남은 수량을 「최초 수량」이라 적지 않는다.
   */
  qtyKind: 'initial' | 'current';
  /** 발행 회차 `#n`. */
  issueSeq: number;
  /** 공급사 — 짜 둔 글(`이름 (코드)`). 없으면 칸을 뺀다. */
  supplier: string | null;
  /** 공급사 LOT — 없으면 칸을 뺀다(값을 지어내지 않는다). */
  supplierLotNo: string | null;
  /** LOT 생성 일시(공장 시각 `YYYY-MM-DD HH:mm`). 없으면 칸을 뺀다. */
  createdAt: string | null;
  /** 포장 구성(`BAG 8 x 2,000`). 없으면 칸을 뺀다. */
  packing: string | null;
}

export type MaterialSheetKind = 'A' | 'B';

/** 걸린 라벨지가 정한다 — 세로 90 mm 이상이면 100 × 100 판, 아니면 100 × 50 판. */
export const materialSheetKindOf = (paper: LabelPaperSize): MaterialSheetKind =>
  paper.heightMm >= 90 ? 'A' : 'B';

/** 라벨지를 모를 때(셸 밖 · 프린터 설정을 못 읽음) 쓰는 판. */
export const MATERIAL_DEFAULT_PAPER = PAPER_100X50;

export interface MaterialSheetOptions {
  measure?: SheetMeasure;
  /**
   * 베트남어 이름표를 함께 적는가 — 그림 줄(`BITMAP`)을 그릴 수 있는 단말에서만 켠다. 끄면 영문만 적는다
   * (내장 글꼴은 `·`·베트남어를 `?` 로 찍는다).
   */
  bilingual?: boolean;
}

const present = (value: string | null): value is string => value !== null && value.trim() !== '';

const captionsOf = (bilingual: boolean) => {
  const both = (en: string, vi: string): string => (bilingual ? `${en} / ${vi}` : en);

  return {
    itemCode: both('ITEM CODE', 'Mã hàng'),
    itemName: both('ITEM NAME', 'Tên hàng'),
    lotNo: both('LOT NO', 'Số lô'),
    initialQty: both('INITIAL QTY', 'Số lượng ban đầu'),
    currentQty: both('QTY', 'Số lượng'),
    packing: both('PACKING', 'Đóng gói'),
    supplier: both('SUPPLIER', 'Nhà cung cấp'),
    supplierLot: both('SUPPLIER LOT', 'Lô NCC'),
    date: both('DATE', 'Ngày tạo'),
  };
};

const TITLE = 'MATERIAL LOT';
const TITLE_VI = 'Lô nguyên vật liệu';

/** 100 × 100 — 칸 위 이름표 표. 남는 높이가 모자라면 칸 안 여백(`pad`)을 줄여 다시 짠다. */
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

  /* 머리 — 제목 가운데, 베트남어 아래, 회차 오른쪽. */
  const seq = `#${String(fields.issueSeq)}`;
  const headHeight = lineHeight(11) + (bilingual ? 2 + lineHeight(8) : 0);
  rows.push({
    height: headHeight,
    draw: (y, height) => {
      const top = y + Math.floor((height - headHeight) / 2);
      draft.text('title', x0 + Math.floor((fullWidth - measure(TITLE, 11)) / 2), top, 11, TITLE);
      if (bilingual)
        draft.text(
          'title',
          x0 + Math.floor((fullWidth - measure(TITLE_VI, 8)) / 2),
          top + lineHeight(11) + 2,
          8,
          TITLE_VI,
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
  full(caption.lotNo, [
    {
      fitted: draft.check(fitId(fields.lotNo, 11, textWidth, measure, { shrinkTo: 9 }), 'LOT 번호'),
      field: 'lotNo',
    },
  ]);

  /* 수량 | 포장 구성 — 폭은 값 길이로 나눈다. */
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

  /* 아래 묶음 — 왼쪽 공급사 · 공급사 LOT · 일시, 오른쪽 QR(칸당 7점 · 0.875 mm). */
  const cell = 7;
  const modules = qrModulesOf(fields.lotNo);
  const side = modules * cell;
  const quiet = 4 * cell;
  const qrWidth = side + 2 * quiet;
  const leftWidth = fullWidth - RULE - qrWidth;
  const leftText = leftWidth - 2 * pad;
  const left: { label: string; parts: CaptionPart[] }[] = [];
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

  /* 세로 나누기 — 남는 높이는 줄마다 고르게. */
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

/** 100 × 50 — 왼쪽 열 제목 · QR, 오른쪽은 이름표 열 | 값 열 표. */
const layoutB = (
  fields: MaterialLotLabelFields,
  paper: LabelPaperSize,
  measure: SheetMeasure,
  bilingual: boolean,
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

  /* 왼쪽 열 — 제목 칸 + QR 칸(칸당 6점, 모자라면 5점). */
  const titleHeight = 4 + lineHeight(8) + (bilingual ? 2 + lineHeight(7) : 0) + 4;
  const modules = qrModulesOf(fields.lotNo);
  let cell = 6;
  while (cell > 5 && titleHeight + RULE + (modules + 8) * cell > innerHeight) cell -= 1;
  const side = modules * cell;
  const quiet = 4 * cell;
  const columnWidth = side + 2 * quiet;
  if (titleHeight + RULE + columnWidth > innerHeight) draft.overflow.push('QR 칸 부족');
  draft.text('title', x0 + pad, y0 + 4, 8, TITLE);
  if (bilingual) draft.text('title', x0 + pad, y0 + 4 + lineHeight(8) + 2, 7, TITLE_VI);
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

  /* 오른쪽 표 — 이름표 열 | 값 열. */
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
  /* 수량 — 10pt 아래로 줄이지 않는다. 포장 구성이 옆에 안 들면 같은 칸 아래 줄로 내린다. */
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

/**
 * 자재 LOT 라벨 한 장의 **자리** — 명령(`material-lot-label-print`)과 화면 미리보기가 같은 자리를 쓴다.
 * `paper` 는 프린터에 걸린 라벨지(셸 라벨지 설정) — 세로 90 mm 이상이면 A 판, 아니면 B 판을 그 크기에 짠다.
 */
export const layoutMaterialSheet = (
  fields: MaterialLotLabelFields,
  paper: LabelPaperSize = MATERIAL_DEFAULT_PAPER,
  { measure = measureAscii, bilingual = false }: MaterialSheetOptions = {},
): LabelSheet =>
  materialSheetKindOf(paper) === 'A'
    ? layoutA(fields, paper, measure, bilingual)
    : layoutB(fields, paper, measure, bilingual);

/**
 * 자재 LOT 라벨 한 장을 **바이트로** — ASCII 밖 글자가 든 줄(품명 · 베트남어 이름표)만 그림(`BITMAP`)으로 찍는다.
 * 실제 발행 · 수량 변경 라벨 · 견본이 쓴다. `paper` 가 `null` 이면 기본 판(100 × 50).
 *
 * ⛔ **칸에 들지 않으면 던진다**(`LabelOverflowError`) — 잘린 라벨을 내보내지 않는다. 인쇄하는 쪽이 사유를
 *    인쇄 실패로 보고한다(`printMaterialLotLabel`).
 * ⚠ 한글 글꼴이 없는 단말이면 그림을 만들지 않고 영문 이름표만 쓴다 — 품명의 한글은 결정 17 대로 `?` 다.
 */
/**
 * 걸린 라벨지에 들지 않아 **인쇄가 막히는** 까닭 — 비었으면 찍힌다. 인쇄(`buildMaterialLotLabelBytes`)와 같은 판 ·
 * 같은 폭 재기 · 같은 막기 규칙(`assertSheetFits`)으로 본다.
 * 미리 보기가 [인쇄] 전에 「라벨지에 안 들어감」을 알리는 데 쓴다(사용자 지시 2026-12-07).
 * ⚠ 규격 밖 라벨지(80 × 40)는 넘쳐도 찍으므로(`assertSheetFits` 의 임시 예외) 여기서도 비운다.
 */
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
