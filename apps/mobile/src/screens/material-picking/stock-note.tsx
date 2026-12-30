import { messages } from '@omf-mes/i18n';

import { useLocationItemStock } from './queries';

const t = messages.materialPicking.card;

export const StockNote = ({
  lotStock,
  itemId,
  warehouseId,
  locationId,
  taken,
  textOf,
}: {
  lotStock: number;
  itemId: number;
  warehouseId: number;
  locationId: number;
  taken: number;
  textOf: (qty: number) => string;
}) => {
  const stock = useLocationItemStock(itemId, warehouseId, locationId);
  const inPlace = stock.data === undefined ? lotStock : stock.data - taken;

  return (
    <span className="pick-card__stock">
      {inPlace > lotStock
        ? t.stockInPlace(textOf(lotStock), textOf(inPlace))
        : t.stock(textOf(lotStock))}
    </span>
  );
};
