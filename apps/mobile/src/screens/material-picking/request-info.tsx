import { demandLines } from '@omf-mes/api-client';
import { Dialog, Icon } from '@crefle/web-ui';
import { masterName, messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { Button } from '../../patterns/button';
import { toPlantParts } from '../../patterns/plant-time';
import { planHeadOf } from '../production-issue/model';
import { destinationOf, NOT_SET, productsOf } from './order-groups';
import type { PickingOrder } from './picking';
import './request-info.css';

const t = messages.materialPicking;

const whenOf = (value: string | null | undefined): string | null => {
  const parts = toPlantParts(value);

  return parts === null
    ? null
    : `${planHeadOf({ day: parts.date, shift: null }).title} ${parts.time}`;
};

const lineNamesOf = (order: PickingOrder): string[] => {
  const lines = order.productionLine ? [order.productionLine] : demandLines(order.demandWorkOrders);

  return lines.map((line) => masterName(line, line.lineName));
};

const workOrderNosOf = (order: PickingOrder): string[] => {
  const demanded = (order.demandWorkOrders ?? []).map((each) => each.workOrderNo);

  return demanded.length > 0 ? demanded : order.workOrderNo ? [order.workOrderNo] : [];
};

const summaryOf = (order: PickingOrder): { title: string; detail: string } => {
  const [product, ...others] = productsOf(order);
  const lines = lineNamesOf(order).join(', ');
  const requiredAt = whenOf(order.requiredAt);
  const until = requiredAt === null ? '' : t.request.until(requiredAt);
  const requestNo = order.issueRequestNo ?? order.pickingOrderNo;
  const detailOf = (parts: readonly string[]) => parts.filter((part) => part !== '').join(', ');

  if (product === undefined) {
    const destination = destinationOf(order, t.orders.toWorkOrder);

    return destination === NOT_SET
      ? { title: requestNo, detail: until }
      : { title: t.orders.destination(destination), detail: detailOf([requestNo, until]) };
  }

  return {
    title: [
      product.itemCode,
      product.name,
      others.length > 0 ? t.orders.moreItems(others.length) : '',
    ].join(' '),
    detail: detailOf([lines, until]) || requestNo,
  };
};

interface RequestInfoProps {
  order: PickingOrder;
  done: number;
  total: number;
  onClosed: () => void;
}

export const RequestInfo = ({ order, done, total, onClosed }: RequestInfoProps) => {
  const [open, setOpen] = useState(false);
  const { title, detail } = summaryOf(order);
  const close = () => {
    setOpen(false);
    onClosed();
  };
  const facts: [string, readonly string[]][] = [
    [t.request.no, [order.issueRequestNo ?? order.pickingOrderNo]],
    [t.request.products, productsOf(order).map(({ itemCode, name }) => `${itemCode} ${name}`)],
    [t.request.workOrders, workOrderNosOf(order)],
    [t.request.lines, lineNamesOf(order)],
    [t.request.warehouse, order.toWarehouse ? [order.toWarehouse.warehouseCode] : []],
    [t.request.requiredAt, [whenOf(order.requiredAt)].filter((when) => when !== null)],
    [t.request.requestedAt, [whenOf(order.requestedAt)].filter((when) => when !== null)],
    [t.request.materials, [t.request.progress(total, done)]],
  ];

  return (
    <>
      <button
        type="button"
        className="request-info"
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
        }}
      >
        <span className="request-info__summary">
          <strong>{title}</strong>
          {detail === '' ? null : <span>{detail}</span>}
        </span>
        <Icon name="chevron_right" size={20} />
      </button>
      {open ? (
        <Dialog
          open
          onClose={close}
          title={t.request.title}
          size="sm"
          className="confirm-dialog"
          showCloseButton={false}
          footer={
            <Button variant="outlined" size="lg" className="confirm-dialog__action" onClick={close}>
              {t.request.close}
            </Button>
          }
        >
          <dl className="request-info__facts">
            {facts
              .filter(([, values]) => values.length > 0)
              .map(([label, values]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    {values.map((value) => (
                      <span key={value}>{value}</span>
                    ))}
                  </dd>
                </div>
              ))}
          </dl>
        </Dialog>
      ) : null}
    </>
  );
};
