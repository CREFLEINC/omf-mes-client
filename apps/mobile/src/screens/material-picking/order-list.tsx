import { Icon } from '@crefle/web-ui';
import { masterName, messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

import { Button } from '../../patterns/button';
import { EmptyList } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { ItemFilterButton, ItemSearch } from '../../patterns/item-filter';
import { useItemLabels, useUomCodes, uomLabelOf } from '../../patterns/masters';
import {
  defaultPackageUnitOf,
  formatPackQty,
  packageText,
  type PackageUnit,
} from '../../patterns/package-qty';
import { rowNumberStyle } from '../../patterns/row-number';
import { planHeadOf } from '../production-issue/model';
import { destinationOf, groupOrdersByDue, type OrderGroup } from './order-groups';
import type { PickingOrder } from './picking';
import { useStockPackages } from './line-packages';
import { useIssuedQtys } from './queries';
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

const productOf = (order: PickingOrder): string | null => {
  const item =
    order.demandWorkOrders?.find((each) => each.item !== null)?.item ?? order.workOrderItem;

  return item ? masterName({ nameVi: item.nameVi }, item.itemName) : null;
};

const singleItemIdOf = (order: PickingOrder): number | null =>
  order.itemCount === 1 ? (order.leadItem?.itemId ?? null) : null;

const headOf = (group: OrderGroup): { title: string; span: string | null } =>
  group.day === null ? { title: t.orders.noDay, span: null } : planHeadOf(group);

export const PickingOrderList = ({
  orders,
  onChoose,
  onCancelIssue,
  scanPostEntry,
}: PickingOrderListProps) => {
  const failureText = useLoadFailure();
  const [noStockOpen, setNoStockOpen] = useState(false);
  const [term, setTerm] = useState<string | null>(null);
  const issuedQtys = useIssuedQtys(orders.data ?? []);
  const singles = (orders.data ?? []).flatMap((order) => {
    const itemId = singleItemIdOf(order);

    return itemId === null ? [] : [{ itemId, warehouseId: order.warehouseId }];
  });
  const itemLabels = useItemLabels(singles.map((each) => each.itemId));
  const stockPackages = useStockPackages(singles);
  const uoms = useUomCodes(singles.length > 0);
  const unitOf = (order: PickingOrder): PackageUnit | null => {
    const itemId = singleItemIdOf(order);

    return itemId === null
      ? null
      : (defaultPackageUnitOf(itemLabels.get(itemId)?.defaultPackage, (uomId) =>
          uomLabelOf(uoms.data, uomId),
        ) ??
          stockPackages.get(itemId) ??
          null);
  };
  const needle = term?.trim().toLowerCase() ?? '';
  const all = orders.data ?? [];
  const list = all.filter((order) =>
    [
      order.leadItem?.itemCode,
      order.leadItem?.itemName,
      productOf(order),
      destinationOf(order, t.orders.toWorkOrder),
    ].some((value) => (value ?? '').toLowerCase().includes(needle)),
  );
  const workable = list.filter((order) => order.stockAvailable !== false);
  const noStock = list.filter((order) => order.stockAvailable === false);

  return (
    <section className="picking-out__section">
      <div className="picking-out__title-row">
        <h2 className="picking-out__title">
          {t.orders.legend}
          {workable.length === 0 ? null : (
            <span className="picking-out__count">{workable.length}</span>
          )}
        </h2>
        <div className="picking-out__actions">
          {all.length === 0 ? null : <ItemFilterButton term={term} onTerm={setTerm} />}
          <Button
            variant="outlined"
            size="sm"
            trailingIcon={<Icon name="chevron_right" size={18} />}
            onClick={onCancelIssue}
          >
            {t.issueCancel.open}
          </Button>
        </div>
      </div>
      {term === null ? null : (
        <ItemSearch
          term={term}
          onTerm={setTerm}
          onScan={(lotNo) => {
            setTerm(lotNo.split('|')[0] ?? lotNo);
          }}
          placeholder={t.orders.search}
          label={t.orders.search}
        />
      )}
      {needle !== '' && list.length === 0 && all.length > 0 ? (
        <p>{messages.common.itemFilter.noMatch}</p>
      ) : null}
      {scanPostEntry}
      {orders.isPending ? <p role="status">{t.orders.loading}</p> : null}
      {orders.isError ? (
        <FailureBanner variant="error" title={failureText(orders.error, t.orders.loadFailed)} />
      ) : null}
      {orders.isSuccess && workable.length === 0 && needle === '' ? (
        <EmptyList
          text={
            orders.isFetching
              ? t.orders.loading
              : noStock.length === 0
                ? t.orders.none
                : t.orders.noneWorkable
          }
        />
      ) : null}
      {workable.length === 0 ? null : (
        <OrderTable orders={workable} issuedQtys={issuedQtys} unitOf={unitOf} onChoose={onChoose} />
      )}
      {noStock.length === 0 ? null : (
        <button
          type="button"
          className="pick-table__fold"
          aria-expanded={noStockOpen}
          onClick={() => {
            setNoStockOpen(!noStockOpen);
          }}
        >
          <Icon name={noStockOpen ? 'expand_less' : 'expand_more'} size={20} />
          {t.orders.noStockToggle(noStock.length, noStockOpen)}
        </button>
      )}
      {noStockOpen && noStock.length > 0 ? (
        <OrderTable
          orders={noStock}
          issuedQtys={issuedQtys}
          unitOf={unitOf}
          noStock
          onChoose={onChoose}
        />
      ) : null}
    </section>
  );
};

interface OrderTableProps {
  orders: readonly PickingOrder[];
  issuedQtys: ReadonlyMap<number, number>;
  unitOf: (order: PickingOrder) => PackageUnit | null;
  noStock?: boolean;
  onChoose: (pickingOrderId: number) => void;
}

const OrderTable = ({ orders, issuedQtys, unitOf, noStock = false, onChoose }: OrderTableProps) => {
  const groups = groupOrdersByDue(orders);
  const firstNoOf = new Map<string, number>();
  groups.reduce((before, group) => {
    firstNoOf.set(group.key, before);
    return before + group.orders.length;
  }, 1);

  return (
    <div className="list-box" data-no-stock={noStock ? true : undefined}>
      <table className="pick-table" style={rowNumberStyle(orders.length)}>
        <colgroup>
          <col className="pick-table__col-no" />
          <col />
          <col className="pick-table__col-to" />
          <col className="pick-table__col-qty" />
          <col className="pick-table__col-go" />
        </colgroup>
        {noStock ? null : (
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
        )}
        {groups.map((group) => {
          const head = headOf(group);
          const firstNo = firstNoOf.get(group.key) ?? 1;
          return (
            <tbody key={group.key}>
              <tr className="pick-table__group">
                <th scope="rowgroup" colSpan={5}>
                  <span className="pick-table__group-head">
                    <span>{head.title}</span>
                    <span className="pick-table__group-meta">
                      {head.span === null ? null : <span>{head.span}</span>}
                      <span>{t.orders.groupCount(group.orders.length)}</span>
                    </span>
                  </span>
                </th>
              </tr>
              {group.orders.map((order, index) => {
                const more = moreItemsOf(order);
                const issued = issuedQtys.get(order.pickingOrderId) ?? 0;
                const unit = unitOf(order);
                const uom = order.uomCode ?? '';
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
                          <span className="pick-table__product">
                            {productOf(order) ?? order.leadItem?.itemCode ?? order.pickingOrderNo}
                          </span>
                          {order.pickedLotCount > 0 ? (
                            <small className="pick-table__picking">{t.orders.picking}</small>
                          ) : null}
                          {more > 0 ? <small>{t.orders.moreItems(more)}</small> : null}
                        </span>
                      </button>
                    </td>
                    <td className="pick-table__to">{destinationOf(order, t.orders.toWorkOrder)}</td>
                    <td className="pick-table__num">
                      {order.requestedQty === null || order.requestedQty === undefined ? (
                        '—'
                      ) : (
                        <>
                          {unit === null ? (
                            <>
                              <span>{formatPackQty(order.requestedQty - issued)}</span>
                              <small>{uom}</small>
                            </>
                          ) : (
                            <span>{packageText(order.requestedQty - issued, unit, uom)}</span>
                          )}
                          {issued > 0 ? (
                            <small className="pick-table__requested">
                              {t.orders.requested(
                                unit === null
                                  ? formatPackQty(order.requestedQty)
                                  : packageText(order.requestedQty, unit, uom),
                              )}
                            </small>
                          ) : null}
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
  );
};
