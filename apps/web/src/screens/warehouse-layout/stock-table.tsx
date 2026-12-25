import { EmptyState, Table, type Column } from '@crefle/web-ui';
import { useState } from 'react';

import { itemSpecColumn } from '../../patterns/item-spec';
import { PageNav } from '../../patterns/page-nav';
import { messages } from '@omf-mes/i18n';

import { describeReference, toReference, type ReferenceSource } from '../stock-status/lookups';
import type { LocationStockRow } from './location-stock';

const t = messages.warehouseLayout;

export interface StockTableProps {
  label: string;
  rows: LocationStockRow[];
  uomLookup: ReferenceSource;
  qualityStatusName: (code: string) => string;
}

const STOCK_PAGE_SIZE = 100;

export const StockTable = ({ label, rows, uomLookup, qualityStatusName }: StockTableProps) => {
  const [paging, setPaging] = useState({ rows, page: 1 });
  if (paging.rows !== rows) setPaging({ rows, page: 1 });
  const totalPages = Math.max(1, Math.ceil(rows.length / STOCK_PAGE_SIZE));
  const page = Math.min(paging.rows === rows ? paging.page : 1, totalPages);
  const pageRows =
    rows.length <= STOCK_PAGE_SIZE
      ? rows
      : rows.slice((page - 1) * STOCK_PAGE_SIZE, page * STOCK_PAGE_SIZE);

  const columns: Column<LocationStockRow>[] = [
    {
      key: 'location',
      header: t.stock.location,
      width: '9.5rem',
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
      render: (row) => row.lotNo ?? messages.common.reference.empty,
    },
    {
      key: 'onHand',
      header: t.stock.onHand,
      align: 'end',
      width: '7rem',
      render: (row) =>
        `${String(row.onHandQty)} ${describeReference(toReference(uomLookup, row.uomId))}`,
    },
    {
      key: 'quality',
      header: t.stock.qualityStatus,
      width: '7rem',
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
          rows={pageRows}
          getRowId={(row) => row.key}
          empty={<EmptyState size="sm" title={t.stock.empty} />}
        />
      </div>
      {rows.length > STOCK_PAGE_SIZE && (
        <PageNav
          meta={{ page, size: STOCK_PAGE_SIZE, total: rows.length }}
          onChangePage={(next) => setPaging({ rows, page: next })}
        />
      )}
    </>
  );
};
