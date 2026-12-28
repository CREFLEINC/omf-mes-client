import { AlertBanner, Chip, type Column, EmptyState, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { useClientPage, type TabPageSize } from '../../patterns/client-page';
import { CutHint } from '../../patterns/cut-hint';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { PageNav } from '../../patterns/page-nav';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { ErpDetailGrid, ErpPickEmpty } from '../erp-item/erp-data-parts';

import { formatCustomsClearance } from './customs-clearance';
import { isForeignOrder, type PurchaseOrderDetail, type PurchaseOrderLine } from './types';

const t = messages.erpPurchaseOrder;

const displayOr = (value: string | null | undefined): string =>
  value === null || value === undefined || value.trim() === '' ? t.values.missing : value;

const formatQty = (value: number): string => value.toLocaleString('ko-KR');

const oneLine = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

export type DetailState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'ready'; data: PurchaseOrderDetail };

export interface ErpPurchaseOrderDetailPaneProps {
  state: DetailState;
  supplierNameOf: (id: number) => string;
  plantNameOf: (id: number) => string;
  statusNameOf: (code: string) => string;
  itemNameOf: (id: number) => string;
  uomNameOf: (id: number) => string;
  orderTypeNameOf: (code: string | null | undefined) => string;
  purchaseGroupNameOf: (code: string | null | undefined) => string;
  storageLocationNameOf: (code: string | null | undefined) => string;
  /** 라인 표 머리 오른쪽 — 외자 발주의 [통관번호 받아오기]. 세울지는 화면이 정한다(권한 · 발주 유형). */
  linesAction?: ReactNode;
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

export const ErpPurchaseOrderDetailPane = ({
  state,
  supplierNameOf,
  plantNameOf,
  statusNameOf,
  itemNameOf,
  uomNameOf,
  orderTypeNameOf,
  purchaseGroupNameOf,
  storageLocationNameOf,
  linesAction = null,
}: ErpPurchaseOrderDetailPaneProps) => {
  if (state.kind === 'idle') {
    return (
      <ErpPickEmpty
        icon="shopping_cart"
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

  const { purchaseOrder: header, lines } = state.data;
  const fields = [
    { key: 'no', label: t.fields.purchaseOrderNo, value: header.purchaseOrderNo },
    { key: 'supplier', label: t.fields.supplier, value: supplierNameOf(header.supplierId) },
    { key: 'plant', label: t.fields.plant, value: plantNameOf(header.plantId) },
    { key: 'orderDate', label: t.fields.orderDate, value: header.orderDate },
    {
      key: 'expected',
      label: t.fields.expectedReceiptDate,
      value: displayOr(header.expectedReceiptDate),
    },
    { key: 'status', label: t.fields.status, value: statusNameOf(header.statusCode) },
    {
      key: 'orderType',
      label: t.fields.orderType,
      value: orderTypeNameOf(header.erpOrderTypeCode),
    },
    {
      key: 'purchaseGroup',
      label: t.fields.purchaseGroup,
      value: purchaseGroupNameOf(header.erpPurchaseGroupCode),
    },
    { key: 'ioType', label: t.fields.ioType, value: displayOr(header.erpIoTypeCode) },
  ];

  const withUom = (qty: number, uomId: number): string => `${formatQty(qty)} ${uomNameOf(uomId)}`;
  const columns: Column<PurchaseOrderLine>[] = [
    { key: 'lineNo', header: t.fields.lineNo, width: '72px', align: 'center' },
    {
      key: 'itemId',
      header: t.fields.itemCode,
      width: '120px',
      render: (row) => oneLine(splitCodeName(itemNameOf(row.itemId)).code),
    },
    {
      key: 'itemName',
      header: t.fields.itemName,
      width: '160px',
      render: (row) => oneLine(splitCodeName(itemNameOf(row.itemId)).name),
    },
    itemSpecColumn((row) => ({ itemId: row.itemId })),
    {
      key: 'orderedQty',
      header: t.fields.orderedQty,
      width: '104px',
      align: 'center',
      render: (row) => withUom(row.orderedQty, row.uomId),
    },
    {
      key: 'receivedQty',
      header: t.fields.receivedQty,
      width: '104px',
      align: 'center',
      render: (row) => withUom(row.receivedQty, row.uomId),
    },
    {
      key: 'remainingQty',
      header: t.fields.remainingQty,
      width: '104px',
      align: 'center',
      render: (row) => withUom(Math.max(0, row.orderedQty - row.receivedQty), row.uomId),
    },
    {
      key: 'tolerance',
      header: t.fields.tolerance,
      width: '144px',
      align: 'center',
      render: (row) =>
        `${formatQty(row.toleranceOverQty)} / ${withUom(row.toleranceUnderQty, row.uomId)}`,
    },
    ...(isForeignOrder(header)
      ? [
          {
            key: 'erpCustomsClearanceNo',
            header: t.fields.customsClearance,
            width: '152px',
            align: 'center' as const,
            render: (row: PurchaseOrderLine) =>
              oneLine(
                formatCustomsClearance(row.erpCustomsClearanceNo, row.erpCustomsClearanceSeq) ??
                  t.values.missing,
              ),
          },
        ]
      : []),
    {
      key: 'erpStorageLocationCode',
      header: t.fields.storageLocation,
      width: '104px',
      render: (row) => oneLine(storageLocationNameOf(row.erpStorageLocationCode)),
    },
    {
      key: 'cancelledAt',
      header: t.fields.cancelled,
      align: 'center',
      width: '184px',
      render: (row) => renderCancelled(row.cancelledAt),
    },
  ];

  return (
    <div className="erp-data-detail erp-data-detail-fill">
      <ErpDetailGrid title={t.panes.detail} fields={fields} />
      <Lines columns={columns} rows={lines} linesAction={linesAction} />
    </div>
  );
};

const Lines = ({
  columns,
  rows,
  linesAction,
}: {
  columns: Column<PurchaseOrderLine>[];
  rows: PurchaseOrderLine[];
  linesAction: ReactNode;
}) => {
  const paged = useClientPage(rows);
  return (
    <section className="erp-data-sub" aria-label={t.panes.lines}>
      <div className="erp-data-sub-head">
        <h2 className="pane-title">{t.panes.lines}</h2>
        {linesAction}
      </div>
      <div className="erp-data-sub-scroll">
        <ListTable
          label={t.panes.lines}
          storageKey="omf-mes:erp-purchase-order:columns:lines"
          scrollX={false}
          columns={columns}
          rows={paged.rows}
          getRowId={(row) => String(row.purchaseOrderLineId)}
          empty={<EmptyState size="sm" title={t.empty.linesTitle} />}
        />
      </div>
      <PageNav<TabPageSize> {...paged.nav} buttonSize="md" />
    </section>
  );
};
