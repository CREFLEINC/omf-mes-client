import type { PickingCart } from '@omf-mes/api-client';

import { useApiClient } from '../../patterns/api-context';
import { buildCartLabelBytes } from '../../patterns/label/cart-sheet';
import { toCartFields } from './carts';
import {
  useLabelPrintRun,
  type LabelPrintOptions,
  type LabelPrintResult,
  type LabelPrintRun,
} from './label-print-run';
import { printTargetLabel } from './target-print';

export const useCartLabelPrint = (
  workerNo: string | null,
): LabelPrintRun<PickingCart, LabelPrintOptions, LabelPrintResult> => {
  const { client } = useApiClient();

  return useLabelPrintRun(workerNo, {
    queryKey: ['print-labels'],
    print: (operator: string, cart: PickingCart, options: LabelPrintOptions) =>
      printTargetLabel(
        client,
        operator,
        {
          targetTypeCode: 'PICKING_CART',
          targetId: cart.pickingCartId,
          needsReason: cart.labelIssue !== null,
          fileName: 'cart',
          build: (_issueSeq, paper) => buildCartLabelBytes(toCartFields(cart), paper),
        },
        options,
      ),
    notSent: (): LabelPrintResult => ({ outcome: 'notSent', message: null }),
  });
};
