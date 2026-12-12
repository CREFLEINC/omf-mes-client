import { Button, Chip, type Column, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ListEmpty } from '../../patterns/list-empty';
import { ListTable, useInListTable } from '../../patterns/list-table';
import { lookupDisplayLabel, type LookupSource } from '../../patterns/lookup-display';
import { SERVER_STATUS_WORDS, statusWord } from '../../patterns/status-words';
import { SHIPMENT_STATUS_CANCELLED } from './codes';
import type { ListPageSize } from './filters';
import { PageNav } from './page-nav';
import type { PageView } from './pagination';
import { formatQty, type ShipmentRow } from './types';

const t = messages.returnReceipt;

export interface ShipmentListProps {
  rows: ShipmentRow[];
  isLoading: boolean;
  error: ReactNode;
  page: PageView;
  selectedShipmentId: number | null;
  statusLookup: LookupSource;
  onSelect: (row: ShipmentRow) => void;
  onUnselect: () => void;
  onChangePage: (page: number) => void;
  pageSizes?: readonly ListPageSize[];
  onChangePageSize?: (size: ListPageSize) => void;
}

export const statusText = (lookup: LookupSource, code: string): string => {
  const label = lookupDisplayLabel(lookup, code);
  return label === messages.common.reference.unknown || label === '' ? code : label;
};

export const StatusChip = ({ lookup, code }: { lookup: LookupSource; code: string }) => {
  const inTable = useInListTable();
  const label = statusText(lookup, code);

  return (
    <Chip
      variant="status"
      status={code === SHIPMENT_STATUS_CANCELLED ? 'error' : undefined}
      size="sm"
    >
      {inTable ? statusWord(SERVER_STATUS_WORDS.SHIPMENT_STATUS, code, label) : label}
    </Chip>
  );
};

const dash = t.values.notAvailable;

const oneLine = (text: string): ReactNode => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

const itemsText = (row: ShipmentRow): string =>
  row.firstItemCode === null
    ? dash
    : row.otherItemCount === 0
      ? row.firstItemCode
      : t.values.moreItems(row.firstItemCode, row.otherItemCount);

export const ShipmentList = ({
  rows,
  isLoading,
  error,
  page,
  selectedShipmentId,
  statusLookup,
  onSelect,
  onUnselect,
  onChangePage,
  pageSizes,
  onChangePageSize,
}: ShipmentListProps) => {
  const columns: Column<ShipmentRow>[] = [
    {
      key: 'shippedAt',
      align: 'center',
      header: t.fields.shippedAt,
      width: '108px',
      render: (row) => (row.shippedAtText === '' ? dash : row.shippedAtText),
    },
    { key: 'shipmentNo', header: t.fields.shipmentNo, width: '162px' },
    {
      key: 'customer',
      header: t.fields.customer,
      render: (row) => oneLine(row.customerName ?? dash),
    },
    {
      key: 'items',
      header: t.fields.items,
      width: '146px',
      render: (row) => oneLine(itemsText(row)),
    },
    {
      key: 'lots',
      align: 'end',
      header: t.fields.lots,
      width: '54px',
      render: (row) => (row.lotCount === null ? dash : formatQty(row.lotCount)),
    },
    {
      key: 'shippedQty',
      align: 'end',
      header: t.fields.shippedTotal,
      width: '88px',
      render: (row) => (row.shippedQty === null ? dash : formatQty(row.shippedQty)),
    },
    {
      key: 'status',
      align: 'center',
      header: t.fields.status,
      width: '88px',
      render: (row) => <StatusChip lookup={statusLookup} code={row.statusCode} />,
    },
  ];

  if (error !== null) return <>{error}</>;

  if (isLoading) {
    return (
      <div role="status" aria-label={t.search.loading}>
        <SkeletonText lines={4} />
      </div>
    );
  }

  return (
    <>
      <ListTable
        label={t.panes.list}
        storageKey="omf-mes:return-receipt:columns:list"
        className="return-receipt-list"
        scrollX={false}
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.shipmentId)}
        empty={
          page.isBeyondLast ? (
            <ListEmpty
              live
              title={t.search.beyondLast}
              action={
                <Button variant="outlined" size="sm" onClick={() => onChangePage(1)}>
                  {t.actions.firstPage}
                </Button>
              }
            />
          ) : (
            <ListEmpty live title={t.search.empty} description={t.search.emptyDescription} />
          )
        }
        pick={{
          columnKey: 'shipmentNo',
          label: (row) => t.actions.selectRow(row.shipmentNo),
          currentId: selectedShipmentId === null ? null : String(selectedShipmentId),
          onPick: onSelect,
          onUnpick: onUnselect,
        }}
      />
      <PageNav
        view={page}
        onChange={onChangePage}
        sizes={pageSizes}
        onChangeSize={onChangePageSize}
      />
    </>
  );
};
