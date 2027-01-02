import { requestNoOf } from '@omf-mes/api-client';
import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

import { Button } from '../../patterns/button';
import { EmptyList } from '../../patterns/empty-list';
import { LoadingRows } from '../../patterns/list-loading';
import { FailureBanner } from '../../patterns/failure-banner';
import { useListRefresh } from '../../patterns/list-refresh';
import { useLoadFailure } from '../../patterns/load-failure';
import { ItemFilterButton, ItemSearch } from '../../patterns/item-filter';
import { rowNumberStyle } from '../../patterns/row-number';
import { planHeadOf } from '../production-issue/model';
import {
  destinationOf,
  dueDayOf,
  groupOrdersByDue,
  productsOf,
  type OrderGroup,
} from './order-groups';
import type { PickingOrder } from './picking';
import { usePrefetchPickingOrder } from './queries';
import '../../patterns/list-box.css';

const t = messages.materialPicking;

export interface PickingOrderListProps {
  orders: UseQueryResult<PickingOrder[]>;
  unfinishedOnly: boolean;
  onUnfinishedOnly: (unfinishedOnly: boolean) => void;
  onChoose: (pickingOrderId: number) => void;
}

export const ProgressBar = ({
  done,
  total,
  label = t.orders.pickedOf(done, total),
}: {
  done: number;
  total: number;
  label?: string;
}) => (
  <span className="pick-table__progress" role="img" aria-label={label}>
    <span>
      <span style={{ width: `${String((done / total) * 100)}%` }} />
    </span>
    <span>{`${String(done)}/${String(total)}`}</span>
  </span>
);

const pickedCountOf = (order: PickingOrder): number | undefined => order.pickedItemCount;

const itemCountOf = (order: PickingOrder): number => order.itemCount;

const isPicked = (order: PickingOrder): boolean =>
  order.itemCount > 0 && (pickedCountOf(order) ?? 0) >= order.itemCount;

const arrivalOf = (order: PickingOrder): string => destinationOf(order, t.orders.toWorkOrder);

export const leadNameOf = (order: PickingOrder): string =>
  productsOf(order)[0]?.name ?? order.leadItem?.itemCode ?? requestNoOf(order);

const openLabelOf = (order: PickingOrder): string => t.orders.open(requestNoOf(order));

export const matchesOrder = (order: PickingOrder, needle: string): boolean =>
  [
    order.leadItem?.itemCode,
    order.leadItem?.itemName,
    ...productsOf(order).flatMap(({ itemCode, name }) => [itemCode, name]),
    destinationOf(order, t.orders.toWorkOrder),
  ].some((value) => (value ?? '').toLowerCase().includes(needle));

const moreItemsOf = (order: PickingOrder): number =>
  order.leadItem ? Math.max(0, order.itemCount - 1) : 0;

export const contentsOf = (order: PickingOrder): string | null => {
  const products = productsOf(order).length;
  const more = moreItemsOf(order);

  if (products === 0) return more > 0 ? t.orders.moreItems(more) : null;

  return products > 1
    ? t.orders.productsAndMaterials(products, order.itemCount)
    : t.orders.materials(order.itemCount);
};

const headOf = (
  group: Pick<OrderGroup, 'day' | 'shift'>,
): { title: string; span: string | null } =>
  group.day === null ? { title: t.orders.noDay, span: null } : planHeadOf(group);

export const dueDayTextOf = (order: PickingOrder): string =>
  headOf({ day: dueDayOf(order), shift: null }).title;

export interface OrderTableGroup {
  key: string;
  title: string;
  span: string | null;
  orders: readonly PickingOrder[];
}

const groupsByDue = (orders: readonly PickingOrder[]): OrderTableGroup[] =>
  groupOrdersByDue(orders).map((group) => ({
    ...headOf(group),
    key: group.key,
    orders: group.orders,
  }));

