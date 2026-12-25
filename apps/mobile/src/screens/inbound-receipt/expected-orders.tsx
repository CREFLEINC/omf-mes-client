import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { useBackStep } from '../../patterns/back-step';
import { Button } from '../../patterns/button';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { ListLoading } from '../../patterns/list-loading';
import { useListScroll } from '../../patterns/list-scroll';
import { useLoadFailure } from '../../patterns/load-failure';
import { uomLabelOf, useItemCodes, useItemLabels, useUomCodes } from '../../patterns/masters';
import { plantToday } from '../../patterns/plant-time';
import { referenceLabel } from '../../patterns/reference';
import { rowNumberStyle } from '../../patterns/row-number';
import { TaskHeader } from '../../patterns/task-header';
import {
  remainingItemsOf,
  shortDueOf,
  supplierOrdersOf,
  warehouseCodesOf,
  type ExpectedOrder,
} from './expected';
import { qtyNumber } from './lot-format';
import { useExpectedOrder, useExpectedOrders } from './queries';
import '../../patterns/list-box.css';
import '../../patterns/list-title.css';
import '../../patterns/pda-table.css';

const t = messages.inboundReceipt.expected;
const retryLabel = messages.inboundReceipt.tally.retry;

type OrderQuery = ReturnType<typeof useExpectedOrders>;

