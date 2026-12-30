import { messages } from '@omf-mes/i18n';
import { useMemo, useState } from 'react';

import { useBackStep } from '../../patterns/back-step';
import { Button } from '../../patterns/button';
import { EmptyList } from '../../patterns/empty-list';
import { FailureBanner } from '../../patterns/failure-banner';
import { FitName } from '../../patterns/fit-name';
import { ListLoading } from '../../patterns/list-loading';
import { useListScroll } from '../../patterns/list-scroll';
import { useLoadFailure } from '../../patterns/load-failure';
import { locationNameOrCode } from '../../patterns/location-label';
import type { Location } from '../../patterns/locations';
import { rowNumberStyle } from '../../patterns/row-number';
import { TaskHeader } from '../../patterns/task-header';
import { useWarehouses } from '../../patterns/terminal-warehouse';
import { bracketPartsOf, locationItemsOf, type LocationItem } from './location-items';
import { byPlace, LotTable, qtyText } from './lot-table';
import { useLocationBalances } from './queries';

const t = messages.stockInquiry;

type UomOf = (uomId: number) => string;

const placeNameOf = (location: Location): string =>
  location.systemRoleCode === null || location.aliasName?.trim()
    ? locationNameOrCode(location)
    : t.location.systemPlace[location.systemRoleCode];

const LocationItemTable = ({
  items,
  uom,
  onOpen,
}: {
  items: LocationItem[];
  uom: UomOf;
  onOpen: (itemId: number) => void;
}) => (
  <div className="list-box">
    <table className="stock-table stock-table--location" style={rowNumberStyle(items.length)}>
      <colgroup>
        <col className="stock-table__col-no" />
        <col />
        <col className="stock-table__col-lots" />
        <col className="stock-table__col-qty" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col" className="stock-table__no">
            {t.items.columns.no}
          </th>
          <th scope="col">{t.items.columns.item}</th>
          <th scope="col" className="stock-table__num">
            {t.location.columns.lotCount}
          </th>
          <th scope="col" className="stock-table__num">
            {t.location.columns.total}
          </th>
        </tr>
      </thead>
      <tbody>
        {items.map((item, index) => (
          <tr key={item.itemId}>
            <td className="stock-table__no">{index + 1}</td>
            <td className="stock-table__item">
              <button
                type="button"
                className="stock-table__open"
                aria-label={t.items.open(`${item.itemCode} ${item.itemName}`.trim())}
                onClick={() => {
                  onOpen(item.itemId);
                }}
              >
                <FitName
                  className="stock-table__code"
                  text={item.itemCode}
                  min={11}
                  lines={1}
                  plain
                />
                <span className="stock-table__full-name">
                  {bracketPartsOf(item.itemName).map((part) =>
                    part.startsWith('【') ? (
                      <span key={part} className="stock-table__bracket">
                        {part}
                      </span>
                    ) : (
                      part
                    ),
                  )}
                </span>
              </button>
            </td>
            <td className="stock-table__num">{qtyText(item.lotCount)}</td>
            <td className="stock-table__num">
              <span>{qtyText(item.onHandQty)}</span>
              <small>{uom(item.uomId)}</small>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export const LocationStock = ({
  location,
  ownWarehouseId,
  uom,
}: {
  location: Location;
  ownWarehouseId: number | null;
  uom: UomOf;
}) => {
  const failureText = useLoadFailure();
  const [openedId, setOpenedId] = useState<number | null>(null);
  const elsewhere = location.warehouseId !== ownWarehouseId;
  const stock = useLocationBalances(location);
  const warehouses = useWarehouses(elsewhere);
  const warehouse = elsewhere
    ? warehouses.data?.find((each) => each.warehouseId === location.warehouseId)
    : undefined;
  const items = useMemo(() => locationItemsOf(stock.data ?? []), [stock.data]);
  const opened = items.find((item) => item.itemId === openedId) ?? null;
  const { anchor, keep } = useListScroll(opened !== null);
  const place = placeNameOf(location);

  useBackStep(opened !== null, () => {
    setOpenedId(null);
  });

  if (opened !== null) {
    return (
      <>
        <TaskHeader
          fields={[
            { label: t.head.item, value: opened.itemCode, strong: true },
            { label: t.head.itemName, value: opened.itemName, caption: true },
            {
              label: t.location.place,
              value: warehouse === undefined ? place : `${warehouse.warehouseCode} ${place}`,
            },
            {
              label: t.location.columns.total,
              value: `${qtyText(opened.onHandQty)} ${uom(opened.uomId)}`.trim(),
            },
          ]}
        />
        <section ref={anchor} className="stock-inquiry__section" aria-label={t.location.lotLegend}>
          <h2 className="stock-inquiry__title">
            {t.location.lotLegend}
            <span className="stock-inquiry__count">{opened.lotCount}</span>
          </h2>
          <LotTable rows={[...opened.rows].sort(byPlace)} uom={uom} showsPlace={!location.isLeaf} />
        </section>
      </>
    );
  }

  return (
    <>
      <TaskHeader
        fields={[
          { label: t.location.place, value: place, strong: true },
          ...(warehouse === undefined
            ? []
            : [
                {
                  label: t.location.warehouse,
                  value: `${warehouse.warehouseCode} ${warehouse.warehouseName}`,
                },
              ]),
        ]}
      />
      <section ref={anchor} className="stock-inquiry__section" aria-label={t.location.legend}>
        <h2 className="stock-inquiry__title">
          {t.location.legend}
          {items.length === 0 ? null : <span className="stock-inquiry__count">{items.length}</span>}
        </h2>
        {stock.isPending ? <ListLoading label={t.items.loading} /> : null}
        {stock.isError ? (
          <FailureBanner
            variant="error"
            title={failureText(stock.error, t.items.loadFailed)}
            action={
              <Button
                variant="text"
                onClick={() => {
                  void stock.refetch();
                }}
              >
                {t.retry}
              </Button>
            }
          />
        ) : null}
        {stock.isSuccess && items.length === 0 ? (
          <EmptyList compact text={t.location.none} />
        ) : null}
        {items.length === 0 ? null : (
          <LocationItemTable
            items={items}
            uom={uom}
            onOpen={(itemId) => {
              keep();
              setOpenedId(itemId);
            }}
          />
        )}
      </section>
    </>
  );
};
