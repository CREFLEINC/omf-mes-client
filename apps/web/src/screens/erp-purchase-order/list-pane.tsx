import { Chip, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { PageNav, type PageNavMeta } from '../../patterns/page-nav';
import { statusWord } from '../../patterns/status-words';
import { LIST_PAGE_SIZES, type ListPageSize, type ListSort, SORTABLE_KEYS } from './filters';
import { REGISTRATION_STATUS_WORDS } from './lookups';
import { ProgressChip } from './progress';
import type { PurchaseOrderListItem } from './types';

const t = messages.erpPurchaseOrder;

const displayOr = (value: string | null | undefined): string =>
  value === null || value === undefined || value.trim() === '' ? t.values.missing : value;

const oneLine = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

export interface ErpPurchaseOrderListPaneProps {
  rows: PurchaseOrderListItem[];
  isLoading: boolean;
  meta: PageNavMeta;
  selectedId: number | null;
  supplierCodeOf: (id: number) => string;
  supplierNameOf: (id: number) => string;
  plantNameOf: (id: number) => string;
  orderTypeNameOf: (code: string | null | undefined) => string;
  purchaseGroupNameOf: (code: string | null | undefined) => string;
  statusNameOf: (code: string) => string;
  onSelect: (purchaseOrderId: number) => void;
  onUnselect: () => void;
  onChangePage: (page: number) => void;
  onChangeSize: (size: ListPageSize) => void;
  sort: ListSort | null;
  onChangeSort: (sort: ListSort | null) => void;
}

export const ErpPurchaseOrderListPane = ({
  rows,
  isLoading,
  meta,
  selectedId,
  supplierCodeOf,
  supplierNameOf,
  plantNameOf,
  orderTypeNameOf,
  purchaseGroupNameOf,
  statusNameOf,
  onSelect,
  onUnselect,
  onChangePage,
  onChangeSize,
  sort,
  onChangeSort,
}: ErpPurchaseOrderListPaneProps) => {
  const columns: Column<PurchaseOrderListItem>[] = [
    {
      key: 'purchaseOrderNo',
      header: t.fields.purchaseOrderNo,
      width: '152px',
      render: (row) => oneLine(row.purchaseOrderNo),
    },
    {
      key: 'supplierId',
      header: t.fields.supplierCode,
      width: '104px',
      render: (row) => oneLine(supplierCodeOf(row.supplierId)),
    },
    {
      key: 'supplierName',
      header: t.fields.supplierName,
      width: '168px',
      render: (row) => oneLine(supplierNameOf(row.supplierId)),
    },
    {
      key: 'plantId',
      header: t.fields.plant,
      width: '112px',
      render: (row) => oneLine(plantNameOf(row.plantId)),
    },
    {
      key: 'erpOrderTypeCode',
      header: t.fields.orderType,
      align: 'center',
      width: '96px',
      render: (row) => oneLine(orderTypeNameOf(row.erpOrderTypeCode)),
    },
    {
      key: 'erpPurchaseGroupCode',
      header: t.fields.purchaseGroup,
      width: '96px',
      render: (row) => oneLine(purchaseGroupNameOf(row.erpPurchaseGroupCode)),
    },
    {
      key: 'orderDate',
      header: t.fields.orderDate,
      align: 'center',
      width: '112px',
      sortable: true,
    },
    {
      key: 'expectedReceiptDate',
      header: t.fields.expectedReceiptDate,
      align: 'center',
      width: '128px',
      sortable: true,
      render: (row) => displayOr(row.expectedReceiptDate),
    },
    {
      key: 'receiptStatusCode',
      header: t.fields.progress,
      align: 'center',
      width: '96px',
      render: (row) => <ProgressChip code={row.receiptStatusCode} />,
    },
    {
      key: 'statusCode',
      header: t.fields.status,
      align: 'center',
      width: '88px',
      render: (row) => (
        <Chip variant="status" size="sm">
          {statusWord(REGISTRATION_STATUS_WORDS, row.statusCode, statusNameOf(row.statusCode))}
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
      <ListTable
        label={t.panes.list}
        storageKey="omf-mes:erp-purchase-order:columns:orders"
        scrollX
        fitContent
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.purchaseOrderId)}
        sort={
          sort === null
            ? null
            : {
                key: sort.split(',')[0] ?? '',
                direction: sort.endsWith(',asc') ? 'ascending' : 'descending',
              }
        }
        onSortChange={(next) => {
          const key = SORTABLE_KEYS.find((sortable) => sortable === next?.key);
          onChangeSort(
            next === null || key === undefined
              ? null
              : `${key},${next.direction === 'ascending' ? 'asc' : 'desc'}`,
          );
        }}
        pick={{
          currentId: selectedId === null ? null : String(selectedId),
          onPick: (row) => {
            onSelect(row.purchaseOrderId);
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
