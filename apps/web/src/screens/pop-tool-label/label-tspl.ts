import {
  canDrawHangul,
  rasterizeHangul,
  type LotLabelRasterizer,
} from '../../patterns/label/lot-label-tspl';
import {
  TOOL_DEFAULT_PAPER,
  TOOL_SHEET_WORDING,
  layoutToolSheet,
  type ToolSheetFields,
  type ToolSheetWording,
} from '../../patterns/label/tool-sheet';
import {
  assertSheetFits,
  sheetBytes,
  sheetCommands,
  sheetMeasure,
  type LabelPaperSize,
} from '../../patterns/label/sheet';

export type ToolLabelFields = ToolSheetFields;

export const buildToolLabel = (
  fields: ToolLabelFields,
  paper: LabelPaperSize | null = null,
  wording: ToolSheetWording = TOOL_SHEET_WORDING,
): string => sheetCommands(layoutToolSheet(fields, paper ?? TOOL_DEFAULT_PAPER, { wording }));

export const buildToolLabelBytes = (
  fields: ToolLabelFields,
  paper: LabelPaperSize | null = null,
  rasterize: LotLabelRasterizer | undefined = canDrawHangul() ? rasterizeHangul : undefined,
  wording: ToolSheetWording = TOOL_SHEET_WORDING,
): Uint8Array =>
  sheetBytes(
    assertSheetFits(
      layoutToolSheet(fields, paper ?? TOOL_DEFAULT_PAPER, {
        measure: sheetMeasure(rasterize),
        bilingual: rasterize !== undefined,
        wording,
      }),
    ),
    rasterize,
  );
