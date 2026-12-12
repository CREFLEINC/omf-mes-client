import { useMemo } from 'react';

import { canDrawHangul, rasterizeHangul } from '../../patterns/label/lot-label-tspl';
import {
  MATERIAL_DEFAULT_PAPER,
  layoutMaterialSheet,
  type MaterialLotLabelFields,
} from '../../patterns/label/material-sheet';
import { sheetMeasure, type LabelPaperSize } from '../../patterns/label/sheet';
import { SheetPreview } from '../../patterns/label/sheet-preview';

export const LabelPreview = ({
  fields,
  paper,
  className = 'mll-label-svg',
}: {
  fields: MaterialLotLabelFields;
  paper: LabelPaperSize | null;
  className?: string;
}) => {
  const sheet = useMemo(() => {
    const rasterize = canDrawHangul() ? rasterizeHangul : undefined;

    return layoutMaterialSheet(fields, paper ?? MATERIAL_DEFAULT_PAPER, {
      measure: sheetMeasure(rasterize),
      bilingual: rasterize !== undefined,
    });
  }, [fields, paper]);

  return <SheetPreview sheet={sheet} label={fields.lotNo} className={className} />;
};
