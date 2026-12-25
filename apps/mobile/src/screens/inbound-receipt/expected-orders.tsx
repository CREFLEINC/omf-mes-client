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
import { dueRangeOf, remainingItemsOf, warehouseCodesOf, type ExpectedSupplier } from './expected';
import { qtyNumber } from './lot-format';
import { useExpectedOrderDetails, useExpectedSuppliers } from './queries';
import '../../patterns/list-box.css';
import '../../patterns/list-title.css';
import '../../patterns/pda-table.css';

const t = messages.inboundReceipt.expected;
const retryLabel = messages.inboundReceipt.tally.retry;

const SupplierTable = ({
  suppliers,
  showsDue,
  onOpen,
}: {
  suppliers: readonly ExpectedSupplier[];
  showsDue: boolean;
  onOpen: (supplier: ExpectedSupplier) => void;
}) => (
  <div className="list-box">
    <table className="pda-table" style={rowNumberStyle(suppliers.length)}>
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
  empty,
  showsDue,
  onOpen,
}: {
  title: string;
  suppliers: readonly ExpectedSupplier[] | undefined;
  empty: string | null;
  showsDue: boolean;
  onOpen: (supplier: ExpectedSupplier) => void;
}) =>
  suppliers === undefined || (suppliers.length === 0 && empty === null) ? null : (
    <section className="receive-expected__part" aria-label={title}>
      <h2 className="list-title">
        {title}
        {suppliers.length === 0 ? null : (
          <span className="list-title__count">{suppliers.length}</span>
        )}
      </h2>
      {suppliers.length === 0 ? (
        <p className="receive-tally__empty">{empty}</p>
      ) : (
        <SupplierTable suppliers={suppliers} showsDue={showsDue} onOpen={onOpen} />
      )}
    </section>
  );

const SupplierItems = ({ supplier }: { supplier: ExpectedSupplier }) => {
  const failureText = useLoadFailure();
  const results = useExpectedOrderDetails(supplier.orders.map((order) => order.purchaseOrderId));
  const details = results.flatMap((result) => (result.data === undefined ? [] : [result.data]));
  const loaded = details.length === results.length;
  const failed = results.find((result) => result.isError);
  const items = loaded ? remainingItemsOf(details) : [];
  const itemIds = items.map((item) => item.itemId);
  const labels = useItemLabels(itemIds);
  const itemCode = useItemCodes(itemIds);
  const uoms = useUomCodes(true);
  const warehouses = loaded ? warehouseCodesOf(details) : [];

  return (
    <>
      <TaskHeader
        fields={[
          { label: t.head.due, value: dueRangeOf(supplier.dues).join(' ') },
          ...(warehouses.length === 0
            ? []
            : [{ label: t.head.warehouse, value: warehouses.join(', ') }]),
        ]}
      >
        <FitName className="receive-expected__head" text={supplier.supplierName} min={13} />
      </TaskHeader>
      <section className="receive-expected__part" aria-label={t.items}>
        <h2 className="list-title">
          {t.items}
          {items.length === 0 ? null : <span className="list-title__count">{items.length}</span>}
        </h2>
        {!loaded && failed === undefined ? <ListLoading label={t.itemsLoading} /> : null}
        {failed === undefined ? null : (
          <FailureBanner variant="error" title={failureText(failed.error, t.itemsLoadFailed)}>
            <Button
              variant="outlined"
              size="lg"
              onClick={() => {
                for (const result of results) {
                  if (result.isError) void result.refetch();
                }
              }}
            >
              {retryLabel}
            </Button>
          </FailureBanner>
        )}
        {loaded && items.length === 0 ? <AlertBanner variant="info" title={t.noneLeft} /> : null}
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
        <p className="receive-expected__orders">
          {t.orders(supplier.orders.map((order) => order.purchaseOrderNo).join(', '))}
        </p>
      </section>
    </>
  );
};

export const ExpectedOrders = ({ plantId }: { plantId: number }) => {
  const failureText = useLoadFailure();
  const today = plantToday();
  const dueToday = useExpectedSuppliers(plantId, 'today', today);
  const overdue = useExpectedSuppliers(plantId, 'overdue', today);
  const [opened, setOpened] = useState<ExpectedSupplier | null>(null);
  const { anchor, keep } = useListScroll<HTMLDivElement>(opened !== null);
  const error = dueToday.error ?? overdue.error;

  useBackStep(opened !== null, () => {
    setOpened(null);
  });

  const open = (supplier: ExpectedSupplier): void => {
    keep();
    setOpened(supplier);
  };

  return (
    <div ref={anchor} className="receive-expected">
      {opened !== null ? (
        <SupplierItems supplier={opened} />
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
              <SupplierPart
                title={t.today}
                suppliers={dueToday.data}
                empty={t.noneToday}
                showsDue={false}
                onOpen={open}
              />
              <SupplierPart
                title={t.overdue}
                suppliers={overdue.data}
                empty={null}
                showsDue
                onOpen={open}
              />
            </>
          )}
        </>
      )}
    </div>
  );
};
