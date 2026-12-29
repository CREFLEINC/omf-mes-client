import { formatQty } from '@omf-mes/domain';

import './tally-qty.css';

export const tallyQtyText = (value: string): string => {
  const qty = Number(value.trim());

  return value.trim() === '' || !Number.isFinite(qty) ? value : formatQty(qty);
};
