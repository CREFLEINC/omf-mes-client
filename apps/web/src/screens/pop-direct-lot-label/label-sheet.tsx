import { canDrawHangul, rasterizeHangul } from '../../patterns/label/lot-label-tspl';
import { useLabelPaper } from '../../patterns/label/label-paper';
import {
  layoutProductionSheet,
  type ProductionSheetFields,
} from '../../patterns/label/production-sheet';
import { sheetMeasure, type LabelPaperSize } from '../../patterns/label/sheet';
import { SheetPreview } from '../../patterns/label/sheet-preview';
import { materialLotLabelFieldsOf } from '../../patterns/material-lot-label-print';
import { terminalPrinterName } from '../../patterns/pop-printer-choice';
import { LabelPreview } from '../pop-material-lot-label/label-preview';
import { toMaterialLabelLot, toProductionFields, type DirectRegistrationLot } from './direct-lots';

export const ProductionLabelPreview = ({
  fields,
  paper,
  className,
}: {
  fields: ProductionSheetFields;
  paper: LabelPaperSize | null;
  className?: string;
}) => (
  <SheetPreview
    sheet={layoutProductionSheet(
      fields,
      paper ?? undefined,
      sheetMeasure(canDrawHangul() ? rasterizeHangul : undefined),
    )}
    label={fields.lotNo}
    className={className}
  />
);

export const DirectLabelSheet = ({ lot }: { lot: DirectRegistrationLot }) => {
  const paper = useLabelPaper(terminalPrinterName());
  const issueSeq = (lot.labelIssue?.lastIssueSeq ?? 0) + 1;

  return lot.documentTypeCode === 'MATERIAL_LOT_LABEL' ? (
    <LabelPreview
      fields={materialLotLabelFieldsOf(toMaterialLabelLot(lot), issueSeq)}
      paper={paper}
    />
  ) : (
    <ProductionLabelPreview fields={toProductionFields(lot, issueSeq)} paper={paper} />
  );
};
