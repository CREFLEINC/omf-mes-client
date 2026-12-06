import {
  layoutProductionSheet,
  type ProductionSheetFields,
} from '../../patterns/label/production-sheet';
import { sheetCommands } from '../../patterns/label/sheet';

/**
 * 생산 LOT 라벨(L02) — **POP 이 50 × 30 mm 에 선으로 나눈 표로 짠다**(12-04 LOT 라벨 출력 규격 · 사용자 결정 2026-12-04).
 *
 * ⭐ 배치는 `patterns/label/production-sheet` 가 가진다 — 제목 칸 · 품목코드 · 수량 · 생산일 · 회차, 오른쪽 QR,
 *   맨 아래 생산 LOT 번호 한 줄. W/O 는 싣지 않는다(MES 조회로 본다).
 *
 * ⛔ **QR 에는 생산 LOT 번호만 싣는다.** 마감 스캔이 찍은 값을 그대로 LOT 번호로 읽는다.
 *
 * ⚠ **품명은 싣지 않는다.** 생산 LOT 라벨은 그림 줄을 쓰지 않는다(결정 17 — 못 그리는 글자는 `?`).
 * ⚠ 서버 렌디션(100 × 60 mm 좌표)은 쓰지 않는다 — 현장 라벨지에서 잘렸다(실기 2026-09-16).
 */
export type ProductionLotLabelFields = ProductionSheetFields;

/**
 * 생산 LOT 라벨 한 장(TSPL). 50 × 30 에 늘 든다 — 생산 LOT 번호는 34자 고정이고, 긴 품목코드(16자)는 두 줄로 감는다.
 */
export const buildProductionLotLabel = (fields: ProductionLotLabelFields): string =>
  sheetCommands(layoutProductionSheet(fields));
