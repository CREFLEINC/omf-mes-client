import type { ReactNode } from 'react';
import { messages } from '@omf-mes/i18n';
import { ItemSpecEntry } from '../../../patterns/item-spec';
import { warehouseText } from '../../work-order/in-process-warehouse';
import type { ProductionOrderFact } from '../types';
import { displayErpOrderNo } from '../types';
import { formatQty } from './process-model';

const t = messages.erpWorkOrderFlow;
const tp = t.process;
interface WorkOrderOverviewProps {
  order: ProductionOrderFact;
  item?: { itemCode: string; itemName: string };
  unitLabel: string;
  numberControl?: ReactNode;
  identityOnly?: boolean;
}

export const receiptWarehouseLabel = (order: ProductionOrderFact): string =>
  order.inProcessWarehouse
    ? warehouseText(order.inProcessWarehouse)
    : order.erpStorageLocationCode
      ? order.erpStorageWarehouse
        ? warehouseText(order.erpStorageWarehouse)
        : t.internalOrder.warehouseUnlinked(order.erpStorageLocationCode)
      : t.internalOrder.unassigned;

export const WorkOrderOverview = ({
  order,
  item,
  unitLabel,
  numberControl,
  identityOnly = false,
}: WorkOrderOverviewProps) => (
  <div className="erp-wo-overview-container">
    <div
      className={`erp-wo-summary erp-wo-order-overview${identityOnly ? ' is-identity-only' : ''}`}
    >
      <section
        className="erp-wo-overview-order"
        aria-label={order.isMesInternal ? t.internalOrder.orderInfo : t.internalOrder.erpOrderInfo}
      >
        <dl>
          <div className="is-order">
            <dt>{tp.orderNumber}</dt>
            <dd>{numberControl ?? displayErpOrderNo(order)}</dd>
          </div>
          {identityOnly && order.dueDate && (
            <div>
              <dt>{tp.summary.dueDate}</dt>
              <dd>
                <time className="nowrap-cell mes-order-date" dateTime={order.dueDate}>
                  {order.dueDate}
                </time>
              </dd>
            </div>
          )}
          {!order.isMesInternal &&
            order.erpOrderNo &&
            order.erpOrderNo !== order.productionOrderNo && (
              <div className="is-erp-order">
                <dt>{tp.summary.erpNo}</dt>
                <dd>{order.erpOrderNo ?? t.internalOrder.notLinked}</dd>
              </div>
            )}
        </dl>
      </section>
      <section className="erp-wo-overview-item" aria-label={t.internalOrder.itemInfo}>
        <dl>
          <div className="is-item-code">
            <dt>{t.list.columns.itemCode}</dt>
            <dd>{item?.itemCode ?? '—'}</dd>
          </div>
          <div className="is-item-name">
            <dt>{t.list.columns.itemName}</dt>
            <dd>{item?.itemName ?? '—'}</dd>
          </div>
          <ItemSpecEntry of={{ itemCode: item?.itemCode }} className="is-item-name" />
        </dl>
      </section>
      {!identityOnly && (
        <section className="erp-wo-overview-production" aria-label={t.internalOrder.productionInfo}>
          <dl>
            <div className="is-order-quantity">
              <dt>{tp.summary.orderQty}</dt>
              <dd>{`${formatQty(order.orderQty)} ${unitLabel}`}</dd>
            </div>
            <div>
              <dt>{t.internalOrder.fgWarehouse}</dt>
              <dd>{receiptWarehouseLabel(order)}</dd>
            </div>
            {order.dueDate != null && (
              <div>
                <dt>{tp.summary.dueDate}</dt>
                <dd>
                  <time className="nowrap-cell mes-order-date" dateTime={order.dueDate}>
                    {order.dueDate}
                  </time>
                </dd>
              </div>
            )}
          </dl>
        </section>
      )}
    </div>
  </div>
);
