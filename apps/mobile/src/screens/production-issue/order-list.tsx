import { requestNoOf } from '@omf-mes/api-client';
import { AlertBanner, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';

import { Button } from '../../patterns/button';
import { ChoiceRow } from '../../patterns/choice-row';
import { EmptyList, RefreshBar } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { LoadingRows } from '../../patterns/list-loading';
import { useLoadFailure } from '../../patterns/load-failure';
import { masterName } from '../../patterns/master-name';
import {
  groupOrdersByPlan,
  groupOrdersByWarehouse,
  planHeadOf,
  type ListScope,
  type PickingOrder,
} from './model';
import '../../patterns/filter-box.css';
import '../../patterns/list-box.css';

const t = messages.productionIssue.list;

const ALL_WAREHOUSES = 'all';

export interface OrderListProps {
  scope: ListScope;
  orders: UseQueryResult<PickingOrder[]>;
  nameOf: (warehouseId: number) => string | undefined;
  chosenWarehouseId: number | null;
  onChooseWarehouse: (warehouseId: number | null) => void;
  onOpen: (pickingOrderId: number) => void;
  onCancelIssue: () => void;
}

export const OrderList = ({
  scope,
  orders,
  nameOf,
  chosenWarehouseId,
  onChooseWarehouse,
  onOpen,
  onCancelIssue,
}: OrderListProps) => {
  const failureText = useLoadFailure();
  const [openNoStock, setOpenNoStock] = useState<ReadonlySet<number>>(new Set());

  if (scope.kind === 'notProduction') {
    return (
      <section className="pissue__section">
        <AlertBanner variant="info" title={t.notProductionTitle}>
          {t.notProductionBody(scope.warehouseName)}
        </AlertBanner>
      </section>
    );
  }

  const all = orders.data ?? [];
  const workable = all.filter((each) => each.stockAvailable).length;
  const groups = groupOrdersByWarehouse(all, nameOf);
  const workableOf = (group: { orders: PickingOrder[] }): number =>
    group.orders.filter((each) => each.stockAvailable).length;
  const shown =
    scope.kind === 'all' && chosenWarehouseId !== null
      ? groups.filter((group) => group.warehouseId === chosenWarehouseId)
      : groups;

  const loading =
    orders.isPending ||
    scope.kind === 'loading' ||
    (orders.isSuccess && orders.isFetching && shown.length === 0);

  return (
    <>
      <section className="pissue__section" aria-label={t.heading}>
        <div className="pissue__title-row filter-box">
          <h2 className="pissue__title">
            {t.heading}
            {workable === 0 ? null : <span className="pissue__count">{workable}</span>}
          </h2>
          <Button variant="outlined" size="md" onClick={onCancelIssue}>
            {messages.materialPicking.issueCancel.open}
          </Button>
        </div>
        {scope.kind === 'all' && orders.isSuccess ? (
          <div className="filter-box">
            <ChoiceRow
              label={t.chooseWarehouse}
              options={[
                { value: ALL_WAREHOUSES, label: t.all(workable) },
                ...groups.map((group) => ({
                  value: String(group.warehouseId),
                  label: t.warehouseChip(group.warehouseName, workableOf(group)),
                })),
              ]}
              value={chosenWarehouseId === null ? ALL_WAREHOUSES : String(chosenWarehouseId)}
              onChange={(value) => {
                onChooseWarehouse(value === ALL_WAREHOUSES ? null : Number(value));
              }}
            />
          </div>
        ) : null}

        {loading ? <OrderTable orders={[]} loading onOpen={onOpen} /> : null}
        {orders.isError ? (
          <FailureBanner variant="error" title={failureText(orders.error, t.loadFailed)} />
        ) : null}
        {!loading && orders.isSuccess && shown.length === 0 ? <EmptyList text={t.none} /> : null}
        {orders.isSuccess && shown.length > 0 && shown.every((group) => workableOf(group) === 0) ? (
          <EmptyList text={t.noneWorkable} />
        ) : null}

        {shown.map((group) => (
          <div key={group.warehouseId} className="pissue__group">
            {scope.kind === 'all' ? (
              <h3 className="pissue__group-name">{group.warehouseName}</h3>
            ) : null}
            <GroupOrders
              orders={group.orders}
              open={openNoStock.has(group.warehouseId)}
              onToggle={() => {
                setOpenNoStock((before) => {
                  const next = new Set(before);
                  if (next.has(group.warehouseId)) next.delete(group.warehouseId);
                  else next.add(group.warehouseId);
                  return next;
                });
              }}
              onOpen={onOpen}
            />
          </div>
        ))}
      </section>
      {orders.isSuccess && shown.every((group) => workableOf(group) === 0) ? (
        <RefreshBar
          refreshing={orders.isFetching}
          onRefresh={() => {
            void orders.refetch();
          }}
        />
      ) : null}
    </>
  );
};

const GroupOrders = ({
  orders,
  open,
  onToggle,
  onOpen,
}: {
  orders: PickingOrder[];
  open: boolean;
  onToggle: () => void;
  onOpen: (pickingOrderId: number) => void;
}) => {
  const workable = orders.filter((each) => each.stockAvailable);
  const noStock = orders.filter((each) => !each.stockAvailable);
  return (
    <>
      {workable.length > 0 ? <OrderTable orders={workable} onOpen={onOpen} /> : null}
      {noStock.length > 0 ? (
        <button
          type="button"
          className="pissue-table__fold"
          aria-expanded={open}
          onClick={onToggle}
        >
          <Icon name={open ? 'expand_less' : 'expand_more'} size={20} />
          {t.noStockToggle(noStock.length, open)}
        </button>
      ) : null}
      {open && noStock.length > 0 ? <OrderTable orders={noStock} onOpen={onOpen} /> : null}
    </>
  );
};

const OrderTable = ({
  orders,
  loading = false,
  onOpen,
}: {
  orders: PickingOrder[];
  loading?: boolean;
  onOpen: (pickingOrderId: number) => void;
}) => (
  <div className="list-box">
    <table className="pissue-table pissue-table--orders">
      <colgroup>
        <col className="pissue-table__col-line" />
        <col className="pissue-table__col-product" />
        <col />
      </colgroup>
      <thead>
        <tr>
          <th scope="col">{t.columns.line}</th>
          <th scope="col">{t.columns.product}</th>
          <th scope="col">{t.columns.workOrder}</th>
        </tr>
      </thead>
      {loading ? <LoadingRows label={t.loading} columns={3} /> : null}
      {groupOrdersByPlan(orders).map((group) => {
        const head = planHeadOf(group);
        return (
          <tbody key={group.key}>
            <tr className="pissue-table__plan">
              <th scope="rowgroup" colSpan={3}>
                <span className="pissue-table__plan-head">
                  <span>{head.title}</span>
                  <span className="pissue-table__plan-meta">
                    {head.span === null ? null : <span>{head.span}</span>}
                    <span>{t.planCount(group.orders.length)}</span>
                  </span>
                </span>
              </th>
            </tr>
            {group.orders.map((order) => (
              <OrderRow key={order.pickingOrderId} order={order} onOpen={onOpen} />
            ))}
          </tbody>
        );
      })}
    </table>
  </div>
);

const OrderRow = ({
  order,
  onOpen,
}: {
  order: PickingOrder;
  onOpen: (pickingOrderId: number) => void;
}) => {
  const picking = (order.pickedLotCount ?? 0) > 0;
  const line = order.productionLine;
  return (
    <tr
      className="pissue-table__order"
      data-state={order.stockAvailable ? undefined : 'noStock'}
      data-picked={picking ? 'true' : undefined}
      onClick={() => {
        onOpen(order.pickingOrderId);
      }}
    >
      <td className="pissue-table__line">
        <span className="pissue-table__line-cell">
          <span className="pissue-table__line-name">
            {line === null ? '' : masterName({ nameVi: line.nameVi }, line.lineName)}
          </span>
          {order.additional === true ? (
            <span className="pissue-table__additional">{t.additional}</span>
          ) : null}
        </span>
        {picking ? <span className="pissue-table__hidden">{t.picking}</span> : null}
      </td>
      <td>{order.workOrderItem?.itemCode ?? ''}</td>
      <td className="pissue-table__name">
        <button
          type="button"
          className="pissue-table__open"
          aria-label={t.open(requestNoOf(order), order.workOrderNo ?? '')}
          onClick={(event) => {
            event.stopPropagation();
            onOpen(order.pickingOrderId);
          }}
        >
          <FitName
            className="pissue-table__wo"
            text={order.workOrderNo ?? requestNoOf(order)}
            min={11}
            lines={1}
            whole
            plain
          />
        </button>
      </td>
    </tr>
  );
};
