/**
 * 라벨 명령(TSPL)의 **공용 자** — 여백(HT800 실기 값) · QR 칸 수 어림 · 따옴표 처리 · 한글 그림 줄.
 *
 * ⭐ 라벨 배치는 12-04 LOT 라벨 출력 규격(사용자 결정 2026-12-04)부터 `sheet` 와 라벨마다의 파일이 가진다 —
 *   자재 LOT(`material-sheet` · 100 × 100 / 100 × 50), 생산 LOT(`production-sheet` · 50 × 30),
 *   위치(`location-sheet` · 100 × 50 / 50 × 30). 옛 80 × 40 · 80 × 30 배치는 없앴다.
 *
 * ⭐ **왜 서버가 그린 것을 쓰지 않는가.** 서버 렌디션은 100 × 60 mm 좌표로 고정돼 있어, 현장에
 *   걸린 라벨지에서는 QR 과 오른쪽·아래 줄이 라벨지 밖으로 나갔다(실기 HT800 2026-09-14).
 *
 * ⛔ **대지·갭·방향 줄은 여기서 정본이 아니다.** 셸이 보내기 직전에 그 단말의 용지 설정으로
 *    갈아 끼운다(`apps/pop/src/main/label-media.ts`).
 *
 * ⛔ **QR 에는 식별번호만 싣는다.** 모바일이 스캔한 값을 그대로 LOT 번호 · 위치 코드로 읽는다.
 */

import type { LabelBitmap } from './bitmap';
import { canDrawGlyph, rasterizeTextWithFont } from './text';

/** 203 dpi 를 그대로 나눈 점 수. */
const dots = (millimetres: number): number => Math.round((millimetres / 25.4) * 203);

/**
 * 사방 4 mm 는 비운다.
 *
 * ⛔ **3 mm 로 줄이지 않는다.** 3 mm 로 짰을 때 QR 윗변·오른쪽 끝이 라벨지 가장자리에 붙었고,
 *    프린터가 급지 위치를 조금만 달리 잡아도 잘렸다(실기 HT800 2026-09-15 · 사용자 사진).
 */
const MARGIN = dots(4);

/**
 * 가로는 **좌우 4 mm 같게** 짠다(사용자 지시 2026-09-19 · omf-all-around#35).
 *
 * ⚠ 9/15 HT800 실기에서 오른쪽으로 치우쳐 2.5 mm 왼쪽으로 당겼으나, 그 판이 왼쪽에 너무 붙어
 *   1 mm 로 줄였다가 다시 좌우 같게 되돌렸다. 한쪽으로 치우쳐 찍히면 이 두 값부터 본다.
 */
const LEFT = MARGIN;
const RIGHT = MARGIN;

/**
 * 세로는 **2 mm 위로 올려** 짠다 — 위 2 mm · 아래 6 mm(사용자 지시 2026-09-15 · 실기 두 차례 확인 뒤
 * 1 mm 씩 올렸다).
 *
 * ⚠ 위 여백이 가장 얇은 자리다. 라벨지·기종이 바뀌어 QR 윗변이 잘리면 이 값부터 본다.
 */
const SHIFT_UP = dots(2);
const TOP = MARGIN - SHIFT_UP;
const BOTTOM = MARGIN + SHIFT_UP;

/**
 * 인쇄 여백(점) — 표로 짜는 라벨(`sheet`)이 이 값을 쓴다. 용지가 달라도 같다(HT800 실기 값).
 * ⛔ 따로 베끼지 않는다 — 한쪽만 고쳐져 조용히 갈라진다. TTP-247 실물 출력 뒤 다시 맞출 자리가 여기다.
 */
export const LABEL_MARGIN = { left: LEFT, right: RIGHT, top: TOP, bottom: BOTTOM } as const;

/**
 * QR 한 변의 칸 수 — **LOT 번호 길이로 버전을 어림한다**(오류 정정 M · 바이트 모드).
 *
 * ⚠ 실제 버전은 프린터가 정한다. 어림이 작으면 글줄과 겹치므로 큰 쪽으로 기운다.
 */
export const qrModules = (content: string): number => {
  const capacities = [14, 26, 42, 62, 84, 106];
  const index = capacities.findIndex((capacity) => content.length <= capacity);
  const version = index === -1 ? capacities.length + 1 : index + 1;

  return 17 + version * 4;
};

/**
 * TSPL 따옴표 안에 넣을 값.
 *
 * ⛔ **따옴표·역슬래시가 살아 있으면 명령이 갈라진다.** 인쇄할 수 없는 글자(한글 포함)는 `?` 로
 *    바꾼다 — 프린터가 엉뚱한 바이트를 명령으로 읽지 않게 한다.
 */
export const escapeTspl = (value: string): string =>
  value
    .replace(/[^\x20-\x7e]/gu, '?')
    .replace(/\\/gu, '\\\\')
    .replace(/"/gu, '\\"');

/** 글 한 줄을 `fontPx` 높이로 그린 점판. 그릴 수 없으면 `null` — 그 줄은 TEXT(`?`)로 남는다. */
export type LotLabelRasterizer = (
  text: string,
  fontPx: number,
) => (LabelBitmap & { rise?: number }) | null;

/**
 * 한글 줄을 그릴 글꼴 목록 — 설치본(Windows)의 기본 한글 글꼴을 먼저 부른다.
 *
 * ⭐ 글꼴 파일을 싣지 않는다(통합 담당 승인 2026-09-18) — 맑은 고딕은 Windows 기본 글꼴이다.
 *    맥·리눅스 개발 단말은 뒤의 이름으로 잡힌다. 베트남어 같은 라틴 확장 글자도 이 글꼴들이 그린다.
 *
 * ⛔ **목록은 여기 하나다.** 위치 라벨(omf-all-around#9)과 자재 LOT 라벨(omf-all-around#184)이
 *    함께 쓴다. 위치 라벨 파일에 있던 것을 옮겨 왔다 — 그쪽이 이 파일을 가져다 쓰므로, 거기 두면
 *    두 파일이 서로를 가져온다. 둘로 베껴 두면 한쪽만 고쳐져 두 라벨의 글자가 갈린다.
 */
export const HANGUL_FONT_FAMILY =
  '"Malgun Gothic", "맑은 고딕", "Apple SD Gothic Neo", "Noto Sans CJK KR", "Noto Sans KR", sans-serif';

/** 이 단말이 한글을 진짜 글자로 그리는가 — 글꼴이 없으면 네모가 그려진다(`canDrawGlyph`). */
export const canDrawHangul = (): boolean => canDrawGlyph('가', HANGUL_FONT_FAMILY);

/* 윗변 위로 넘치는 한글 획을 담는다(`headroom`) — 끄면 윗획이 깎였다(HT800 실기 2026-09-18). */
export const rasterizeHangul: LotLabelRasterizer = (content, fontPx) =>
  rasterizeTextWithFont(content, fontPx, HANGUL_FONT_FAMILY, true);
