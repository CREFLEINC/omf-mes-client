import { AlertBanner, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { Button } from '../../patterns/button';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { formatPackQty } from '../../patterns/package-qty';
import { plantToday } from '../../patterns/plant-time';
import { rowNumberStyle } from '../../patterns/row-number';
import { planHeadOf } from '../production-issue/model';
import { destinationOf, groupOrdersByDue, type OrderGroup } from './order-groups';
import type { PickingOrder } from './picking';
import '../../patterns/list-box.css';

const t = messages.materialPicking;

export interface PickingOrderListProps {
  orders: UseQueryResult<PickingOrder[]>;
  onChoose: (pickingOrderId: number) => void;
  onCancelIssue: () => void;
  scanPostEntry: ReactNode;
}

const moreItemsOf = (order: PickingOrder): number =>
  order.leadItem ? Math.max(0, order.itemCount - 1) : 0;

const headOf = (group: OrderGroup): { title: string; span: string | null } =>
  group.day === null ? { title: t.orders.noDay, span: null } : planHeadOf(group);

export const PickingOrderList = ({
  orders,
  onChoose,
  onCancelIssue,
  scanPostEntry,
}: PickingOrderListProps) => {
  const failureText = useLoadFailure();
  const list = orders.data ?? [];
  const groups = groupOrdersByDue(list, plantToday());
  const firstNoOf = new Map<string, number>();
  groups.reduce((before, group) => {
    firstNoOf.set(group.key, before);
    return before + group.orders.length;
  }, 1);

  return (
    <section className="picking-out__section">
      <div className="picking-out__title-row">
        <h2 className="picking-out__title">
          {t.orders.legend}
          {list.length === 0 ? null : <span className="picking-out__count">{list.length}</span>}
        </h2>
        <Button variant="outlined" size="md" onClick={onCancelIssue}>
          {t.issueCancel.open}
        </Button>
      </div>
      {scanPostEntry}
      {orders.isPending ? <p role="status">{t.orders.loading}</p> : null}
      {orders.isError ? (
        <FailureBanner variant="error" title={failureText(orders.error, t.orders.loadFailed)} />
      ) : null}
      {orders.isSuccess && orders.data.length === 0 ? (
        <AlertBanner variant="info" title={t.orders.none} />
      ) : null}
      {list.length === 0 ? null : (
        <div className="list-box">
          <table className="pick-table" style={rowNumberStyle(list.length)}>
            <colgroup>
              <col className="pick-table__col-no" />
              <col />
              <col className="pick-table__col-to" />
              <col className="pick-table__col-qty" />
              <col className="pick-table__col-go" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className="pick-table__no">
                  {t.orders.columns.no}
                </th>
                <th scope="col">{t.orders.columns.item}</th>
                <th scope="col">{t.orders.columns.to}</th>
                <th scope="col" className="pick-table__num">
                  {t.orders.columns.qty}
                </th>
                <th scope="col" aria-hidden="true" />
              </tr>
            </thead>
            {groups.map((group) => {
              const head = headOf(group);
              const firstNo = firstNoOf.get(group.key) ?? 1;
              return (
                <tbody key={group.key}>
                  <tr className="pick-table__group">
                    <th scope="rowgroup" colSpan={5}>
                      <span className="pick-table__group-head">
                        <span>
                          {group.isUrgent ? (
                            <strong className="pick-table__group-urgent">
                              {messages.common.urgent}
                            </strong>
                          ) : null}
                          {head.title}
                        </span>
                        <span className="pick-table__group-meta">
                          {group.daysLate === 0 ? null : (
                            <span className="pick-table__group-late">
                              {t.orders.daysLate(group.daysLate)}
                            </span>
                          )}
                          {head.span === null ? null : <span>{head.span}</span>}
                          <span>{t.orders.groupCount(group.orders.length)}</span>
                        </span>
                      </span>
                    </th>
                  </tr>
                  {group.orders.map((order, index) => {
                    const more = moreItemsOf(order);
                    return (
                      <tr
                        key={order.pickingOrderId}
                        className="pick-table__row-open"
                        onClick={() => {
                          onChoose(order.pickingOrderId);
                        }}
                      >
                        <td className="pick-table__no">{firstNo + index}</td>
                        <td className="pick-table__item">
                          <button
                            type="button"
                            className="pick-table__open"
                            aria-label={t.orders.open(order.pickingOrderNo)}
                          >
                            <span className="pick-table__lead">
                              <span className="pick-table__code">
                                {order.leadItem?.itemCode ?? order.pickingOrderNo}
                              </span>
                              {more > 0 ? <small>{t.orders.moreItems(more)}</small> : null}
                            </span>
                          </button>
                        </td>
                        <td className="pick-table__to">
                          {destinationOf(order, t.orders.toWorkOrder)}
                        </td>
                        <td className="pick-table__num">
                          {order.requestedQty === null || order.requestedQty === undefined ? (
                            '—'
                          ) : (
                            <>
                              <span>{formatPackQty(order.requestedQty)}</span>
                              <small>{order.uomCode ?? ''}</small>
                            </>
                          )}
                        </td>
                        <td className="pick-table__go">
                          <Icon name="chevron_right" size={20} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              );
            })}
          </table>
        </div>
      )}
    </section>
  );
};
