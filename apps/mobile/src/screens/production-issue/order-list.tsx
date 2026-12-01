import { AlertBanner, Chip } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';

import { Button } from '../../patterns/button';
import { Card } from '../../patterns/card';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { groupOrdersByWarehouse, type ListScope, type PickingOrder } from './model';

const t = messages.productionIssue.list;

export interface OrderListProps {
  scope: ListScope;
  orders: UseQueryResult<PickingOrder[]>;
  nameOf: (warehouseId: number) => string | undefined;
  /** 연결 없는 기기에서 고른 창고 — null 이면 전체. */
  chosenWarehouseId: number | null;
  onChooseWarehouse: (warehouseId: number | null) => void;
  onOpen: (pickingOrderId: number) => void;
}

/**
 * 지시서 고르기(FR-020a) — 기기 창고 연결을 따른다. 생산 창고가 연결된 기기는 그 창고 지시서만, 연결이 없으면 창고별로
 * 묶고 맨 위에 창고 고르기(고른 창고는 이 기기에 기억), 자재창고가 연결된 기기는 안내만.
 */
export const OrderList = ({
  scope,
  orders,
  nameOf,
  chosenWarehouseId,
  onChooseWarehouse,
  onOpen,
}: OrderListProps) => {
  const failureText = useLoadFailure();

  if (scope.kind === 'materialDevice') {
    return (
      <section className="pissue__section">
        <AlertBanner variant="info" title={t.materialDeviceTitle}>
          {t.materialDeviceBody}
        </AlertBanner>
      </section>
    );
  }

  const all = orders.data ?? [];
  const groups = groupOrdersByWarehouse(all, nameOf);
  const shown =
    scope.kind === 'all' && chosenWarehouseId !== null
      ? groups.filter((group) => group.warehouseId === chosenWarehouseId)
      : groups;

  return (
    <section className="pissue__section" aria-label={t.heading}>
      {scope.kind === 'device' ? (
        <p className="pissue__note">{t.deviceWarehouse(scope.warehouseName, all.length)}</p>
      ) : null}
      {scope.kind === 'all' && orders.isSuccess ? (
        <>
          <div className="pissue__chips" role="group" aria-label={t.chooseWarehouse}>
            <Button
              variant="outlined"
              size="lg"
              aria-pressed={chosenWarehouseId === null}
              className={chosenWarehouseId === null ? 'pissue__chip is-on' : 'pissue__chip'}
              onClick={() => {
                onChooseWarehouse(null);
              }}
            >
              {t.all(all.length)}
            </Button>
            {groups.map((group) => (
              <Button
                key={group.warehouseId}
                variant="outlined"
                size="lg"
                aria-pressed={chosenWarehouseId === group.warehouseId}
                className={
                  chosenWarehouseId === group.warehouseId ? 'pissue__chip is-on' : 'pissue__chip'
                }
                onClick={() => {
                  onChooseWarehouse(group.warehouseId);
                }}
              >
                {t.warehouseChip(group.warehouseName, group.orders.length)}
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
          {group.orders.map((order) => (
            <OrderCard key={order.pickingOrderId} order={order} onOpen={onOpen} />
          ))}
        </div>
      ))}
    </section>
  );
};

const OrderCard = ({
  order,
  onOpen,
}: {
  order: PickingOrder;
  onOpen: (pickingOrderId: number) => void;
}) => {
  const facts = [
    order.workOrderNo ?? null,
    order.itemCount === undefined ? null : t.items(order.itemCount),
    order.issueWorkDate === undefined || order.issueWorkDate === null
      ? null
      : t.workDate(order.issueWorkDate),
  ].filter((each): each is string => each !== null);

  return (
    <Card
      bordered
      interactive
      onClick={() => {
        onOpen(order.pickingOrderId);
      }}
    >
      <Card.Body className="card-body pissue__order">
        <span className="pissue__order-head">
          <strong>{order.pickingOrderNo}</strong>
          {order.pickedLotCount === undefined ? null : order.pickedLotCount > 0 ? (
            <Chip status="warning">{t.picking(order.pickedLotCount)}</Chip>
          ) : (
            <Chip>{t.unpicked}</Chip>
          )}
        </span>
        {facts.length === 0 ? null : <span className="pissue__muted">{facts.join(' · ')}</span>}
      </Card.Body>
    </Card>
  );
};
