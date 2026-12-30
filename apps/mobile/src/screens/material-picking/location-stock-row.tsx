import { messages } from '@omf-mes/i18n';

import { qtyText, type PackageUnit } from '../../patterns/package-qty';
import { useLocationItemStock } from './queries';

const t = messages.materialPicking.card;

export const LocationStockRow = ({
  itemId,
  warehouseId,
  locationId,
  taken,
  uom,
  unit,
}: {
  itemId: number;
  warehouseId: number;
  locationId: number;
  taken: number;
  uom: string;
  unit: PackageUnit | null;
}) => {
  const stock = useLocationItemStock(itemId, warehouseId, locationId);

  if (stock.data === undefined) return null;
  const left = Math.max(0, stock.data - taken);

  return (
    <p className="pick-card__progress" data-empty={left === 0}>
      <span>{t.locationStock}</span>
      <strong>{qtyText(left, uom, unit)}</strong>
    </p>
  );
};
