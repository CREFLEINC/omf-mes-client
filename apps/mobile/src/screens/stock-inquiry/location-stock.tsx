import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { Button } from '../../patterns/button';
import { FailureBanner } from '../../patterns/failure-banner';
import { useLoadFailure } from '../../patterns/load-failure';
import { locationNameOrCode } from '../../patterns/location-label';
import type { Location } from '../../patterns/locations';
import { TaskHeader } from '../../patterns/task-header';
import { useWarehouses } from '../../patterns/terminal-warehouse';
import { byItem, LotTable } from './lot-table';
import { useLocationBalances } from './queries';

const t = messages.stockInquiry;

const placeNameOf = (location: Location): string =>
  location.systemRoleCode === null || location.aliasName?.trim()
    ? locationNameOrCode(location)
    : t.location.systemPlace[location.systemRoleCode];

export const LocationStock = ({
  location,
  ownWarehouseId,
  uom,
}: {
  location: Location;
  ownWarehouseId: number | null;
  uom: (uomId: number) => string;
}) => {
  const failureText = useLoadFailure();
  const elsewhere = location.warehouseId !== ownWarehouseId;
  const stock = useLocationBalances(location);
  const warehouses = useWarehouses(elsewhere);
  const warehouse = elsewhere
    ? warehouses.data?.find((each) => each.warehouseId === location.warehouseId)
    : undefined;
  const rows = (stock.data ?? []).filter((row) => row.onHandQty !== 0).sort(byItem);

  return (
    <>
      <TaskHeader
        fields={[
          { label: t.location.place, value: placeNameOf(location), strong: true },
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
      <section className="stock-inquiry__section" aria-label={t.location.legend}>
        <h2 className="stock-inquiry__title">
          {t.location.legend}
          {rows.length === 0 ? null : <span className="stock-inquiry__count">{rows.length}</span>}
        </h2>
        {stock.isPending ? <p role="status">{t.items.loading}</p> : null}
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
        {stock.isSuccess && rows.length === 0 ? (
          <AlertBanner variant="info" title={t.location.none} />
        ) : null}
        {rows.length === 0 ? null : (
          <LotTable rows={rows} uom={uom} showsPlace={!location.isLeaf} groupsByItem />
        )}
      </section>
    </>
  );
};
