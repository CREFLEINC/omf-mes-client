import {
  layoutProductionSheet,
  type ProductionSheetFields,
} from '../../patterns/label/production-sheet';
import { sheetCommands } from '../../patterns/label/sheet';

export type ProductionLotLabelFields = ProductionSheetFields;

export const buildProductionLotLabel = (fields: ProductionLotLabelFields): string =>
  sheetCommands(layoutProductionSheet(fields));
