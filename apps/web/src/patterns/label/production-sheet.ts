/**
 * 생산 LOT 라벨(L02) — **50 × 30 한 판, 선으로 나눈 표**(12-04 LOT 라벨 출력 규격 · 사용자 결정 2026-12-04).
 *
 * ```
 * ┌──────────────────┬──────────┐
 * │ PRODUCTION LOT   │          │
 * ├──────────────────┤    QR    │
 * │ F534103708       │          │
 * │ QTY 28 EA        │          │
 * │ 2026-11-27    #1 │          │
 * ├──────────────────┴──────────┤
 * │ M00105320261127000001GUL…   │  ← 식별번호 한 줄(6pt, 39자 넘으면 5pt)
 * └─────────────────────────────┘
 * ```
 *
 * ⭐ 식별번호(생산 LOT 번호)는 맨 아래 행에 전폭 한 줄로 작게 찍는다(사용자 지시 2026-12-04). 줄을 바꾸지 않고,
 *    5pt 로도 안 들면 `overflow` 다.
 * ⭐ W/O · 공정 · 설비 · 작업자는 싣지 않는다 — MES 조회로 본다(스펙 L02).
 * ⛔ QR 에는 생산 LOT 번호만 싣는다(마감 스캔이 그 값을 그대로 읽는다).
 * ⚠ 품명은 싣지 않는다. 생산 LOT 라벨은 그림 줄을 쓰지 않는다(결정 17 — 못 그리는 글자는 `?`).
 */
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

/** 50 × 30 표 한 장의 값 — 생산 LOT · (뒤에) 출고 · 잔량 라벨이 같은 틀을 쓴다. */
export interface SmallLotSheetFields {
  title: string;
  itemCode: string;
  /** 모르면 `null` — 수량 줄을 뺀다(모르는 수량을 0 으로 적지 않는다). */
  qty: number | null;
  uomCode: string | null;
  /** 날짜(`YYYY-MM-DD`). 모르면 `null` — 그 자리를 비운다. */
  date: string | null;
  /** 일시 줄 오른쪽 — 회차 `#n`. */
  mark: string;
  /** QR · 맨 아래 줄. */
  lotNo: string;
}

/**
 * 50 × 30 표 한 장 — 바깥 테두리, 왼쪽 위 제목 칸, 오른쪽 QR, 맨 아래 식별번호 한 줄 칸.
 * QR 칸에는 선을 긋지 않는다 — 여유 칸 4칸이 그대로 경계다.
 */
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

  /* 맨 아래 — 식별번호 한 줄. */
  const lotFit = draft.check(
    fitId(fields.lotNo, 6, fullWidth - 2 * pad, measure, { shrinkTo: 5, maxLines: 1, minPoint: 5 }),
    '식별번호가 한 줄에 안 듦',
  );
  const lotRowHeight = lineHeight(lotFit.point) + 4;
  const lotTop = y1 - lotRowHeight;
  draft.text('lotNo', x0 + pad, lotTop + 2, lotFit.point, fields.lotNo);
  draft.hline(x0, x1, lotTop - RULE);

  /* 오른쪽 — QR(칸당 4점). */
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

  /* 왼쪽 — 제목 칸(선 아래), 품목코드 · 수량 · 일시. */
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
  /** 공정 반제품 LOT 이면 생산 공정 순번(피처 016) — 아니면 `null`. 순번을 모르면 `operationSeq: null`. */
  wip: { operationSeq: number | null } | null;
  /** 생산일(공장 날짜 `YYYY-MM-DD`). 모르면 `null`. */
  producedOn: string | null;
}

/** 제목 — 제품 LOT 은 `PRODUCTION LOT`, 반제품은 `WIP LOT OP20`(공정 순번을 모르면 `WIP LOT`). */
export const productionTitleOf = (wip: ProductionSheetFields['wip']): string => {
  if (wip === null) return 'PRODUCTION LOT';

  return wip.operationSeq === null ? 'WIP LOT' : `WIP LOT OP${String(wip.operationSeq)}`;
};

/** 생산 LOT 라벨 한 장의 자리(50 × 30). */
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
