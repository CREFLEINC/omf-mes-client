/**
 * 라벨 서식 — **사양서 「MES 라벨 표준 사양」의 배치를 그대로 옮긴 것.**
 *
 * ⛔ **제품 코드가 아니다.** 실제 라벨은 서버가 그린다(설계 결정 18). 여기 있는 것은 그 서버가
 *    없는 동안 **같은 자리에서 같은 모양**을 내주는 대역이며 씨앗 서버 안에서만 쓰인다.
 *    서버가 그리기 시작하면 이 파일은 걷힌다.
 *
 * 사양 요지 — 203dpi · 흑백 · 영문/숫자만 · 날짜 `YY-MM-DD HH:mm` · 2D 바코드는 오른쪽.
 * 라벨 둘: 표준 LOT 80×30mm, Location 고정 표지 100×60mm. 출하용 100×60mm 는 포장 · 출하 단위와 함께
 * 걷었다(사용자 결정 2026-12-03).
 */
import {
  createCanvas,
  drawMatrixPlaceholder,
  drawText,
  mm,
  scaleFor,
  strokeRect,
  textWidth,
} from './label-canvas.mjs';

/** 사양 §3·§5 의 권장 크기(pt). 값과 이름표의 크기가 다르다 — 값이 크다. */
const PT = {
  type: 12,
  strongValue: 13,
  normal: 10,
  small: 9,
  /* 덧말·일시·추가 항목 — 사양서 §5.1 의 「중」 등급(7~8pt). */
  caption: 8,
};

/**
 * 주어진 폭에 들어가는 배율을 찾는다.
 *
 * ⛔ **넘치게 두지 않는다.** 사양이 「긴 문자열을 과도하게 축소하지 않는다」고 했으나, 그것은
 *    사전에 정의된 축약명을 쓰라는 뜻이지 **넘쳐서 옆 칸을 덮어도 된다**는 뜻이 아니다.
 *    실측에서 품명과 납품처가 2D 바코드 자리 위로 올라탔다.
 */
function fitScale(text, pt, available, floor = 2) {
  let scale = scaleFor(pt);

  while (scale > floor && textWidth(text, scale) > available) scale -= 1;

  return scale;
}

/**
 * 표준 LOT 라벨 80×30mm — 사양서 §5.4 예시를 **실제 값에 맞게 조정한 배치.**
 * 짝은 `label-tspl.mjs` 와 `apps/pop/src/main/tspl-label.ts` 다. 셋을 함께 고친다.
 */
export function renderLotLabel(values) {
  const width = mm(80);
  const height = mm(30);
  const canvas = createCanvas(width, height);
  const pad = mm(2);

  strokeRect(canvas, 0, 0, width, height, 2);

  const matrixSize = mm(12);
  const matrixX = width - pad - matrixSize;
  drawMatrixPlaceholder(canvas, matrixX, pad + mm(1), matrixSize, values.seed ?? 1);

  const left = pad + mm(1.5);

  /*
   * ⭐ **한 칸으로 내려 쓴다 — 좌·우로 나누지 않는다.**
   *
   * 전에는 왼쪽 19mm 에 유형·상태를 세웠는데, 상태가 `INSPECTION_PENDING` 처럼 길게 오면
   * 그 칸에 들어가지 않아 품번 위로 겹쳤다(실측 2026-09-08 · 실기). 칸을 나누지 않으면
   * 줄마다 폭을 다 써서 겹칠 자리 자체가 없다. 짝 둘도 같은 배치다.
   */
  const wTop = matrixX - left - mm(2);
  const wBelow = width - left - pad;

  const rows = { head: 14, partNo: 48, partName: 90, qty: 122, lot: 164, date: 200 };

  const headText = `${values.type}  ${values.status}`;
  const partNoText = `PART NO.: ${values.partNo}`;
  const lotText = `LOT NO.: ${values.lotNo}`;
  const qtyText = `QTY: ${values.qty}`;
  const dateText = `MFG DT: ${values.mfgDt}`;

  const headScale = fitScale(headText, PT.normal, wTop);
  const partNoScale = fitScale(partNoText, PT.strongValue, wTop);
  const nameScale = fitScale(values.partName, PT.small, wTop);
  const qtyScale = fitScale(qtyText, PT.strongValue, wBelow);
  const lotScale = fitScale(lotText, PT.normal, wBelow);
  const capScale = fitScale(dateText, PT.caption, Math.round(wBelow / 2));

  drawText(canvas, headText, left, rows.head, headScale);
  drawText(canvas, partNoText, left, rows.partNo, partNoScale);
  drawText(canvas, values.partName, left, rows.partName, nameScale);
  drawText(canvas, qtyText, left, rows.qty, qtyScale);
  drawText(canvas, lotText, left, rows.lot, lotScale);
  drawText(canvas, dateText, left, rows.date, capScale);

  if (values.extra !== undefined) {
    drawText(canvas, values.extra, left + Math.round(wBelow / 2), rows.date, capScale);
  }

  return canvas;
}

/**
 * Location 고정 표지용 **100×60mm** 라벨(사용자 확정 2026-09-16 · #1312). LOT·수량 문구를 섞지 않는다.
 *
 * ⚠ **명령형 짝과 같은 배치여야 한다** — `tools/mock/label-tspl.mjs` 의 `renderLocationTspl` 이다.
 *   미리보기와 실제 인쇄가 다르면 미리 보는 뜻이 없다(계약 `rendition` — 「미리보기와 인쇄가 같은 경로」).
 */
export function renderLocationLabel(values) {
  const width = mm(100);
  const height = mm(60);
  const canvas = createCanvas(width, height);
  const pad = mm(3);
  const left = pad + mm(2);
  const qrSize = mm(21);
  const qrX = width - pad - qrSize;
  const textWidthAvailable = qrX - left - mm(3);
  const fullWidth = width - left - pad;

  const warehouseText = `WH: ${values.warehouse}`;
  const issueText = `ISSUE NO.: ${values.issueSeq}`;
  const issuedText = `ISSUED: ${values.issuedAt}`;

  strokeRect(canvas, 0, 0, width, height, 3);
  drawMatrixPlaceholder(canvas, qrX, mm(5), qrSize, values.seed ?? 1);

  drawText(
    canvas,
    warehouseText,
    left,
    mm(4),
    fitScale(warehouseText, PT.type, textWidthAvailable),
  );
  drawText(canvas, values.code, left, mm(13), fitScale(values.code, 28, textWidthAvailable));
  drawText(canvas, values.name, left, mm(30), fitScale(values.name, PT.strongValue, fullWidth));
  drawText(canvas, issueText, left, mm(40), fitScale(issueText, PT.normal, fullWidth));
  drawText(canvas, issuedText, left, mm(48), fitScale(issuedText, PT.small, fullWidth));

  return canvas;
}
