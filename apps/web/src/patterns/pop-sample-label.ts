import { renditionShell } from './pop-print';

import { readLabelPaper } from './label/label-paper';
import { buildMaterialLotLabelBytes, type MaterialLotLabelFields } from './label/material-sheet';
import { layoutProductionSheet, type ProductionSheetFields } from './label/production-sheet';
import { sheetCommands, type LabelPaperSize } from './label/sheet';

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
  itemName: 'TEST ITEM',
  lotNo: 'M00000020260101000001TESTSAMPLE00',
  qty: 100,
  uomCode: 'EA',
  issueSeq: 1,
  wip: null,
  producedOn: '2026-01-01',
};

export const sampleLabelBytes = (paper: LabelPaperSize | null): Uint8Array =>
  paper !== null && paper.widthMm < 90
    ? new TextEncoder().encode(sheetCommands(layoutProductionSheet(SAMPLE_PRODUCTION_LABEL)))
    : buildMaterialLotLabelBytes(SAMPLE_LOT_LABEL, paper);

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
