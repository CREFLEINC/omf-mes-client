import { shortageDay } from '@omf-mes/api-client';
import { Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState } from 'react';

import { useBackStep } from '../../patterns/back-step';
import { Button } from '../../patterns/button';
import { EmptyList } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { ItemFilterButton, ItemSearch } from '../../patterns/item-filter';
import { LoadingRows } from '../../patterns/list-loading';
import { useListScroll } from '../../patterns/list-scroll';
import { useLoadFailure } from '../../patterns/load-failure';
import { matchingItemsOf } from '../../patterns/matching-items';
import { plantToday } from '../../patterns/plant-time';
import { useRevealedRows } from '../../patterns/reveal-rows';
import { StickyListHead } from '../../patterns/sticky-list-head';
import { rowNumberStyle } from '../../patterns/row-number';
import {
  dueRangeOf,
  itemCountsOf,
  remainingItemsOf,
  type ExpectedOrderNo,
  type ExpectedSupplier,
  type RemainingItems,
} from './expected';
import { qtyNumber } from './lot-format';
import { useRemainingItems, useExpectedSuppliers, type ExpectedDue } from './queries';
import '../../patterns/list-box.css';
import '../../patterns/list-title.css';
import '../../patterns/pda-table.css';

const t = messages.inboundReceipt.expected;
const retryLabel = messages.inboundReceipt.tally.retry;

interface OrderPick {
  orders: readonly ExpectedOrderNo[];
  itemCounts: ReadonlyMap<number, number>;
  picked: ExpectedOrderNo | null;
  onPick: (order: ExpectedOrderNo | null) => void;
}

const ORDERS_IN_VIEW = 5;

