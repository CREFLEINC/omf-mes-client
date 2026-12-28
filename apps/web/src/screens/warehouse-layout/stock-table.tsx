import { AlertBanner, Button, EmptyState, Table, type Column } from '@crefle/web-ui';
import { useState } from 'react';

import { itemSpecColumn } from '../../patterns/item-spec';
import { PageNav } from '../../patterns/page-nav';
import { messages } from '@omf-mes/i18n';

import { describeReference, toReference, type ReferenceSource } from '../stock-status/lookups';
import { toLocationStockRows, type LocationStockRow } from './location-stock';
import { LOCATION_STOCK_PAGE_SIZE, useLocationStockPage } from './queries';
import type { LocationView } from './types';

const t = messages.warehouseLayout;

export interface LocationStockPanelProps {
  warehouseId: number;
  locationId: number;
  locations: readonly LocationView[];
  label: string;
  uomLookup: ReferenceSource;
  qualityStatusName: (code: string) => string;
}

export const LocationStockPanel = ({
  warehouseId,
  locationId,
  locations,
  label,
  uomLookup,
  qualityStatusName,
}: LocationStockPanelProps) => {
  const [page, setPage] = useState(1);
  const stock = useLocationStockPage(warehouseId, locationId, page);

  if (stock.isError) {
    return (
      <div className="banner-slot">
        <AlertBanner
          variant="error"
          action={
            <Button
              variant="outlined"
              size="sm"
              onClick={() => {
                void stock.refetch();
              }}
            >
              {t.stock.retry}
            </Button>
          }
        >
          {t.stock.loadFailed}
        </AlertBanner>
      </div>
    );
  }

  if (stock.data === undefined) return null;

  const rows = toLocationStockRows(stock.data.items, locations);
  const total = stock.data.page.total;

  if (total === 0) return <EmptyState size="sm" title={t.stock.empty} />;

  const columns: Column<LocationStockRow>[] = [
    {
      key: 'location',
      header: t.stock.location,
      width: '9.5rem',
      align: 'center',
      render: (row) => row.locationLabel,
    },
    {
      key: 'item',
      header: t.stock.itemCode,
      render: (row) => <span className="layout-stock-code">{row.itemCode}</span>,
    },
    {
      key: 'itemName',
      header: t.stock.itemName,
      render: (row) => <span className="layout-stock-item-name">{row.itemName}</span>,
    },
    itemSpecColumn((row) => ({ itemCode: row.itemCode })),
    {
      key: 'lot',
      header: t.stock.lot,
      width: '10rem',
      align: 'center',
      render: (row) => row.lotNo ?? messages.common.reference.empty,
    },
    {
      key: 'onHand',
      header: t.stock.onHand,
      align: 'center',
      width: '7rem',
      render: (row) =>
        `${String(row.onHandQty)} ${describeReference(toReference(uomLookup, row.uomId))}`,
    },
    {
      key: 'quality',
      header: t.stock.qualityStatus,
      width: '7rem',
      align: 'center',
      render: (row) =>
        row.qualityStatusCode === null
          ? messages.common.reference.empty
          : qualityStatusName(row.qualityStatusCode),
    },
  ];

  return (
    <>
      <div className="layout-stock-scroll">
        <Table
          aria-label={label}
          className="layout-stock-table"
          density="compact"
          columns={columns}
          rows={rows}
          getRowId={(row) => row.key}
          empty={<EmptyState size="sm" title={t.stock.empty} />}
        />
      </div>
      {total > LOCATION_STOCK_PAGE_SIZE && (
        <PageNav
          meta={{ page: stock.data.page.page, size: LOCATION_STOCK_PAGE_SIZE, total }}
          onChangePage={setPage}
        />
      )}
    </>
  );
};
