import { messages } from '@omf-mes/i18n';

import { packageText, qtyText, type PackageUnit } from '../../patterns/package-qty';
import { useLocationItemStock } from './queries';

const t = messages.materialPicking.card;

export const LocationStockRow = ({
  place,
  itemId,
  warehouseId,
  locationId,
  taken,
  uom,
  unit,
}: {
  place: string;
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
      <span>{t.locationStock(place)}</span>
      <strong>{unit === null ? qtyText(left, uom, null) : packageText(left, unit, uom)}</strong>
    </p>
  );
};