const OrderTable = ({
  id,
  orders,
  itemCounts,
  picked,
  onPick,
  onScan,
}: OrderPick & { id: string; onScan: (lotNo: string) => void }) => {
  const [term, setTerm] = useState('');
  const wanted = term.trim().toLowerCase();
  const found = orders.filter((order) => order.purchaseOrderNo.toLowerCase().includes(wanted));

  return (
    <div id={id} className="receive-expected__orders-panel">
      {orders.length <= ORDERS_IN_VIEW ? null : (
        <ItemSearch
          label={t.orderSearch}
          placeholder={t.orderSearch}
          autoFocus={false}
          term={term}
          onTerm={setTerm}
          onScan={onScan}
        />
      )}
      {found.length === 0 ? (
        <EmptyList compact text={t.orderNoMatch} />
      ) : (
        <div className="receive-expected__orders-box">
          <table className="receive-expected__orders-table" aria-label={t.head.orders}>
            <thead>
              <tr>
                <th scope="col" className="receive-expected__orders-no">
                  {t.columns.no}
                </th>
                <th scope="col">{t.head.due}</th>
                <th scope="col">{t.head.orders}</th>
                <th scope="col">{t.head.itemCount}</th>
              </tr>
            </thead>
            <tbody>
              {found.map((order, index) => {
                const isPicked = order.purchaseOrderId === picked?.purchaseOrderId;

                return (
                  <tr key={order.purchaseOrderId} data-picked={isPicked || undefined}>
                    <td className="receive-expected__orders-no">{index + 1}</td>
                    <td>{order.due?.slice(2)}</td>
                    <td>
                      <button
                        type="button"
                        className="receive-expected__order"
                        aria-pressed={isPicked}
                        onClick={() => {
                          onPick(isPicked ? null : order);
                        }}
                      >
                        {order.purchaseOrderNo}
                      </button>
                    </td>
                    <td>{itemCounts.get(order.purchaseOrderId)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

const SupplierCard = ({
  supplier,
  warehouses,
  itemCounts,
  picked,
  onPick,
  onScan,
}: {
  supplier: ExpectedSupplier;
  warehouses: readonly string[];
  onScan: (lotNo: string) => void;
} & Omit<OrderPick, 'orders'>) => {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const { orders } = supplier;
  const dues = picked === null ? supplier.dues : picked.due === null ? [] : [picked.due];
  const summary = picked?.purchaseOrderNo ?? t.orderCount(orders.length);

  return (
    <section className="list-box receive-expected__card" aria-label={supplier.supplierName}>
      <p className="receive-expected__head">{supplier.supplierName}</p>
      <dl>
        <div>
          <dt>{t.head.due}</dt>
          <dd>{dueRangeOf(dues).join(' ')}</dd>
        </div>
        {warehouses.length === 0 ? null : (
          <div>
            <dt>{t.head.warehouse}</dt>
            <dd>{warehouses.join(', ')}</dd>
          </div>
        )}
        <div>
          <dt>{t.head.orders}</dt>
          <dd>
            {orders.length <= 1 ? (
              orders[0]?.purchaseOrderNo
            ) : (
              <button
                type="button"
                className="receive-expected__orders"
                aria-expanded={open}
                aria-controls={open ? listId : undefined}
                aria-label={`${t.head.orders} ${summary}`}
                onClick={() => {
                  setOpen(!open);
                }}
              >
                {summary}
                <Icon name={open ? 'expand_less' : 'expand_more'} size={18} />
              </button>
            )}
            {picked === null ? null : (
              <button
                type="button"
                className="receive-expected__all-orders"
                onClick={() => {
                  onPick(null);
                }}
              >
                {t.allOrders}
              </button>
            )}
          </dd>
        </div>
      </dl>
      {open ? (
        <OrderTable
          id={listId}
          orders={orders}
          itemCounts={itemCounts}
          picked={picked}
          onPick={onPick}
          onScan={onScan}
        />
      ) : null}
    </section>
  );
};

const SupplierTable = ({
  suppliers,
  loading,
  showsDue,
  onOpen,
}: {
  suppliers: readonly ExpectedSupplier[];
  loading: boolean;
  showsDue: boolean;
  onOpen: (supplier: ExpectedSupplier) => void;
}) => (
  <div className="list-box">
    <table className="pda-table receive-expected__table" style={rowNumberStyle(suppliers.length)}>
      <colgroup>
        <col className="pda-table__col-no" />
        <col />
        {showsDue ? <col className="receive-expected__col-due" /> : null}
        <col className="receive-expected__col-qty" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col" className="pda-table__no">
            {t.columns.no}
          </th>
          <th scope="col">{t.columns.supplier}</th>
          {showsDue ? <th scope="col">{t.columns.due}</th> : null}
          <th scope="col" className="pda-table__num">
            {t.columns.remaining}
          </th>
        </tr>
      </thead>
      {loading ? <LoadingRows label={t.loading} columns={showsDue ? 4 : 3} /> : null}
      <tbody>
        {suppliers.map((supplier, index) => (
          <tr
            key={supplier.supplierId}
            data-open="true"
            onClick={() => {
              onOpen(supplier);
            }}
          >
            <td className="pda-table__no">{index + 1}</td>
            <td className="receive-expected__item">
              <button
                type="button"
                className="pda-table__open"
                aria-label={t.open(supplier.supplierName)}
                onClick={(event) => {
                  event.stopPropagation();
                  onOpen(supplier);
                }}
              >
                <FitName
                  className="receive-expected__supplier"
                  text={supplier.supplierName}
                  min={11}
                />
              </button>
            </td>
            {showsDue ? (
              <td className="receive-expected__due">
                {dueRangeOf(supplier.dues).map((due) => (
                  <span key={due}>{due}</span>
                ))}
              </td>
            ) : null}
            <td className="pda-table__num">
              {supplier.remaining === null ? (
                <span className="pda-table__muted">{t.mixedUom}</span>
              ) : (
                <>
                  {qtyNumber(supplier.remaining.qty)}
                  <small>{supplier.remaining.uomCode}</small>
                </>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const SupplierPart = ({
  title,
  suppliers,
  loading = false,
  empty,
  showsDue,
  onOpen,
}: {
  title: string;
  suppliers: readonly ExpectedSupplier[] | undefined;
  loading?: boolean;
  empty: string | null;
  showsDue: boolean;
  onOpen: (supplier: ExpectedSupplier) => void;
}) =>
  !loading && (suppliers === undefined || (suppliers.length === 0 && empty === null)) ? null : (
    <section className="receive-expected__part" aria-label={title}>
      <h2 className="list-title">
        {title}
        {suppliers === undefined || suppliers.length === 0 ? null : (
          <span className="list-title__count">{suppliers.length}</span>
        )}
      </h2>
      {!loading && suppliers?.length === 0 ? (
        <EmptyList compact text={empty ?? ''} />
      ) : (
        <SupplierTable
          suppliers={suppliers ?? []}
          loading={loading}
          showsDue={showsDue}
          onOpen={onOpen}
        />
      )}
    </section>
  );

const NOTHING_LEFT: RemainingItems = { items: [], purchaseOrders: [], erpStorageLocationCodes: [] };

const SupplierItems = ({
  plantId,
  supplier,
  due,
  today,
  onScan,
}: {
  plantId: number;
  supplier: ExpectedSupplier;
  due: ExpectedDue;
  today: string;
  onScan: (lotNo: string) => void;
}) => {
  const failureText = useLoadFailure();
  const [term, setTerm] = useState<string | null>(null);
  const [picked, setPicked] = useState<ExpectedOrderNo | null>(null);
  const scope = { plantId, supplierId: supplier.supplierId, due, today };
  const whole = useRemainingItems(scope);
  const ofPicked = useRemainingItems(
    { ...scope, purchaseOrderId: picked?.purchaseOrderId },
    picked !== null,
  );
  const shown = picked === null ? whole : ofPicked;
  const all = remainingItemsOf(shown.data ?? NOTHING_LEFT);
  const items = matchingItemsOf(all, term ?? '');
  const { revealed, tailRef } = useRevealedRows(
    items,
    `${String(picked?.purchaseOrderId ?? '')}/${term ?? ''}`,
  );

  return (
    <>
      <SupplierCard
        supplier={supplier}
        warehouses={[...(shown.data?.erpStorageLocationCodes ?? [])].sort()}
        itemCounts={itemCountsOf(whole.data ?? NOTHING_LEFT)}
        picked={picked}
        onPick={setPicked}
        onScan={onScan}
      />
      <section className="receive-expected__part" aria-label={t.items}>
        <StickyListHead term={term}>
          <div className="item-filter__title">
            <h2 className="list-title">
              {t.items}
              {all.length === 0 ? null : <span className="list-title__count">{items.length}</span>}
            </h2>
            {all.length === 0 && !shown.isPending ? null : (
              <ItemFilterButton term={term} onTerm={setTerm} />
            )}
          </div>
          {term === null ? null : <ItemSearch term={term} onTerm={setTerm} onScan={onScan} />}
        </StickyListHead>
        {shown.error === null ? null : (
          <FailureBanner variant="error" title={failureText(shown.error, t.itemsLoadFailed)}>
            <Button
              variant="outlined"
              size="lg"
              onClick={() => {
                void shown.refetch();
              }}
            >
              {retryLabel}
            </Button>
          </FailureBanner>
        )}
        {shown.data !== undefined && all.length === 0 ? (
          <EmptyList compact text={t.noneLeft} />
        ) : null}
        {all.length > 0 && items.length === 0 ? (
          <EmptyList compact text={messages.common.itemFilter.noMatch} />
        ) : null}
        {items.length === 0 && !shown.isPending ? null : (
          <div className="list-box">
            <table
              className="pda-table receive-expected__table"
              style={rowNumberStyle(items.length)}
            >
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
              {shown.isPending ? <LoadingRows label={t.itemsLoading} columns={3} /> : null}
              <tbody>
                {revealed.map((item, index) => (
                  <tr key={`${String(item.itemId)}/${String(item.uomId)}`}>
                    <td className="pda-table__no">{index + 1}</td>
                    <td className="receive-expected__item">
                      <span className="receive-expected__code-line">
                        <span className="receive-expected__code">{item.itemCode}</span>
                        {item.shortage === null ? null : (
                          <span className="receive-expected__shortage">
                            {messages.common.shortage.tag(shortageDay(item.shortage))}
                          </span>
                        )}
                      </span>
                      <span className="receive-expected__name">{item.itemName}</span>
                    </td>
                    <td className="pda-table__num">
                      {qtyNumber(item.remainingQty)}
                      <small>{item.uomCode}</small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {revealed.length === items.length ? null : (
              <div ref={tailRef} className="receive-expected__tail" />
            )}
          </div>
        )}
      </section>
    </>
  );
};

export const ExpectedOrders = ({
  plantId,
  onScan,
}: {
  plantId: number;
  onScan: (lotNo: string) => void;
}) => {
  const failureText = useLoadFailure();
  const today = plantToday();
  const dueToday = useExpectedSuppliers(plantId, 'today', today);
  const overdue = useExpectedSuppliers(plantId, 'overdue', today);
  const [opened, setOpened] = useState<{ supplier: ExpectedSupplier; due: ExpectedDue } | null>(
    null,
  );
  const { anchor, keep } = useListScroll<HTMLDivElement>(opened !== null);
  const error = dueToday.error ?? overdue.error;

  useBackStep(opened !== null, () => {
    setOpened(null);
  });

  const openIn =
    (due: ExpectedDue) =>
    (supplier: ExpectedSupplier): void => {
      keep();
      setOpened({ supplier, due });
    };

  return (
    <div ref={anchor} className="receive-expected">
      {opened !== null ? (
        <SupplierItems
          plantId={plantId}
          supplier={opened.supplier}
          due={opened.due}
          today={today}
          onScan={onScan}
        />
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
          <>
            <SupplierPart
              title={t.today}
              suppliers={dueToday.data}
              loading={dueToday.isPending}
              empty={t.noneToday}
              showsDue={false}
              onOpen={openIn('today')}
            />
            <SupplierPart
              title={t.overdue}
              suppliers={overdue.data}
              empty={null}
              showsDue
              onOpen={openIn('overdue')}
            />
          </>
        </>
      )}
    </div>
  );
};