const OrderTable = ({
  orders,
  showsDue,
  onOpen,
}: {
  orders: readonly ExpectedOrder[];
  showsDue: boolean;
  onOpen: (order: ExpectedOrder) => void;
}) => (
  <div className="list-box">
    <table className="pda-table" style={rowNumberStyle(orders.length)}>
      <colgroup>
        <col className="pda-table__col-no" />
        <col />
        {showsDue ? <col className="receive-expected__col-due" /> : null}
        <col className="receive-expected__col-count" />
        <col className="receive-expected__col-qty" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col" className="pda-table__no">
            {t.columns.no}
          </th>
          <th scope="col">{t.columns.purchaseOrderNo}</th>
          {showsDue ? <th scope="col">{t.columns.due}</th> : null}
          <th scope="col" className="pda-table__num">
            {t.columns.itemCount}
          </th>
          <th scope="col" className="pda-table__num">
            {t.columns.remaining}
          </th>
        </tr>
      </thead>
      {supplierOrdersOf(orders).map((group) => (
        <tbody key={group.supplierId}>
          <tr className="receive-tally__group">
            <th scope="colgroup" colSpan={showsDue ? 5 : 4}>
              {group.supplierName}
            </th>
          </tr>
          {group.rows.map(({ no, order }) => (
            <tr
              key={order.purchaseOrderId}
              data-open="true"
              onClick={() => {
                onOpen(order);
              }}
            >
              <td className="pda-table__no">{no}</td>
              <td>
                <button
                  type="button"
                  className="pda-table__open"
                  aria-label={t.open(order.supplierName, order.purchaseOrderNo)}
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpen(order);
                  }}
                >
                  <FitName
                    className="pda-table__code"
                    text={order.purchaseOrderNo}
                    min={10}
                    lines={1}
                    plain
                  />
                </button>
              </td>
              {showsDue ? <td>{shortDueOf(order.expectedReceiptDate)}</td> : null}
              <td className="pda-table__num">{order.openLineCount}</td>
              <td className="pda-table__num">
                {order.remainingQtyTotal === null ? (
                  <span className="pda-table__muted">{t.mixedUom}</span>
                ) : (
                  <>
                    {qtyNumber(order.remainingQtyTotal)}
                    <small>{order.uomCode}</small>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  </div>
);

const OrderPart = ({
  title,
  query,
  empty,
  showsDue,
  onOpen,
}: {
  title: string;
  query: OrderQuery;
  empty: string | null;
  showsDue: boolean;
  onOpen: (order: ExpectedOrder) => void;
}) => {
  const list = query.data;

  if (list === undefined || (list.items.length === 0 && empty === null)) return null;

  return (
    <section className="receive-expected__part" aria-label={title}>
      <h2 className="list-title">
        {title}
        <span className="list-title__count">{list.total}</span>
      </h2>
      {list.items.length === 0 ? (
        <p className="receive-tally__empty">{empty}</p>
      ) : (
        <OrderTable orders={list.items} showsDue={showsDue} onOpen={onOpen} />
      )}
      {query.hasNextPage ? (
        <Button
          variant="outlined"
          className="receive-expected__more"
          loading={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {t.more(list.items.length, list.total)}
        </Button>
      ) : null}
    </section>
  );
};

const OrderItems = ({ order }: { order: ExpectedOrder }) => {
  const failureText = useLoadFailure();
  const detail = useExpectedOrder(order.purchaseOrderId);
  const lines = detail.data?.lines ?? [];
  const items = remainingItemsOf(lines);
  const itemIds = items.map((item) => item.itemId);
  const labels = useItemLabels(itemIds);
  const itemCode = useItemCodes(itemIds);
  const uoms = useUomCodes(true);
  const warehouses = warehouseCodesOf(lines);

  return (
    <>
      <TaskHeader
        fields={[
          { label: t.head.purchaseOrderNo, value: order.purchaseOrderNo, strong: true },
          { label: t.head.supplier, value: order.supplierName, caption: true },
          { label: t.head.due, value: order.expectedReceiptDate ?? '' },
          ...(warehouses.length === 0
            ? []
            : [{ label: t.head.warehouse, value: warehouses.join(', ') }]),
        ]}
      />
      <section className="receive-expected__part" aria-label={t.items}>
        <h2 className="list-title">
          {t.items}
          {items.length === 0 ? null : <span className="list-title__count">{items.length}</span>}
        </h2>
        {detail.isPending ? <ListLoading label={t.itemsLoading} /> : null}
        {detail.isError ? (
          <FailureBanner variant="error" title={failureText(detail.error, t.itemsLoadFailed)}>
            <Button variant="outlined" size="lg" onClick={() => void detail.refetch()}>
              {retryLabel}
            </Button>
          </FailureBanner>
        ) : null}
        {detail.isSuccess && items.length === 0 ? (
          <AlertBanner variant="info" title={t.noneLeft} />
        ) : null}
        {items.length === 0 ? null : (
          <div className="list-box">
            <table className="pda-table" style={rowNumberStyle(items.length)}>
              <colgroup>
                <col className="pda-table__col-no" />
                <col />
                <col className="receive-expected__col-qty" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="pda-table__no">
                    {t.columns.no}
                  </th>
                  <th scope="col">{t.columns.item}</th>
                  <th scope="col" className="pda-table__num">
                    {t.columns.remaining}
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => (
                  <tr key={`${String(item.itemId)}/${String(item.uomId)}`}>
                    <td className="pda-table__no">{index + 1}</td>
                    <td className="receive-expected__item">
                      <FitName
                        className="pda-table__code receive-expected__code"
                        text={referenceLabel(itemCode(item.itemId))}
                        min={9}
                        lines={1}
                        whole
                        plain
                      />
                      <FitName
                        className="receive-expected__name"
                        text={labels.get(item.itemId)?.itemName ?? ''}
                        min={7}
                        lines={1}
                        whole
                      />
                    </td>
                    <td className="pda-table__num">
                      {qtyNumber(item.remainingQty)}
                      <small>{uomLabelOf(uoms.data, item.uomId)}</small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
};

export const ExpectedOrders = ({ plantId }: { plantId: number }) => {
  const failureText = useLoadFailure();
  const today = plantToday();
  const dueToday = useExpectedOrders(plantId, 'today', today);
  const overdue = useExpectedOrders(plantId, 'overdue', today);
  const [opened, setOpened] = useState<ExpectedOrder | null>(null);
  const { anchor, keep } = useListScroll<HTMLDivElement>(opened !== null);
  const error = dueToday.error ?? overdue.error;

  useBackStep(opened !== null, () => {
    setOpened(null);
  });

  const open = (order: ExpectedOrder): void => {
    keep();
    setOpened(order);
  };

  return (
    <div ref={anchor} className="receive-expected">
      {opened !== null ? (
        <OrderItems order={opened} />
      ) : (
        <>
          {error === null ? null : (
            <FailureBanner variant="error" title={failureText(error, t.loadFailed)}>
              <Button
                variant="outlined"
                size="lg"
                onClick={() => {
                  void dueToday.refetch();
                  void overdue.refetch();
                }}
              >
                {retryLabel}
              </Button>
            </FailureBanner>
          )}
          {dueToday.isPending || overdue.isPending ? (
            <ListLoading label={t.loading} />
          ) : (
            <>
              <OrderPart
                title={t.today}
                query={dueToday}
                empty={t.noneToday}
                showsDue={false}
                onOpen={open}
              />
              <OrderPart title={t.overdue} query={overdue} empty={null} showsDue onOpen={open} />
            </>
          )}
        </>
      )}
    </div>
  );
};