export const PickingOrderList = ({
  orders,
  unfinishedOnly,
  onUnfinishedOnly,
  onChoose,
}: PickingOrderListProps) => {
  const failureText = useLoadFailure();
  const quiet = useListRefresh(orders, true);
  const [noStockOpen, setNoStockOpen] = useState(false);
  const [term, setTerm] = useState<string | null>(null);
  const needle = term?.trim().toLowerCase() ?? '';
  const all = orders.data ?? [];
  const list = all.filter(
    (order) => matchesOrder(order, needle) && !(unfinishedOnly && isPicked(order)),
  );
  const workable = list.filter((order) => order.stockAvailable !== false);
  const noStock = list.filter((order) => order.stockAvailable === false);
  usePrefetchPickingOrder(groupOrdersByDue(workable)[0]?.orders[0]?.pickingOrderId ?? null);

  const loading = orders.isPending || (orders.isFetching && !quiet && all.length === 0);
  const showsUnfinished = unfinishedOnly && term === null;

  return (
    <section className="picking-out__section">
      <div className="picking-out__title-row">
        <h2 className="picking-out__title">
          {t.orders.legend}
          {workable.length === 0 ? null : (
            <span className="picking-out__count">{workable.length}</span>
          )}
        </h2>
        {all.length === 0 && !loading ? null : (
          <ItemFilterButton
            iconOnly={showsUnfinished}
            activeLabel={showsUnfinished ? t.orders.unfinishedOnly : undefined}
            term={term}
            onTerm={setTerm}
          />
        )}
      </div>
      {term === null ? null : (
        <div className="pick-table__filter filter-box">
          <ItemSearch
            term={term}
            onTerm={setTerm}
            onScan={(lotNo) => {
              setTerm(lotNo.split('|')[0] ?? lotNo);
            }}
            placeholder={t.orders.search}
            label={t.orders.search}
          />
          <Button
            variant="outlined"
            size="md"
            className="pick-table__done-only"
            aria-pressed={unfinishedOnly}
            onClick={() => {
              onUnfinishedOnly(!unfinishedOnly);
            }}
          >
            {t.orders.unfinishedOnly}
          </Button>
        </div>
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
  doneCountOf?: (order: PickingOrder) => number | undefined;
  totalCountOf?: (order: PickingOrder) => number;
  nameOf?: (order: PickingOrder) => string;
  toLabel?: string;
  toOf?: (order: PickingOrder) => string;
  progressLabelOf?: (done: number, total: number) => string;
  noteOf?: (order: PickingOrder) => ReactNode;
  groupsOf?: (orders: readonly PickingOrder[]) => OrderTableGroup[];
  groupCountOf?: (count: number) => string;
  isActive?: (order: PickingOrder) => boolean;
  onChoose: (pickingOrderId: number) => void;
}

export const OrderTable = ({
  orders,
  noStock = false,
  loading = false,
  doneCountOf = pickedCountOf,
  totalCountOf = itemCountOf,
  nameOf = openLabelOf,
  toLabel = t.orders.columns.to,
  toOf = arrivalOf,
  progressLabelOf,
  noteOf,
  groupsOf = groupsByDue,
  groupCountOf = t.orders.groupCount,
  isActive,
  onChoose,
}: OrderTableProps) => {
  const groups = groupsOf(orders);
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
          const firstNo = firstNoOf.get(group.key) ?? 1;
          return (
            <tbody key={group.key}>
              <tr className="pick-table__group">
                <th scope="rowgroup" colSpan={4}>
                  <span className="pick-table__group-head">
                    <span>{group.title}</span>
                    <span className="pick-table__group-meta">
                      {group.span === null ? null : <span>{group.span}</span>}
                      <span>{groupCountOf(group.orders.length)}</span>
                    </span>
                  </span>
                </th>
              </tr>
              {group.orders.map((order, index) => {
                const contents = contentsOf(order);
                const doneCount = doneCountOf(order);
                const totalCount = totalCountOf(order);
                return (
                  <tr
                    key={order.pickingOrderId}
                    className="pick-table__row-open"
                    data-active={isActive?.(order) === true ? true : undefined}
                    onClick={() => {
                      onChoose(order.pickingOrderId);
                    }}
                  >
                    <td className="pick-table__no">{firstNo + index}</td>
                    <td className="pick-table__item">
                      <button type="button" className="pick-table__open" aria-label={nameOf(order)}>
                        <span className="pick-table__lead">
                          <span className="pick-table__product">{leadNameOf(order)}</span>
                          {contents === null ? null : <small>{contents}</small>}
                          {noteOf?.(order)}
                        </span>
                      </button>
                    </td>
                    <td className="pick-table__to">
                      <span className="pick-table__destination">{toOf(order)}</span>
                      {doneCount === undefined || totalCount === 0 ? null : (
                        <ProgressBar
                          done={doneCount}
                          total={totalCount}
                          label={progressLabelOf?.(doneCount, totalCount)}
                        />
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
