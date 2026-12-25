import { AlertBanner, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';

import { Button } from '../../patterns/button';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { useLoadFailure } from '../../patterns/load-failure';
import { masterName } from '../../patterns/master-name';
import { ScanZone } from '../../patterns/scan-zone';
import type { ScanField } from '../../patterns/use-scan-field';
import { splitOrders, type WorkOrder } from './model';
import '../../patterns/list-box.css';

const t = messages.materialInput.list;

export interface ListNotice {
  variant: 'info' | 'error';
  title: string;
}

export interface OrderListProps {
  orders: UseQueryResult<WorkOrder[]>;
  equipmentField: ScanField;
  equipmentId: number | null;
  notice: ListNotice | null;
  onShowAll: () => void;
  onOpen: (order: WorkOrder) => void;
}

export const equipmentNameOf = (order: WorkOrder): string =>
  masterName(
    { nameVi: order.plannedEquipmentNameVi },
    order.plannedEquipmentName ?? order.plannedEquipmentCode ?? '',
  );

export const OrderList = ({
  orders,
  equipmentField,
  equipmentId,
  notice,
  onShowAll,
  onOpen,
}: OrderListProps) => {
  const failureText = useLoadFailure();
  const [openNotStarted, setOpenNotStarted] = useState(false);

  const all = orders.data ?? [];
  const shown =
    equipmentId === null ? all : all.filter((order) => order.plannedEquipmentId === equipmentId);
  const { started, notStarted } = splitOrders(shown);

  return (
    <section className="minput__section" aria-label={t.heading}>
      <ScanZone field={equipmentField} label={t.scan} prompt={t.scanSub} />
      {notice === null ? null : (
        <AlertBanner variant={notice.variant} title={notice.title}>
          {equipmentId === null ? null : (
            <Button variant="outlined" size="lg" onClick={onShowAll}>
              {t.showAll}
            </Button>
          )}
        </AlertBanner>
      )}

      <h2 className="minput__title">
        {t.heading}
        {started.length === 0 ? null : <span className="minput__count">{started.length}</span>}
      </h2>
      {orders.isPending ? <p role="status">{t.loading}</p> : null}
      {orders.isError ? (
        <FailureBanner variant="error" title={failureText(orders.error, t.loadFailed)} />
      ) : null}
      {orders.isSuccess && started.length === 0 ? (
        <AlertBanner variant="info" title={t.none} />
      ) : null}

      {started.length === 0 ? null : <OrderTable orders={started} onOpen={onOpen} />}
      {notStarted.length === 0 ? null : (
        <button
          type="button"
          className="minput-table__fold"
          aria-expanded={openNotStarted}
          onClick={() => {
            setOpenNotStarted((open) => !open);
          }}
        >
          <Icon name={openNotStarted ? 'expand_less' : 'expand_more'} size={20} />
          {t.notStarted(notStarted.length)}
        </button>
      )}
      {openNotStarted && notStarted.length > 0 ? <OrderTable orders={notStarted} /> : null}
    </section>
  );
};

const OrderTable = ({
  orders,
  onOpen,
}: {
  orders: readonly WorkOrder[];
  onOpen?: (order: WorkOrder) => void;
}) => (
  <div className="list-box">
    <table className="minput-table minput-table--orders">
      <colgroup>
        <col className="minput-table__col-place" />
        <col className="minput-table__col-product" />
        <col />
      </colgroup>
      <thead>
        <tr>
          <th scope="col">{t.columns.place}</th>
          <th scope="col">{t.columns.product}</th>
          <th scope="col">{t.columns.workOrder}</th>
        </tr>
      </thead>
      <tbody>
        {orders.map((order) => (
          <tr
            key={order.workOrderId}
            className="minput-table__order"
            data-state={onOpen === undefined ? 'notStarted' : undefined}
            onClick={() => {
              onOpen?.(order);
            }}
          >
            <td>{equipmentNameOf(order)}</td>
            <td>{order.itemCode ?? ''}</td>
            <td>
              {onOpen === undefined ? (
                <WorkOrderNo order={order} />
              ) : (
                <button
                  type="button"
                  className="minput-table__open"
                  aria-label={t.open(order.workOrderNo)}
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpen(order);
                  }}
                >
                  <WorkOrderNo order={order} />
                </button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const WorkOrderNo = ({ order }: { order: WorkOrder }) => (
  <FitName className="minput-table__wo" text={order.workOrderNo} min={11} lines={1} whole plain />
);
