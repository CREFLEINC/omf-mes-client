import { renditionShell } from './pop-print';

import { readLabelPaper } from './label/label-paper';
import { buildMaterialLotLabelBytes, type MaterialLotLabelFields } from './label/material-sheet';
import { layoutProductionSheet, type ProductionSheetFields } from './label/production-sheet';
import { sheetCommands, type LabelPaperSize } from './label/sheet';

/**
 * 라벨지 설정 창의 [견본 인쇄](톱니 설정 → 라벨지 설정)가 찍는 **견본 라벨** — 걸린 라벨지에 맞는 양식을 찍는다
 * (12-04 LOT 라벨 출력 규격): 가로 90 mm 이상(100 × 100 · 100 × 50)이면 자재 LOT 라벨, 그보다 작으면(50 × 30)
 * 생산 LOT 라벨. 숨은 단축키(Ctrl+Alt+P)였던 것을 창의 단추로 옮겼다(사용자 지시 2026-11-24).
 *
 * ⭐ **실제 발행과 같은 길로 보낸다**(사용자 지시 2026-09-15) — 같은 배치 함수(`buildMaterialLotLabelBytes` ·
 *   `layoutProductionSheet`), 같은 통로(`rendition.save(…, 'tspl')`). 셸이 따로 짠 견본은 서식도 프린터 고르는 길도
 *   달라, 견본이 잘 나와도 실제 라벨은 어긋날 수 있었다.
 *
 * ⛔ **서버에 아무것도 남기지 않는다.** 발행 기록·LOT 을 만들지 않고 값은 고정 견본이다 —
 *    QR 을 모바일로 찍으면 「없는 LOT」 이 정상이다.
 */
export const SAMPLE_LOT_LABEL: MaterialLotLabelFields = {
  itemCode: 'TEST-000000',
  itemName: 'TEST ITEM',
  lotNo: 'TEST-000000|10000|260101|000000|0001',
  qty: 10000,
  uomCode: 'EA',
  qtyKind: 'initial',
  issueSeq: 1,
  supplier: 'TEST SUPPLIER (000000)',
  supplierLotNo: 'TEST-SUPPLIER-LOT',
  createdAt: '2026-01-01 00:00',
  packing: 'BAG 10 x 1,000',
};

export const SAMPLE_PRODUCTION_LABEL: ProductionSheetFields = {
  itemCode: 'TEST-000000',
  lotNo: 'M00000020260101000001TESTSAMPLE00',
  qty: 100,
  uomCode: 'EA',
  issueSeq: 1,
  wip: null,
  producedOn: '2026-01-01',
};

/** 걸린 라벨지에 맞는 견본 한 장의 바이트. 라벨지를 모르면 자재 LOT 라벨 기본 판(100 × 50). */
export const sampleLabelBytes = (paper: LabelPaperSize | null): Uint8Array =>
  paper !== null && paper.widthMm < 90
    ? new TextEncoder().encode(sheetCommands(layoutProductionSheet(SAMPLE_PRODUCTION_LABEL)))
    : buildMaterialLotLabelBytes(SAMPLE_LOT_LABEL, paper);

/**
 * 견본 한 장. 셸 통로가 없으면 던진다 — 부른 쪽이 사유를 알린다.
 * `printerName` 은 화면이 고른 프린터 — 발행 화면과 같은 프린터로 보낸다(없으면 셸 기본).
 */
export const printSampleLotLabel = async (printerName?: string | null): Promise<string> => {
  const shell = renditionShell();

  if (shell === null) throw new Error('셸 인쇄 통로가 없습니다.');

  return shell.save(
    sampleLabelBytes(await readLabelPaper(printerName)),
    'lot-sample',
    new Date().toISOString(),
    'tspl',
    printerName ?? undefined,
  );
};
