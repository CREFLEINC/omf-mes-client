import { requestNoOf, type PickingCart } from '@omf-mes/api-client';

import { layoutBundleSheet } from '../../patterns/label/bundle-sheet';
import { cartRasterizer, layoutCartSheet } from '../../patterns/label/cart-sheet';
import { useLabelPaper } from '../../patterns/label/label-paper';
import { canDrawHangul, rasterizeHangul } from '../../patterns/label/lot-label-tspl';
import { sheetMeasure } from '../../patterns/label/sheet';
import { SheetPreview } from '../../patterns/label/sheet-preview';
import { layoutIssueSheet, layoutRemainingSheet } from '../../patterns/label/split-sheet';
import { materialLotLabelFieldsOf } from '../../patterns/material-lot-label-print';
import { terminalPrinterName } from '../../patterns/pop-printer-choice';
import { LabelPreview } from '../pop-material-lot-label/label-preview';
import { nextBundleSeq, toBundleFields, type GoodsIssueBundle } from './bundles';
import { toCartFields } from './carts';
import {
  nextIssueSeq,
  toIssueFields,
  toLabelLot,
  toRemainingFields,
  usesIssueSheet,
  usesRemainingSheet,
  type SplitMaterialLot,
} from './split-lots';

export const SplitLabelSheet = ({ lot }: { lot: SplitMaterialLot }) => {
  const paper = useLabelPaper(terminalPrinterName());

  return usesRemainingSheet(lot, paper) ? (
    <SheetPreview
      sheet={layoutRemainingSheet(
        toRemainingFields(lot, nextIssueSeq(lot)),
        paper,
        sheetMeasure(canDrawHangul() ? rasterizeHangul : undefined),
      )}
      label={lot.lotNo}
      className="giq-label-svg"
    />
  ) : usesIssueSheet(lot, paper) ? (
    <SheetPreview
      sheet={layoutIssueSheet(toIssueFields(lot, nextIssueSeq(lot)), paper)}
      label={lot.lotNo}
      className="giq-label-svg"
    />
  ) : (
    <LabelPreview
      fields={materialLotLabelFieldsOf(toLabelLot(lot), nextIssueSeq(lot))}
      paper={paper}
      className="giq-label-svg"
    />
  );
};

export const BundleLabelSheet = ({ bundle }: { bundle: GoodsIssueBundle }) => {
  const paper = useLabelPaper(terminalPrinterName());

  return (
    <SheetPreview
      sheet={layoutBundleSheet(toBundleFields(bundle, nextBundleSeq(bundle)), paper ?? undefined)}
      label={`${bundle.goodsIssueNo} ${bundle.item.itemCode}`}
      className="giq-label-svg giq-bundle-svg"
    />
  );
};

export const CartLabelSheet = ({ cart }: { cart: PickingCart }) => {
  const paper = useLabelPaper(terminalPrinterName());

  return (
    <SheetPreview
      sheet={layoutCartSheet(
        toCartFields(cart),
        paper ?? undefined,
        sheetMeasure(cartRasterizer()),
      )}
      label={`${requestNoOf(cart)} ${String(cart.cartNo)}`}
      className="giq-label-svg giq-bundle-svg"
    />
  );
};
