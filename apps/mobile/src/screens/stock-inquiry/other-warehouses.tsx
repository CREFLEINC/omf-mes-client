import { messages } from '@omf-mes/i18n';

import { Button } from '../../patterns/button';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { useWarehouses } from '../../patterns/terminal-warehouse';
import { qtyText } from './lot-table';
import { useOtherWarehouseStocks } from './queries';
import './screen.css';
import '../../patterns/list-box.css';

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

  if (stocks.data.length === 0) return <p className="stock-inquiry__none">{t.none}</p>;

  return (
    <section className="stock-inquiry__section" aria-label={t.legend}>
      <h2 className="stock-inquiry__title">{t.legend}</h2>
      <div className="list-box">
        <table className="stock-table stock-table--elsewhere">
          <thead>
            <tr>
              <th scope="col">{t.columns.warehouse}</th>
              <th scope="col" className="stock-table__num">
                {t.columns.onHand}
              </th>
              <th scope="col" className="stock-table__num">
                {t.columns.available}
              </th>
            </tr>
          </thead>
          <tbody>
            {stocks.data.map((stock) => {
              const code = warehouses.data?.find(
                (each) => each.warehouseId === stock.warehouseId,
              )?.warehouseCode;

              return (
                <tr key={stock.warehouseId}>
                  <td className="stock-table__warehouse">
                    {code === undefined ? null : <strong>{code}</strong>}
                    <span>{stock.warehouseName}</span>
                  </td>
                  <td className="stock-table__num">
                    <span>{qtyText(stock.onHandQty)}</span>
                    <small>{uom(stock.uomId)}</small>
                  </td>
                  <td className="stock-table__num">{qtyText(stock.availableQty)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
