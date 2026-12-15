import { AlertBanner, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';

import { Button } from '../../patterns/button';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { useLoadFailure } from '../../patterns/load-failure';
import { rowNumberStyle } from '../../patterns/row-number';
import { groupOrdersByWarehouse, issueDayText, type ListScope, type PickingOrder } from './model';

const t = messages.productionIssue.list;

export interface OrderListProps {
  scope: ListScope;
  orders: UseQueryResult<PickingOrder[]>;
  nameOf: (warehouseId: number) => string | undefined;
  chosenWarehouseId: number | null;
  onChooseWarehouse: (warehouseId: number | null) => void;
  onOpen: (pickingOrderId: number) => void;
}

export const OrderList = ({
  scope,
  orders,
  nameOf,
  chosenWarehouseId,
  onChooseWarehouse,
  onOpen,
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

  return (
    <section className="pissue__section" aria-label={t.heading}>
      <h2 className="pissue__title">
        {t.heading}
        {workable === 0 ? null : <span className="pissue__count">{workable}</span>}
      </h2>
      {scope.kind === 'all' && orders.isSuccess ? (
        <>
          <div className="pissue__chips" role="group" aria-label={t.chooseWarehouse}>
            <Button
              variant={chosenWarehouseId === null ? 'filled' : 'outlined'}
              size="lg"
              aria-pressed={chosenWarehouseId === null}
              onClick={() => {
                onChooseWarehouse(null);
              }}
            >
              {t.all(workable)}
            </Button>
            {groups.map((group) => (
              <Button
                key={group.warehouseId}
                variant={chosenWarehouseId === group.warehouseId ? 'filled' : 'outlined'}
                size="lg"
                aria-pressed={chosenWarehouseId === group.warehouseId}
                onClick={() => {
                  onChooseWarehouse(group.warehouseId);
                }}
              >
                {t.warehouseChip(group.warehouseName, workableOf(group))}
              </Button>
            ))}
          </div>
          <p className="pissue__note">{t.noDeviceWarehouse}</p>
        </>
      ) : null}

      {orders.isPending || scope.kind === 'loading' ? <p role="status">{t.loading}</p> : null}
      {orders.isError ? (
        <FailureBanner variant="error" title={failureText(orders.error, t.loadFailed)} />
      ) : null}
      {orders.isSuccess && shown.length === 0 ? (
        <AlertBanner variant="info" title={t.none} />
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
      {open && noStock.length > 0 ? (
        <OrderTable orders={noStock} firstNo={workable.length + 1} onOpen={onOpen} />
      ) : null}
    </>
  );
};

const OrderTable = ({
  orders,
  firstNo = 1,
  onOpen,
}: {
  orders: PickingOrder[];
  firstNo?: number;
  onOpen: (pickingOrderId: number) => void;
}) => (
  <div className="pissue-table__box">
    <table className="pissue-table" style={rowNumberStyle(firstNo + orders.length - 1)}>
      <colgroup>
        <col className="pissue-table__col-no" />
        <col />
        <col className="pissue-table__col-date" />
        <col className="pissue-table__col-count" />
        <col className="pissue-table__col-picked" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col" className="pissue-table__mark">
            {t.columns.no}
          </th>
          <th scope="col">{t.columns.workOrder}</th>
          <th scope="col" className="pissue-table__mark">
            {t.columns.issueDate}
          </th>
          <th scope="col" className="pissue-table__num">
            {t.columns.items}
          </th>
          <th scope="col" className="pissue-table__num">
            {t.columns.picked}
          </th>
        </tr>
      </thead>
      <tbody>
        {orders.map((order, index) => (
          <tr
            key={order.pickingOrderId}
            className="pissue-table__order"
            data-state={order.stockAvailable ? undefined : 'noStock'}
            onClick={() => {
              onOpen(order.pickingOrderId);
            }}
          >
            <td className="pissue-table__mark">{firstNo + index}</td>
            <td className="pissue-table__name">
              <button
                type="button"
                className="pissue-table__open"
                aria-label={t.open(order.pickingOrderNo, order.workOrderNo ?? '')}
                onClick={(event) => {
                  event.stopPropagation();
                  onOpen(order.pickingOrderId);
                }}
              >
                <FitName
                  className="pissue-table__wo"
                  text={order.workOrderNo ?? order.pickingOrderNo}
                  min={11}
                  lines={1}
                  whole
                  plain
                />
              </button>
            </td>
            <td className="pissue-table__mark">{issueDayText(order.issueWorkDate)}</td>
            <td className="pissue-table__num">{order.itemCount ?? ''}</td>
            <td className="pissue-table__num pissue-table__go">
              <span>{order.stockAvailable ? (order.pickedLotCount ?? 0) : t.noStock}</span>
              <Icon name="chevron_right" size={20} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
