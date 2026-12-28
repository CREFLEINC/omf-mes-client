import { Chip, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { lotOverviewOf } from './shipment-oqc';
import { LotJudgmentChip, OverviewChip } from './shipment-oqc-parts';
import type { ItemNameLookup } from './reference-lookup';
import { toStatusBadge } from './status-badge';
import { formatDateTime, type InspectionQueueRow } from './types';
import { manualKindColumn } from '../manual-inspection/entry';
import { isManualTarget } from '../manual-inspection/queries';
import { LOT_TARGET, toLotJudgment } from './lot-oqc-save';

const t = messages.oqcInspection.queue;
const shipmentT = messages.oqcInspection.shipment.queue;

const columnsOf = (
  itemNames: ItemNameLookup,
  uomCodeOf: (row: InspectionQueueRow) => string | null,
  serialOf: (row: InspectionQueueRow) => string | null,
): Column<InspectionQueueRow>[] => [
  {
    key: 'serialNo',
    header: t.serialColumn,
    width: '140px',
    align: 'center',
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
  itemSpecColumn((row) => ({ itemId: row.itemId })),
  {
    key: 'inspectionRequestNo',
    header: t.columns.inspectionRequestNo,
    width: '220px',
    align: 'center',
    render: (row) => (
      <span className="stacked-cell">
        <span className="oqc-inspection-queue-no">{row.inspectionRequestNo}</span>
        <span className="oqc-inspection-queue-sub">
          {row.shipmentRequestNo ??
            (row.targetTypeCode === LOT_TARGET ? row.lotNo : null) ??
            (isManualTarget(row.targetTypeCode)
              ? null
              : t.target(t.targetTypes[row.targetTypeCode] ?? row.targetTypeCode, row.targetId))}
        </span>
      </span>
    ),
  },
  {
    key: 'targetQty',
    align: 'center',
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
    header: shipmentT.judgmentColumn,
    width: '120px',
    align: 'center',
    render: (row) => {
      const judgment = toLotJudgment(row.lotOqcJudgmentCode ?? '');
      if (judgment !== null) return <LotJudgmentChip code={judgment} />;
      const overview = lotOverviewOf(row);
      return overview === null ? t.emptyValue : <OverviewChip overview={overview} />;
    },
  },
  {
    key: 'statusCode',
    header: t.columns.statusCode,
    width: '96px',
    align: 'center',
    render: (row) => {
      const badge = toStatusBadge(row.statusCode, row.skipBasisCode);

      return (
        <Chip variant="status" size="sm" status={badge.tone}>
          {badge.label}
        </Chip>
      );
    },
  },
  manualKindColumn<InspectionQueueRow>(),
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
  return (
    <ListTable
      label={t.caption}
      storageKey="omf-mes:oqc-inspection:columns:queue"
      className="oqc-inspection-queue-rows"
      scrollX={scrollX}
      fitContent={scrollX}
      columns={columnsOf(itemNames, uomCodeOf, serialOf)}
      rows={rows}
      getRowId={(row) => String(row.inspectionRequestId)}
      pick={{
        columnKey: 'inspectionRequestNo',
        currentId: selectedId === null ? null : String(selectedId),
        onPick: (row) => onSelect(row.inspectionRequestId),
        label: (row) => t.openRow(row.inspectionRequestNo),
      }}
      empty={empty}
    />
  );
};
