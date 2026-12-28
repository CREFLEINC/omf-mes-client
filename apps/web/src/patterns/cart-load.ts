import { formatQty, splitByUnit } from '@omf-mes/domain';
import { messages } from '@omf-mes/i18n';

export const cartLoadText = (
  qty: number,
  cartLoadQty: number | null | undefined,
  uom: string,
): string | null => {
  const split = cartLoadQty == null ? null : splitByUnit(qty, cartLoadQty);
  if (cartLoadQty == null || split === null) return null;
  if (split.count === 0) return `${formatQty(qty)} ${uom}`;
  return messages.packageFit.cartLoad(
    formatQty(cartLoadQty),
    split.count,
    split.rest === null ? null : formatQty(split.rest),
    uom,
  );
};

export interface RoundedRequestLine {
  requestedQty: number;
  requiredQty?: number | null | undefined;
  packageQty?: number | null | undefined;
  cartLoadQty?: number | null | undefined;
  uom: string;
}

export const roundedDetailOf = (line: RoundedRequestLine): string | null => {
  if (line.requiredQty == null) return null;
  const need = formatQty(line.requiredQty);
  const requested = formatQty(line.requestedQty);
  const carts = cartLoadText(line.requestedQty, line.cartLoadQty, line.uom);
  if (carts !== null) return messages.packageFit.cartDetail(need, requested, carts, line.uom);
  if (line.packageQty == null) return null;
  return messages.packageFit.detail(need, requested, formatQty(line.packageQty), line.uom);
};

export const roundedRequestOf = (item: string, line: RoundedRequestLine): string | null => {
  if (line.requiredQty == null) return null;
  const need = formatQty(line.requiredQty);
  const requested = formatQty(line.requestedQty);
  const carts = cartLoadText(line.requestedQty, line.cartLoadQty, line.uom);
  if (carts !== null)
    return messages.packageFit.cartRequested(item, requested, need, carts, line.uom);
  if (line.packageQty == null) return null;
  return messages.packageFit.requested(item, requested, need, formatQty(line.packageQty), line.uom);
};
