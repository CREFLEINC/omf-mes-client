import {
  canDrawHangul,
  rasterizeHangul,
  type LotLabelRasterizer,
} from '../../patterns/label/lot-label-tspl';
import {
  TOOL_DEFAULT_PAPER,
  layoutToolSheet,
  type ToolSheetFields,
} from '../../patterns/label/tool-sheet';
import {
  assertSheetFits,
  sheetBytes,
  sheetCommands,
  sheetMeasure,
  type LabelPaperSize,
} from '../../patterns/label/sheet';

/**
 * 툴 QR 라벨(P-05-03) — POP 이 100 × 50 · 50 × 30 중 걸린 라벨지에 맞는 판을 짠다. 배치는
 * `patterns/label/tool-sheet` 가 가진다. 서버 렌디션은 툴 라벨을 그리지 않는다(위치 라벨과 같은 길).
 *
 * ⛔ QR 에는 툴코드만 싣는다 — 툴 사용실적(P-05-01)이 스캔 값을 그대로 툴코드 조회에 넣는다.
 * ⭐ 툴명 · 도구 유형처럼 ASCII 밖 글자가 든 줄은 그림(`BITMAP`)으로 찍는다(위치 라벨 별칭과 같은 규칙). 한글 글꼴이
 *   없는 단말이면 그림을 만들지 않고 `?` 로 찍는다(`canDrawHangul`).
 */
export type ToolLabelFields = ToolSheetFields;

/** TEXT 만 쓰는 판 — 시험이 명령 줄을 읽는다. */
export const buildToolLabel = (
  fields: ToolLabelFields,
  paper: LabelPaperSize | null = null,
): string => sheetCommands(layoutToolSheet(fields, paper ?? TOOL_DEFAULT_PAPER));

/**
 * 인쇄할 바이트. `paper` — 프린터에 걸린 라벨지(가로 90 mm 이상이면 100 × 50 판). 모르면 50 × 30.
 *
 * ⛔ 칸에 들지 않으면 던진다(`LabelOverflowError`) — 잘린 라벨을 내보내지 않는다.
 * `rasterize` 는 시험이 손으로 만든 점판을 넣는 자리다. 생략하면 이 단말의 Canvas·한글 글꼴을 쓴다.
 */
export const buildToolLabelBytes = (
  fields: ToolLabelFields,
  paper: LabelPaperSize | null = null,
  rasterize: LotLabelRasterizer | undefined = canDrawHangul() ? rasterizeHangul : undefined,
): Uint8Array =>
  sheetBytes(
    assertSheetFits(
      layoutToolSheet(fields, paper ?? TOOL_DEFAULT_PAPER, {
        measure: sheetMeasure(rasterize),
        bilingual: rasterize !== undefined,
      }),
    ),
    rasterize,
  );
