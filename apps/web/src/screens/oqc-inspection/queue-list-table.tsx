import { Chip, Table, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { lotOverviewOf } from './shipment-oqc';
import { OverviewChip } from './shipment-oqc-parts';
import type { ItemNameLookup } from './reference-lookup';
import { toStatusBadge } from './status-badge';
import { formatDateTime, type InspectionQueueRow } from './types';

const t = messages.oqcInspection.queue;
const shipmentT = messages.oqcInspection.shipment.queue;

const columnsOf = (
  selectedId: number | null,
  onSelect: (inspectionRequestId: number) => void,
  itemNames: ItemNameLookup,
  uomCodeOf: (row: InspectionQueueRow) => string | null,
  serialOf: (row: InspectionQueueRow) => string | null,
): Column<InspectionQueueRow>[] => [
  {
    key: 'serialNo',
    header: t.serialColumn,
    width: '140px',
    render: (row) =>
      serialOf(row) ?? (
        <span className="oqc-inspection-queue-unregistered">{t.serialUnregistered}</span>
      ),
  },
  {
    key: 'itemCode',
    header: t.columns.itemCode,
    width: '140px',
    render: (row) => {
      const parts = itemNames.partsOf(row.itemId);
      const value = parts === null ? itemNames.labelOf(row.itemId) : parts.code;
      return (
        <span className="oqc-inspection-queue-item-name" title={value}>
          {value}
        </span>
      );
    },
  },
  {
    key: 'itemName',
    header: t.columns.itemName,
    width: '220px',
    render: (row) => {
      const parts = itemNames.partsOf(row.itemId);
      if (parts === null) return t.emptyValue;
      return (
        <span className="oqc-inspection-queue-item-name" title={parts.name}>
          {parts.name}
        </span>
      );
    },
  },
  {
    key: 'inspectionRequestNo',
    header: t.columns.inspectionRequestNo,
    width: '220px',
    render: (row) => (
      <span className="stacked-cell">
        <button
          type="button"
          className="link-cell oqc-inspection-queue-open"
          data-row-pick
          aria-current={row.inspectionRequestId === selectedId ? 'true' : undefined}
          aria-label={t.openRow(row.inspectionRequestNo)}
          onClick={() => onSelect(row.inspectionRequestId)}
        >
          {row.inspectionRequestNo}
        </button>
        <span className="oqc-inspection-queue-sub">
          {row.shipmentRequestNo ??
            t.target(t.targetTypes[row.targetTypeCode] ?? row.targetTypeCode, row.targetId)}
        </span>
      </span>
    ),
  },
  {
    key: 'targetQty',
    align: 'end',
    header: shipmentT.pickedLotsColumn,
    width: '100px',
    render: (row) => {
      if (row.pickedLotCount !== undefined) {
        return (
          <span className="oqc-inspection-num">
            {row.pickedLotCount === 0 ? shipmentT.noLots : shipmentT.pickedLots(row.pickedLotCount)}
          </span>
        );
      }
      const code = uomCodeOf(row);

      return (
        <span className="oqc-inspection-num">
          {code === null ? String(row.targetQty) : `${String(row.targetQty)} ${code}`}
        </span>
      );
    },
  },
  {
    key: 'lotJudgment',
    align: 'center',
    header: shipmentT.judgmentColumn,
    width: '120px',
    render: (row) => {
      const overview = lotOverviewOf(row);
      return overview === null ? t.emptyValue : <OverviewChip overview={overview} />;
    },
  },
  {
    key: 'statusCode',
    align: 'center',
    header: t.columns.statusCode,
    width: '88px',
    render: (row) => {
      const badge = toStatusBadge(row.statusCode, row.skipBasisCode);

      return (
        <Chip variant="status" size="sm" status={badge.tone}>
          {badge.label}
        </Chip>
      );
    },
  },
  {
    key: 'requestedAt',
    align: 'center',
    header: t.requestedAtColumn,
    width: '160px',
    sortable: true,
    sortAccessor: (row) => row.requestedAt,
    render: (row) => <span className="oqc-inspection-num">{formatDateTime(row.requestedAt)}</span>,
  },
];

export interface QueueListTableProps {
  scrollX?: boolean;
  rows: InspectionQueueRow[];
  itemNames: ItemNameLookup;
  uomCodeOf?: (row: InspectionQueueRow) => string | null;
  serialOf?: (row: InspectionQueueRow) => string | null;
  selectedId: number | null;
  onSelect: (inspectionRequestId: number) => void;
  empty: ReactNode;
}

export const QueueListTable = ({
  rows,
  itemNames,
  uomCodeOf = () => null,
  serialOf = () => null,
  selectedId,
  onSelect,
  empty,
  scrollX = false,
}: QueueListTableProps) => {
  const ordered = useColumnOrder(
    'omf-mes:oqc-inspection:columns:queue:order',
    columnsOf(selectedId, onSelect, itemNames, uomCodeOf, serialOf),
  );
  const resizable = useColumnWidths('omf-mes:oqc-inspection:columns:queue', ordered, {
    fitContent: scrollX,
  });
  const fit = useFitColumns(resizable.columns, { scrollX });

  return (
    <div
      ref={fit.ref}
      className="oqc-inspection-queue-rows inspection-queue-table cells-start"
      style={resizable.style}
      onClick={(event) => {
        const target = event.target as Element;
        if (target.closest('button, a, input, select, textarea') !== null) return;
        target
          .closest('tbody tr')
          ?.querySelector<HTMLButtonElement>('.oqc-inspection-queue-open')
          ?.click();
      }}
    >
      <Table
        caption={<span className="oqc-inspection-visually-hidden">{t.caption}</span>}
        density="compact"
        columns={fit.columns}
        rows={rows}
        getRowId={(row) => String(row.inspectionRequestId)}
        empty={empty}
      />
    </div>
  );
};
