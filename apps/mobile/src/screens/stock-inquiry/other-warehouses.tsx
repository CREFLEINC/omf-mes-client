import { messages } from '@omf-mes/i18n';

import { Button } from '../../patterns/button';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { useWarehouses } from '../../patterns/terminal-warehouse';
import { qtyText } from './lot-table';
import { useOtherWarehouseStocks } from './queries';
import './stock-card.css';

const t = messages.stockInquiry.elsewhere;

export const OtherWarehouses = ({
  itemId,
  ownWarehouseId,
  uom,
}: {
  itemId: number;
  ownWarehouseId: number | null;
  uom: (uomId: number) => string;
}) => {
  const failureText = useLoadFailure();
  const stocks = useOtherWarehouseStocks(itemId, ownWarehouseId);
  const warehouses = useWarehouses();

  if (stocks.isPending) return null;

  if (stocks.isError) {
    return (
      <FailureBanner
        variant="warning"
        title={failureText(stocks.error, '') === null ? null : t.loadFailed}
        action={
          <Button
            variant="text"
            onClick={() => {
              void stocks.refetch();
            }}
          >
            {messages.stockInquiry.retry}
          </Button>
        }
      />
    );
  }

  if (stocks.data.length === 0) {
    return <p className="stock-card__line stock-card__label">{t.none}</p>;
  }

  return (
    <ul className="stock-card__lines" aria-label={t.legend}>
      {stocks.data.map((stock) => (
        <li key={stock.warehouseId} className="stock-card__line">
          <span className="stock-card__label">{t.label}</span>
          <span className="stock-card__value">
            {warehouses.data?.find((each) => each.warehouseId === stock.warehouseId)
              ?.warehouseCode ?? stock.warehouseName}
          </span>
          <span className="stock-card__amount">
            {stock.availableQty === stock.onHandQty ? null : (
              <small>{`${messages.stockInquiry.place.quantity.available} ${qtyText(stock.availableQty)} `}</small>
            )}
            {qtyText(stock.onHandQty)} <small>{uom(stock.uomId)}</small>
          </span>
        </li>
      ))}
    </ul>
  );
};
