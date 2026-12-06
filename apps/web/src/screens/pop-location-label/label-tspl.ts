import {
  canDrawHangul,
  rasterizeHangul,
  type LotLabelRasterizer,
} from '../../patterns/label/lot-label-tspl';
import {
  LOCATION_DEFAULT_PAPER,
  layoutLocationSheet,
  type LocationSheetFields,
} from '../../patterns/label/location-sheet';
import {
  assertSheetFits,
  sheetBytes,
  sheetCommands,
  sheetMeasure,
  type LabelPaperSize,
} from '../../patterns/label/sheet';

/**
 * 창고 적재 위치 라벨 — **POP 이 100 × 50 · 50 × 30 중 걸린 라벨지에 맞는 판을 선으로 나눈 표로 짠다**(12-04 LOT 라벨
 * 출력 규격 · 사용자 결정 2026-12-04). 배치는 `patterns/label/location-sheet` 가 가진다.
 *
 * ⭐ **위치 라벨 양식은 이것 하나다**(사용자 결정 2026-12-03). 관리웹 창고 · Location 의 [인쇄]도 서버 그림을
 *   쓰지 않고 이 명령을 그림으로 풀어 찍는다(`patterns/label/tspl-preview`).
 *
 * ⛔ **QR 에는 위치 코드만 싣는다.** 모바일 적치·이동 화면이 스캔 값을 그대로 위치 코드 조회에
 *    넣는다 — 창고를 덧붙이면 조회가 0건이 된다(서버 판과 같은 규칙).
 *
 * ⭐ **ASCII 밖 글자가 든 줄은 그림(`BITMAP`)으로 찍는다**(사용자 지시 2026-09-18 · omf-all-around#9). 별칭이
 *   `A구역 01열 01단` 처럼 한글이면 내장 글꼴이 못 찍어 `A?? 01? 01?` 로 나왔다. 그 줄만 POP(Chromium)의 OS 한글
 *   글꼴로 그린다. ⚠ 결정 17(`docs/decisions.md` · 못 그리는 글자는 `?`)의 **위치 라벨 예외**다. 한글 글꼴이 없는
 *   단말이면 그림을 만들지 않고 `?` 로 찍는다(`canDrawHangul`).
 */
export type LocationLabelFields = LocationSheetFields;

/** TEXT 만 쓰는 판 — 시험이 명령 줄을 읽는다. ASCII 별칭이면 실제 발행(`buildLocationLabelBytes`)과 바이트까지 같다. */
export const buildLocationLabel = (
  fields: LocationLabelFields,
  paper: LabelPaperSize | null = null,
): string => sheetCommands(layoutLocationSheet(fields, paper ?? LOCATION_DEFAULT_PAPER));

/**
 * 인쇄할 바이트. `paper` — 프린터에 걸린 라벨지(가로 90 mm 이상이면 100 × 50 판). 모르면 50 × 30.
 *
 * ⛔ 칸에 들지 않으면 던진다(`LabelOverflowError`) — 잘린 라벨을 내보내지 않는다.
 * `rasterize` 는 시험이 손으로 만든 점판을 넣는 자리다. 생략하면 이 단말의 Canvas·한글 글꼴을 쓴다.
 */
export const buildLocationLabelBytes = (
  fields: LocationLabelFields,
  paper: LabelPaperSize | null = null,
  rasterize: LotLabelRasterizer | undefined = canDrawHangul() ? rasterizeHangul : undefined,
): Uint8Array =>
  sheetBytes(
    assertSheetFits(
      layoutLocationSheet(fields, paper ?? LOCATION_DEFAULT_PAPER, {
        measure: sheetMeasure(rasterize),
        bilingual: rasterize !== undefined,
      }),
    ),
    rasterize,
  );
