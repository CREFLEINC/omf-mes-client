import { requestNoOf, demandLines, type PickingCart } from '@omf-mes/api-client';

import type { CartSheetFields } from '../../patterns/label/cart-sheet';
import { localName } from '../../patterns/master-name';

export const cartQrContent = (cart: PickingCart): string =>
  ['OMF-CART', cart.pickingCartId, cart.pickingOrderNo, cart.cartNo].join('|');

export const compareCarts = (left: PickingCart, right: PickingCart): number =>
  left.pickingOrderId - right.pickingOrderId || left.cartNo - right.cartNo;

export const toCartFields = (cart: PickingCart): CartSheetFields => ({
  itemCode: cart.item.itemCode,
  itemName: cart.item.itemName,
  qty: cart.qty,
  uomCode: cart.uomCode,
  cartNo: cart.cartNo,
  warehouseCode: cart.destination?.warehouseCode ?? null,
  requestNo: requestNoOf(cart),
  lotCount: cart.lots.length,
  qrContent: cartQrContent(cart),
  lineNames: demandLines(cart.demandWorkOrders).map((line) =>
    localName(line.lineName, line.nameVi),
  ),
});
