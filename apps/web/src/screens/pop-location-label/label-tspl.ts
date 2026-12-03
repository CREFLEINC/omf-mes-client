import {
  SMALL_LABEL_PAPER,
  buildLotLabel,
  buildLotLabelBytes,
  canDrawHangul,
  rasterizeHangul,
  type LotLabelRasterizer,
  type LotLabelRow,
} from '../../patterns/label/lot-label-tspl';

/**
 * 창고 적재 위치 라벨 — **POP 이 작은 용지(50 × 30 mm)에 직접 짠다**(사용자 지시 2026-09-18 · #1344 ·
 * 용지 두 가지로 통일 2026-12-03).
 *
 * ⭐ **위치 라벨 양식은 이것 하나다**(사용자 결정 2026-12-03). 관리웹 창고 · Location 의 [인쇄]도 서버 그림을
 *   쓰지 않고 이 명령을 그림으로 풀어 찍는다(`patterns/label/tspl-preview`).
 *
 * ⭐ **왜 서버가 그린 것을 쓰지 않는가.** 서버 렌디션은 100 × 60 mm 좌표라, 현장 프린터에 걸린
 *   80 × 30 mm 라벨지에 맞지 않았다(실기 2026-09-18 · 사용자 확인). 자재·생산 LOT 라벨이 같은
 *   이유로 먼저 옮겨 간 자리다.
 *
 * ⛔ **여백·QR 자리·글줄 칸을 여기서 다시 정하지 않는다.** 전부 `buildLotLabel` 이 가진다 —
 *    HT800 실기에서 맞춘 값이라 베껴 두면 다음에 한쪽만 고쳐져 갈라진다.
 *
 * ⛔ **QR 에는 위치 코드만 싣는다.** 모바일 적치·이동 화면이 스캔 값을 그대로 위치 코드 조회에
 *    넣는다 — 창고를 덧붙이면 조회가 0건이 된다(서버 판과 같은 규칙).
 *
 * ⭐ **ASCII 밖 글자가 든 줄은 그림(`BITMAP`)으로 찍는다**(사용자 지시 2026-09-18 ·
 *   omf-all-around#9 — 「기존 라벨대로, 본문 내용만 보충」). 위치명이 `A구역 01열 01단` 처럼 한글이면
 *   내장 글꼴이 못 찍어 `A?? 01? 01?` 로 나왔다. 그 줄만 POP(Chromium)의 OS 한글 글꼴로 그려
 *   같은 자리에 넣는다 — 배치·QR·ASCII 줄은 그대로다.
 *   ⚠ 이것은 결정 17(`docs/decisions.md` · 못 그리는 글자는 `?`)의 **위치 라벨 예외**다. 자재 LOT
 *     라벨이 뒤따라 같은 예외를 받았고(2026-10-24 · omf-all-around#184), 생산 LOT 라벨은 결정 17
 *     그대로다.
 *   ⚠ 한글 글꼴이 없는 단말이면 그림을 만들지 않고 결정 17 대로 `?` 로 찍는다(`canDrawHangul`).
 *   ⭐ 한글 글꼴 목록·그리는 길(`HANGUL_FONT_FAMILY`·`rasterizeHangul`)은 자재 LOT 라벨 파일에
 *     있다 — 두 라벨이 한 목록을 쓴다.
 */
export interface LocationLabelFields {
  warehouseCode: string;
  locationCode: string;
  /** 별칭 — 현장이 부르는 이름이라 가장 크게 찍는다. 없거나 비었으면 위치 코드를 크게 찍는다. */
  aliasName: string | null;
  /** 발행 회차. */
  issueSeq: number;
}

/** 비었거나 공백뿐인 별칭은 없는 것으로 본다. */
const aliasOf = (fields: LocationLabelFields): string | null => {
  const alias = fields.aliasName?.trim() ?? '';

  return alias === '' ? null : alias;
};

/**
 * 위치 라벨 한 장 — **별칭을 크게, 위치 코드는 작게**(사용자 지시 2026-12-03).
 *
 * ```
 * A 구역            ┌────┐      16pt
 * SABU-Z01          │ QR │       8pt
 * WH S540  #1       └────┘       7pt
 * ```
 *
 * ⭐ 별칭이 없으면 위치 코드가 큰 줄에 서고, 작은 코드 줄은 뺀다 — 같은 글을 두 번 찍지 않는다.
 * ⚠ 위치명은 싣지 않는다 — 별칭이 그 자리를 맡는다(서버 판도 「별칭 없으면 이름」이었다).
 */
const locationRows = (fields: LocationLabelFields): LotLabelRow[] => {
  const alias = aliasOf(fields);
  /* 끝 줄은 가장 작게(7pt) — 별칭 없이 긴 코드(21자)는 큰 줄도 7pt 까지 줄어, 8pt 면 끝 줄이 더 커 보였다. */
  const footer: LotLabelRow = {
    point: 7,
    content: `WH ${fields.warehouseCode}  #${String(fields.issueSeq)}`,
  };

  return alias === null
    ? [{ point: 16, content: fields.locationCode }, footer]
    : [{ point: 16, content: alias }, { point: 8, content: fields.locationCode }, footer];
};

export const buildLocationLabel = (fields: LocationLabelFields): string =>
  buildLotLabel(locationRows(fields), fields.locationCode, SMALL_LABEL_PAPER);

/**
 * 인쇄할 바이트 — ASCII 만 있으면 `buildLocationLabel` 과 바이트까지 같다.
 *
 * `rasterize` 는 시험이 손으로 만든 점판을 넣는 자리다. 생략하면 이 단말의 Canvas·한글 글꼴을
 * 쓰고, 한글을 못 그리는 단말이면 켜지 않는다(결정 17 대로 `?`).
 */
export const buildLocationLabelBytes = (
  fields: LocationLabelFields,
  rasterize: LotLabelRasterizer | undefined = canDrawHangul() ? rasterizeHangul : undefined,
): Uint8Array =>
  buildLotLabelBytes(locationRows(fields), fields.locationCode, {
    rasterizeNonAscii: rasterize,
    paper: SMALL_LABEL_PAPER,
  });
