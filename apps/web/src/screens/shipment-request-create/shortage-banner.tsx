import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type { AvailableQtyLookup } from './lookups';
import { readQty } from './validation';
import type { ShipmentRequestLineDraft } from './types';

const t = messages.shipmentRequestCreate;

export const shortageQtyOf = (
  line: ShipmentRequestLineDraft,
  available: AvailableQtyLookup,
): number | null => {
  const allocated = readQty(line.allocatedQty);

  if (allocated.kind !== 'qty' || allocated.value <= 0) return null;

  const itemId = line.itemId === '' ? null : Number(line.itemId);
  const warehouseId = line.warehouseId === '' ? null : Number(line.warehouseId);
  const state = available.of(itemId, warehouseId);

  return state.kind === 'qty' && allocated.value > state.value
    ? allocated.value - state.value
    : null;
};

export const isShortageLine = (
  line: ShipmentRequestLineDraft,
  available: AvailableQtyLookup,
): boolean => shortageQtyOf(line, available) !== null;

export const countShortageLines = (
  lines: readonly ShipmentRequestLineDraft[],
  available: AvailableQtyLookup,
): number => lines.filter((line) => isShortageLine(line, available)).length;

export interface ShortageBannerProps {
  count: number;
}

export const ShortageBanner = ({ count }: ShortageBannerProps) => {
  if (count === 0) return null;

  return (
    <p className="iqc-inspection-action-note sr-shortage-summary" data-tone="warning" role="status">
      <Icon name="warning" size={16} aria-hidden />
      <strong>{t.shortage.title(count)}</strong>
      <span>{t.shortage.description}</span>
    </p>
  );
};
