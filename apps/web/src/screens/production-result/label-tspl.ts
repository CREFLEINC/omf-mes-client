import {
  layoutProductionSheet,
  type ProductionSheetFields,
} from '../../patterns/label/production-sheet';
import { sheetCommands, type LabelPaperSize } from '../../patterns/label/sheet';

export type ProductionLotLabelFields = ProductionSheetFields;

export const buildProductionLotLabel = (
  fields: ProductionLotLabelFields,
  paper: LabelPaperSize | null = null,
): string => sheetCommands(layoutProductionSheet(fields, paper ?? undefined));
