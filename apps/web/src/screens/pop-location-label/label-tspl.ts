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

export type LocationLabelFields = LocationSheetFields;

export const buildLocationLabel = (
  fields: LocationLabelFields,
  paper: LabelPaperSize | null = null,
): string => sheetCommands(layoutLocationSheet(fields, paper ?? LOCATION_DEFAULT_PAPER));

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
