/**
 * 위치(LOC) 라벨 — **100 × 50(B) · 50 × 30(S) 두 판, 선으로 나눈 표**(12-04 LOT 라벨 출력 규격 · 사용자 결정
 * 2026-12-04). 어느 판을 찍을지는 프린터에 걸린 라벨지 크기가 정한다(`locationSheetKindOf`).
 *
 * ```
 * B 100 × 50                                   S 50 × 30
 * ┌──────────┬───────────────────────────┐     ┌──────────────┬───────┐
 * │LOCATION#1│ ALIAS · Tên gọi           │     │ LOCATION     │       │
 * │Vị trí    │ NG 구역 (24pt)            │     ├──────────────┤  QR   │
 * ├──────────┼───────────────────────────┤     │ NG 구역(16pt)│       │
 * │          │ LOCATION CODE · Mã vị trí │     │ WH S540   #1 │       │
 * │   QR     │ SABU-Z12                  │     ├──────────────┴───────┤
 * │          ├───────────────────────────┤     │ SABU-Z12             │
 * │          │ WAREHOUSE · Kho   S540    │     └──────────────────────┘
 * └──────────┴───────────────────────────┘
 * ```
 *
 * ⭐ 별칭을 가장 크게 찍는다(현장이 부르는 이름 · 사용자 지시 2026-12-03). 별칭이 없으면 위치 코드를 그 자리에
 *    찍고, 위치 코드 칸은 뺀다 — 같은 글을 두 번 찍지 않는다. 위치명은 싣지 않는다.
 * ⛔ QR 에는 위치 코드만 싣는다 — 모바일 적치 · 이동 화면이 스캔 값을 그대로 위치 코드 조회에 넣는다.
 */
import {
  PAPER_50X30,
  createSheetDraft,
  captionBlockHeight,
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
  type FittedText,
  type LabelPaperSize,
  type LabelSheet,
  type SheetMeasure,
} from './sheet';

export interface LocationSheetFields {
  warehouseCode: string;
  locationCode: string;
  /** 별칭 — 없거나 비었으면 위치 코드를 크게 찍는다. 한글일 수 있다(그 줄은 그림으로 찍힌다). */
  aliasName: string | null;
  issueSeq: number;
}

export type LocationSheetKind = 'B' | 'S';

/** 걸린 라벨지가 정한다 — 가로 90 mm 이상이면 100 × 50 판, 아니면 50 × 30 판. */
export const locationSheetKindOf = (paper: LabelPaperSize): LocationSheetKind =>
  paper.widthMm >= 90 ? 'B' : 'S';

/** 라벨지를 모를 때(관리웹 · 셸 밖) 쓰는 판. */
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

/** 50 × 30 — L02 와 같은 틀. 별칭이 있으면 위치 코드는 맨 아래 줄. */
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

  let upperBottom = y1;
  if (alias !== null) {
    const codeFit = draft.check(
      fitId(fields.locationCode, 8, fullWidth - 2 * pad, measure, {
        shrinkTo: 6,
        maxLines: 1,
        minPoint: 6,
      }),
      '위치 코드가 한 줄에 안 듦',
    );
    const rowHeight = lineHeight(codeFit.point) + 4;
    draft.text('locationCode', x0 + pad, y1 - rowHeight + 2, codeFit.point, fields.locationCode);
    draft.hline(x0, x1, y1 - rowHeight - RULE);
    upperBottom = y1 - rowHeight - RULE;
  }

  const cell = 4;
  const modules = qrModulesOf(fields.locationCode);
  const side = modules * cell;
  const quiet = 4 * cell;
  const qrWidth = side + 2 * quiet;
  const upperHeight = upperBottom - y0;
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
  draft.hline(x0, x0 + leftWidth, y0 + titleHeight);

  const big =
    alias === null
      ? draft.check(
          fitId(fields.locationCode, 16, textWidth, measure, { shrinkTo: 10 }),
          '위치 코드',
        )
      : fitName(alias, 16, textWidth, measure, { floor: 10 });
  const mark = `#${String(fields.issueSeq)}`;
  const warehouse = fitId(
    `WH ${fields.warehouseCode}`,
    7,
    textWidth - measure(mark, 8) - 8,
    measure,
    {
      maxLines: 1,
    },
  );
  const rows: { fitted: FittedText; field: string; mark?: string }[] = [
    { fitted: big, field: alias === null ? 'locationCode' : 'aliasName' },
    { fitted: warehouse, field: 'warehouseCode', mark },
  ];
  const bodyTop = y0 + titleHeight + RULE;
  const bodyHeight = upperBottom - bodyTop;
  const used = rows.reduce((sum, row) => sum + fittedHeight(row.fitted), 0);
  const gap = Math.floor((bodyHeight - used) / (rows.length + 1));
  if (gap < 1) draft.overflow.push('왼쪽 칸 부족');
  let y = bodyTop + Math.max(1, gap);
  for (const row of rows) {
    draft.lines(row.field, x0 + pad, y, row.fitted);
    if (row.mark !== undefined)
      draft.text(
        'issueSeq',
        x0 + leftWidth - pad,
        y + lineHeight(row.fitted.point) - lineHeight(8),
        8,
        row.mark,
        'right',
      );
    y += fittedHeight(row.fitted) + Math.max(1, gap);
  }

  return sheetOf(paper, area, draft, qr);
};

/** 100 × 50 — 왼쪽 열 제목 · QR, 오른쪽은 칸 위 이름표 표(큰 칸에 남는 높이를 더 준다). */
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
  const cells: { caption: string; parts: CaptionPart[] }[] = [];
  if (alias !== null) {
    cells.push({
      caption: both('ALIAS', 'Tên gọi'),
      parts: [
        { fitted: fitName(alias, 24, textWidth, measure, { floor: 16 }), field: 'aliasName' },
      ],
    });
    cells.push({
      caption: both('LOCATION CODE', 'Mã vị trí'),
      parts: [
        {
          fitted: draft.check(
            fitId(fields.locationCode, 12, textWidth, measure, { shrinkTo: 9 }),
            '위치 코드',
          ),
          field: 'locationCode',
        },
      ],
    });
  } else {
    cells.push({
      caption: both('LOCATION CODE', 'Mã vị trí'),
      parts: [
        {
          fitted: draft.check(
            fitId(fields.locationCode, 24, textWidth, measure, { shrinkTo: 16 }),
            '위치 코드',
          ),
          field: 'locationCode',
        },
      ],
    });
  }
  cells.push({
    caption: both('WAREHOUSE', 'Kho'),
    parts: [
      {
        fitted: fitId(fields.warehouseCode, 10, textWidth, measure, { maxLines: 1 }),
        field: 'warehouseCode',
      },
    ],
  });

  const natural =
    cells.reduce((sum, each) => sum + captionBlockHeight(each.parts) + 2 * pad, 0) +
    (cells.length - 1) * RULE;
  if (natural > innerHeight) draft.overflow.push(`세로 ${String(natural - innerHeight)}점 넘침`);
  const extra = Math.max(0, innerHeight - natural);
  /* 남는 높이는 큰 칸(별칭)에 두 몫. */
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

/**
 * 위치 라벨 한 장의 **자리** — POP 인쇄와 관리웹 그림이 같은 자리를 쓴다.
 * `paper` 는 프린터에 걸린 라벨지 — 가로 90 mm 이상이면 B 판, 아니면 S 판을 그 크기에 짠다.
 */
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
