import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { EmptyList } from '../../patterns/empty-list';
import { LoadingRows } from '../../patterns/list-loading';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { useServerReachable } from '../../patterns/online-status';
import { ItemFilterButton, ItemSearch } from '../../patterns/item-filter';
import { rowNumberStyle } from '../../patterns/row-number';
import { planHeadOf } from '../production-issue/model';
import { destinationOf, groupOrdersByDue, productsOf, type OrderGroup } from './order-groups';
import type { PickingOrder } from './picking';
import { usePrefetchPickingOrder } from './queries';
import '../../patterns/list-box.css';

const t = messages.materialPicking;

export interface PickingOrderListProps {
  orders: UseQueryResult<PickingOrder[]>;
  onChoose: (pickingOrderId: number) => void;
}

const LIST_REFRESH_MS = 10_000;

const useFreshOrders = ({ data, refetch }: UseQueryResult<PickingOrder[]>): void => {
  const listed = (data ?? []).length > 0;
  const active = useServerReachable() && listed;
  const [wasListed] = useState(listed);

  useEffect(() => {
    if (wasListed) void refetch({ cancelRefetch: false });
  }, [wasListed, refetch]);

  useEffect(() => {
    if (!active) return;

    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') void refetch({ cancelRefetch: false });
    }, LIST_REFRESH_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [active, refetch]);
};

export interface OrderProgress {
  done: number;
  total: number;
  label: string;
}

const ProgressBar = ({ done, total, label }: OrderProgress) => (
  <span className="pick-table__progress" role="img" aria-label={label}>
    <span>
      <span style={{ width: `${String((done / total) * 100)}%` }} />
    </span>
    <span>{`${String(done)}/${String(total)}`}</span>
  </span>
);

const pickedProgressOf = ({ pickedItemCount, itemCount }: PickingOrder): OrderProgress | null =>
  pickedItemCount === undefined || itemCount === 0
    ? null
    : {
        done: pickedItemCount,
        total: itemCount,
        label: t.orders.pickedOf(pickedItemCount, itemCount),
      };

const openLabelOf = (order: PickingOrder): string => t.orders.open(order.pickingOrderNo);

export const matchesOrder = (order: PickingOrder, needle: string): boolean =>
  [
    order.leadItem?.itemCode,
    order.leadItem?.itemName,
    ...productsOf(order).flatMap(({ itemCode, name }) => [itemCode, name]),
    destinationOf(order, t.orders.toWorkOrder),
  ].some((value) => (value ?? '').toLowerCase().includes(needle));

const moreItemsOf = (order: PickingOrder): number =>
  order.leadItem ? Math.max(0, order.itemCount - 1) : 0;

const contentsOf = (order: PickingOrder): string | null => {
  const products = productsOf(order).length;
  const more = moreItemsOf(order);

  if (products === 0) return more > 0 ? t.orders.moreItems(more) : null;

  return products > 1
    ? t.orders.productsAndMaterials(products, order.itemCount)
    : t.orders.materials(order.itemCount);
};

const headOf = (group: OrderGroup): { title: string; span: string | null } =>
  group.day === null ? { title: t.orders.noDay, span: null } : planHeadOf(group);

export const PickingOrderList = ({ orders, onChoose }: PickingOrderListProps) => {
  const failureText = useLoadFailure();
  useFreshOrders(orders);
  const [noStockOpen, setNoStockOpen] = useState(false);
  const [term, setTerm] = useState<string | null>(null);
  const needle = term?.trim().toLowerCase() ?? '';
  const all = orders.data ?? [];
  const list = all.filter((order) => matchesOrder(order, needle));
  const workable = list.filter((order) => order.stockAvailable !== false);
  const noStock = list.filter((order) => order.stockAvailable === false);
  usePrefetchPickingOrder(groupOrdersByDue(workable)[0]?.orders[0]?.pickingOrderId ?? null);

  const loading = orders.isPending || (orders.isFetching && all.length === 0);

  return (
    <section className="picking-out__section">
      <div className="picking-out__title-row">
        <h2 className="picking-out__title">
          {t.orders.legend}
          {workable.length === 0 ? null : (
            <span className="picking-out__count">{workable.length}</span>
          )}
        </h2>
        {all.length === 0 && !loading ? null : <ItemFilterButton term={term} onTerm={setTerm} />}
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
      {orders.isError ? (
        <FailureBanner variant="error" title={failureText(orders.error, t.orders.loadFailed)} />
      ) : null}
      {orders.isSuccess && workable.length === 0 && needle === '' && !loading ? (
        <EmptyList text={noStock.length === 0 ? t.orders.none : t.orders.noneWorkable} />
      ) : null}
      {workable.length === 0 && !loading ? null : (
        <OrderTable orders={workable} loading={loading} onChoose={onChoose} />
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
        <OrderTable orders={noStock} noStock onChoose={onChoose} />
      ) : null}
    </section>
  );
};

interface OrderTableProps {
  orders: readonly PickingOrder[];
  noStock?: boolean;
  loading?: boolean;
  toLabel?: string;
  progressOf?: (order: PickingOrder) => OrderProgress | null;
  nameOf?: (order: PickingOrder) => string;
  onChoose: (pickingOrderId: number) => void;
}

export const OrderTable = ({
  orders,
  noStock = false,
  loading = false,
  toLabel = t.orders.columns.to,
  progressOf = pickedProgressOf,
  nameOf = openLabelOf,
  onChoose,
}: OrderTableProps) => {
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
          <col className="pick-table__col-line" />
          <col className="pick-table__col-go" />
        </colgroup>
        {noStock ? null : (
          <thead>
            <tr>
              <th scope="col" className="pick-table__no">
                {t.orders.columns.no}
              </th>
              <th scope="col">{t.orders.columns.item}</th>
              <th scope="col">{toLabel}</th>
              <th scope="col" aria-hidden="true" />
            </tr>
          </thead>
        )}
        {loading ? <LoadingRows label={t.orders.loading} columns={4} rows={10} /> : null}
        {groups.map((group) => {
          const head = headOf(group);
          const firstNo = firstNoOf.get(group.key) ?? 1;
          return (
            <tbody key={group.key}>
              <tr className="pick-table__group">
                <th scope="rowgroup" colSpan={4}>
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
                const contents = contentsOf(order);
                const progress = progressOf(order);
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
                      <button type="button" className="pick-table__open" aria-label={nameOf(order)}>
                        <span className="pick-table__lead">
                          <span className="pick-table__product">
                            {productsOf(order)[0]?.name ??
                              order.leadItem?.itemCode ??
                              order.pickingOrderNo}
                          </span>
                          {contents === null ? null : <small>{contents}</small>}
                        </span>
                      </button>
                    </td>
                    <td className="pick-table__to">
                      <span className="pick-table__destination">
                        {destinationOf(order, t.orders.toWorkOrder)}
                      </span>
                      {progress === null ? null : <ProgressBar {...progress} />}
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
