import {
  canDrawHangul,
  rasterizeHangul,
  type LotLabelRasterizer,
} from '../../patterns/label/lot-label-tspl';
import {
  layoutProductionSheet,
  type ProductionSheetFields,
} from '../../patterns/label/production-sheet';
import { sheetBytes, sheetMeasure, type LabelPaperSize } from '../../patterns/label/sheet';

export type ProductionLotLabelFields = ProductionSheetFields;

export const buildProductionLotLabel = (
  fields: ProductionLotLabelFields,
  paper: LabelPaperSize | null = null,
  rasterize: LotLabelRasterizer | undefined = canDrawHangul() ? rasterizeHangul : undefined,
): Uint8Array =>
  sheetBytes(layoutProductionSheet(fields, paper ?? undefined, sheetMeasure(rasterize)), rasterize);
