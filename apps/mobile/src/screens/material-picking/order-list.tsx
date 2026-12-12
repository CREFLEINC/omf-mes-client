import { AlertBanner, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';

import { displayNameOf, type CodeValue } from '../../patterns/code-values';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { rowNumberStyle } from '../../patterns/row-number';
import type { PickingOrder } from './picking';

const t = messages.materialPicking;

export interface PickingOrderListProps {
  orders: UseQueryResult<PickingOrder[]>;
  pickingTypes: CodeValue[];
  onChoose: (pickingOrderId: number) => void;
}

export const PickingOrderList = ({ orders, pickingTypes, onChoose }: PickingOrderListProps) => {
  const failureText = useLoadFailure();
  const list = orders.data ?? [];

  return (
    <section className="picking-out__section">
      <h2 className="picking-out__title">
        {t.orders.legend}
        {list.length === 0 ? null : <span className="picking-out__count">{list.length}</span>}
      </h2>
      {orders.isPending ? <p role="status">{t.orders.loading}</p> : null}
      {orders.isError ? (
        <FailureBanner variant="error" title={failureText(orders.error, t.orders.loadFailed)} />
      ) : null}
      {orders.isSuccess && orders.data.length === 0 ? (
        <AlertBanner variant="info" title={t.orders.none} />
      ) : null}
      {list.length === 0 ? null : (
        <div className="pick-table__box">
          <table className="pick-table" style={rowNumberStyle(list.length)}>
            <colgroup>
              <col className="pick-table__col-no" />
              <col />
              <col className="pick-table__col-type" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className="pick-table__no">
                  {t.orders.columns.no}
                </th>
                <th scope="col">{t.orders.columns.order}</th>
                <th scope="col">{t.orders.columns.type}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((order, index) => (
                <tr
                  key={order.pickingOrderId}
                  className="pick-table__row-open"
                  onClick={() => {
                    onChoose(order.pickingOrderId);
                  }}
                >
                  <td className="pick-table__no">{index + 1}</td>
                  <td className="pick-table__item">
                    <button
                      type="button"
                      className="pick-table__open"
                      aria-label={t.orders.open(order.pickingOrderNo)}
                    >
                      <span className="pick-table__code">{order.pickingOrderNo}</span>
                    </button>
                  </td>
                  <td className="pick-table__type">
                    <span>{displayNameOf(pickingTypes, order.pickingTypeCode)}</span>
                    <Icon name="chevron_right" size={20} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
