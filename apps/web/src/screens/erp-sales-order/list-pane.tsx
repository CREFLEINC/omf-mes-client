import { Chip, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { PageNav, type PageNavMeta } from '../../patterns/page-nav';
import { OneLine } from '../../patterns/po-board';
import { ErpListTable } from '../erp-item/erp-data-parts';
import { LIST_PAGE_SIZES, type ListPageSize } from './filters';
import { ProgressChip } from './progress';
import type { SalesOrder } from './types';

const t = messages.erpSalesOrder;

export interface ErpSalesOrderListPaneProps {
  rows: SalesOrder[];
  isLoading: boolean;
  meta: PageNavMeta;
  selectedId: number | null;
  partnerCodeOf: (id: number) => string;
  partnerNameOf: (id: number) => string;
  statusNameOf: (code: string) => string;
  orderTypeNameOf: (code: string | null | undefined) => string;
  salesGroupNameOf: (code: string | null | undefined) => string;
  onSelect: (salesOrderId: number) => void;
  onUnselect: () => void;
  onChangePage: (page: number) => void;
  onChangeSize: (size: ListPageSize) => void;
}

export const ErpSalesOrderListPane = ({
  rows,
  isLoading,
  meta,
  selectedId,
  partnerCodeOf,
  partnerNameOf,
  statusNameOf,
  orderTypeNameOf,
  salesGroupNameOf,
  onSelect,
  onUnselect,
  onChangePage,
  onChangeSize,
}: ErpSalesOrderListPaneProps) => {
  const columns: Column<SalesOrder>[] = [
    { key: 'salesOrderNo', header: t.fields.salesOrderNo, width: '152px' },
    {
      key: 'customerId',
      header: t.fields.customerCode,
      width: '104px',
      render: (row) => <OneLine text={partnerCodeOf(row.customerId)} />,
    },
    {
      key: 'customerName',
      header: t.fields.customerName,
      width: '168px',
      render: (row) => <OneLine text={partnerNameOf(row.customerId)} />,
    },
    {
      key: 'erpOrderTypeCode',
      header: t.fields.orderType,
      width: '144px',
      render: (row) => <OneLine text={orderTypeNameOf(row.erpOrderTypeCode)} />,
    },
    {
      key: 'erpSalesGroupCode',
      header: t.fields.salesGroup,
      width: '96px',
      render: (row) => <OneLine text={salesGroupNameOf(row.erpSalesGroupCode)} />,
    },
    { key: 'orderDate', align: 'center', header: t.fields.orderDate, width: '104px' },
    {
      key: 'shipStatusCode',
      align: 'center',
      header: t.fields.progress,
      width: '96px',
      render: (row) => <ProgressChip code={row.shipStatusCode} />,
    },
    {
      key: 'statusCode',
      align: 'center',
      header: t.fields.status,
      width: '88px',
      render: (row) => (
        <Chip variant="status" size="sm">
          {statusNameOf(row.statusCode)}
        </Chip>
      ),
    },
  ];
  const isBeyondLast = meta.total > 0 && meta.page > Math.ceil(meta.total / Math.max(1, meta.size));

  if (isLoading) {
    return (
      <div role="status" aria-label={t.loading}>
        <SkeletonText lines={4} />
      </div>
    );
  }

  return (
    <>
      <ErpListTable
        label={t.panes.list}
        storageKey="omf-mes:erp-sales-order:columns:orders"
        scrollX
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.salesOrderId)}
        pick={{
          currentId: selectedId === null ? null : String(selectedId),
          onPick: (row) => {
            onSelect(row.salesOrderId);
          },
          onUnpick: onUnselect,
        }}
        empty={
          <EmptyState size="sm" live title={isBeyondLast ? t.empty.beyondTitle : t.empty.title} />
        }
      />
      <PageNav<ListPageSize>
        meta={meta}
        sizes={LIST_PAGE_SIZES}
        buttonSize="md"
        onChangePage={onChangePage}
        onChangeSize={onChangeSize}
      />
    </>
  );
};
