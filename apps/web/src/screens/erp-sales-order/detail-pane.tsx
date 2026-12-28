import { AlertBanner, Chip, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { useClientPage, type TabPageSize } from '../../patterns/client-page';
import { CutHint } from '../../patterns/cut-hint';
import { FitLine } from '../../patterns/fit-line';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { PageNav } from '../../patterns/page-nav';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { ErpDetailGrid, ErpPickEmpty } from '../erp-item/erp-data-parts';

import type { SalesOrder, SalesOrderLine } from './types';

const t = messages.erpSalesOrder;

const displayOr = (value: string | null | undefined): string =>
  value === null || value === undefined || value.trim() === '' ? t.values.missing : value;

const formatQty = (value: number): string => value.toLocaleString('ko-KR');

const oneLine = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

export type DetailState =
  { kind: 'idle' } | { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; data: SalesOrder };

export interface ErpSalesOrderDetailPaneProps {
  state: DetailState;
  partnerNameOf: (id: number) => string;
  itemNameOf: (id: number) => string;
  uomNameOf: (id: number) => string;
  statusNameOf: (code: string) => string;
  orderTypeNameOf: (code: string | null | undefined) => string;
  salesGroupNameOf: (code: string | null | undefined) => string;
  storageLocationNameOf: (code: string | null | undefined) => string;
}

const splitCodeName = (label: string): { code: string; name: string } => {
  const at = label.indexOf(' · ');
  return at < 0
    ? { code: label, name: t.values.missing }
    : { code: label.slice(0, at), name: label.slice(at + 3) };
};

const renderCancelled = (cancelledAt: string | null | undefined) => {
  if (cancelledAt === null || cancelledAt === undefined || cancelledAt === '') {
    return t.values.missing;
  }
  return (
    <>
      <Chip variant="status" status="error" size="sm">
        {t.values.cancelled}
      </Chip>{' '}
      {formatPlantDateTime(cancelledAt) ?? cancelledAt}
    </>
  );
};

export const ErpSalesOrderDetailPane = ({
  state,
  partnerNameOf,
  itemNameOf,
  uomNameOf,
  statusNameOf,
  orderTypeNameOf,
  salesGroupNameOf,
  storageLocationNameOf,
}: ErpSalesOrderDetailPaneProps) => {
  if (state.kind === 'idle') {
    return (
      <ErpPickEmpty
        icon="receipt_long"
        title={t.empty.notSelectedTitle}
        description={t.empty.notSelectedDescription}
      />
    );
  }

  if (state.kind === 'loading') {
    return (
      <div role="status" aria-label={t.loading}>
        <SkeletonText lines={4} />
      </div>
    );
  }

  if (state.kind === 'failed') {
    return (
      <AlertBanner variant="error" title={t.detailLoadFailedTitle}>
        {t.loadFailedDescription}
      </AlertBanner>
    );
  }

  const order = state.data;
  const lines = order.lines ?? [];
  const fields = [
    { key: 'no', label: t.fields.salesOrderNo, value: order.salesOrderNo },
    { key: 'customer', label: t.fields.customer, value: partnerNameOf(order.customerId) },
    { key: 'orderDate', label: t.fields.orderDate, value: order.orderDate },
    { key: 'status', label: t.fields.status, value: statusNameOf(order.statusCode) },
    { key: 'orderType', label: t.fields.orderType, value: orderTypeNameOf(order.erpOrderTypeCode) },
    {
      key: 'salesGroup',
      label: t.fields.salesGroup,
      value: salesGroupNameOf(order.erpSalesGroupCode),
    },
    {
      key: 'movementType',
      label: t.fields.movementType,
      value: displayOr(order.erpMovementTypeCode),
    },
  ];

  const withUom = (qty: number, uomId: number): string => `${formatQty(qty)} ${uomNameOf(uomId)}`;
  const columns: Column<SalesOrderLine>[] = [
    { key: 'lineNo', header: t.fields.lineNo, width: '56px', align: 'center' },
    {
      key: 'itemId',
      header: t.fields.itemCode,
      width: '152px',
      render: (row) => oneLine(splitCodeName(itemNameOf(row.itemId)).code),
    },
    {
      key: 'itemName',
      header: t.fields.itemName,
      width: '256px',
      render: (row) => <FitLine text={splitCodeName(itemNameOf(row.itemId)).name} />,
    },
    itemSpecColumn((row) => ({ itemId: row.itemId })),
    {
      key: 'orderedQty',
      header: t.fields.orderedQty,
      width: '96px',
      align: 'center',
      render: (row) => withUom(row.orderedQty, row.uomId),
    },
    {
      key: 'shippedQty',
      header: t.fields.shippedQty,
      width: '96px',
      align: 'center',
      render: (row) => withUom(row.shippedQty, row.uomId),
    },
    {
      key: 'remainingQty',
      header: t.fields.remainingQty,
      width: '104px',
      align: 'center',
      render: (row) => withUom(Math.max(0, row.orderedQty - row.shippedQty), row.uomId),
    },
    {
      key: 'requestedDeliveryDate',
      align: 'center',
      header: t.fields.requestedDeliveryDate,
      width: '104px',
      render: (row) => displayOr(row.requestedDeliveryDate),
    },
    {
      key: 'erpStorageLocationCode',
      header: t.fields.storageLocation,
      width: '104px',
      render: (row) => oneLine(storageLocationNameOf(row.erpStorageLocationCode)),
    },
    {
      key: 'cancelledAt',
      align: 'center',
      header: t.fields.cancelled,
      width: '160px',
      render: (row) => renderCancelled(row.cancelledAt),
    },
  ];

  return (
    <div className="erp-data-detail erp-data-detail-fill">
      <ErpDetailGrid title={t.panes.detail} fields={fields} />
      <Lines columns={columns} rows={lines} />
    </div>
  );
};

const Lines = ({
  columns,
  rows,
}: {
  columns: Column<SalesOrderLine>[];
  rows: SalesOrderLine[];
}) => {
  const paged = useClientPage(rows);
  return (
    <section className="erp-data-sub" aria-label={t.panes.lines}>
      <div className="erp-data-sub-head">
        <h2 className="pane-title">{t.panes.lines}</h2>
      </div>
      <div className="erp-data-sub-scroll">
        <ListTable
          label={t.panes.lines}
          storageKey="omf-mes:erp-sales-order:columns:lines"
          scrollX={false}
          columns={columns}
          rows={paged.rows}
          getRowId={(row) => String(row.salesOrderLineId)}
          empty={<EmptyState size="sm" title={t.empty.linesTitle} />}
        />
      </div>
      <PageNav<TabPageSize> {...paged.nav} buttonSize="md" />
    </section>
  );
};
