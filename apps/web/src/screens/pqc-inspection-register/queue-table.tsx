import { Chip, type Column, type SortState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { toStatusBadge } from '../oqc-inspection/status-badge';
import type { InspectionQueueRow } from '../oqc-inspection/types';
import { useUoms } from '../pqc-inspection/queries';
import { useItem, useLotDetail } from '../production-result/flow-queries';
import { useTargetLots, useWorkOrder } from '../production-result/queries';
import { manualKindColumn } from '../manual-inspection/entry';
import { isManualTarget } from '../manual-inspection/queries';

const t = messages.pqcInspectionRegister;
const empty = messages.pqcInspection.emptyValue;

const LOT_TARGET = 'LOT';

const workOrderIdOf = (row: InspectionQueueRow): number | null =>
  isManualTarget(row.targetTypeCode)
    ? (row.workOrderId ?? null)
    : row.targetTypeCode === LOT_TARGET
      ? null
      : row.targetId;

const WorkOrderCell = ({ row }: { row: InspectionQueueRow }) => {
  const workOrder = useWorkOrder(workOrderIdOf(row));
  const workOrderNo = workOrder.data?.workOrderNo;
  return <span title={workOrderNo}>{workOrderNo ?? empty}</span>;
};

const VOIDED_LIFECYCLE = 'VOIDED';

const LotCell = ({ row }: { row: InspectionQueueRow }) => {
  const isManual = isManualTarget(row.targetTypeCode);
  const isLotTarget = row.targetTypeCode === LOT_TARGET;
  const lot = useLotDetail(isManual ? (row.lotId ?? null) : isLotTarget ? row.targetId : null);
  const lots = useTargetLots(isLotTarget || isManual ? null : row.targetId);
  if (isLotTarget || isManual) {
    const lotNo = lot.data?.lot.lotNo;
    return <span title={lotNo}>{lotNo ?? empty}</span>;
  }
  const lotNos = (lots.data ?? [])
    .filter((row) => row.lifecycleStatusCode !== VOIDED_LIFECYCLE)
    .map((row) => row.lotNo);
  const [firstLotNo, ...restLotNos] = lotNos;
  if (firstLotNo === undefined) return <>{empty}</>;
  return (
    <span title={lotNos.join('\n')}>
      {restLotNos.length === 0 ? firstLotNo : t.web.summary.lotMore(firstLotNo, restLotNos.length)}
    </span>
  );
};

const ItemCell = ({ itemId, part }: { itemId: number; part: 'code' | 'name' }) => {
  const item = useItem(itemId);
  if (item.data === undefined) return <>{empty}</>;
  const value = part === 'code' ? item.data.itemCode : item.data.itemName;
  return (
    <span className="pqc-web-queue-item">
      <span className="pqc-web-queue-item-name" title={value}>
        {value}
      </span>
    </span>
  );
};

export interface PqcQueueTableProps {
  scrollX?: boolean;
  rows: InspectionQueueRow[];
  onSelect: (inspectionRequestId: number) => void;
  selectedId: number | null;
  empty: React.ReactNode;
}

export const PqcQueueTable = ({
  rows,
  onSelect,
  selectedId,
  empty: emptyContent,
  scrollX = false,
}: PqcQueueTableProps) => {
  const [sort, setSort] = useState<SortState | null>(null);
  const uoms = useUoms();
  const uomCodeOf = (uomId: number): string | undefined =>
    uoms.data?.find((uom) => uom.uomId === uomId)?.uomCode;
  const shown =
    sort === null
      ? rows
      : [...rows].sort((a, b) =>
          sort.direction === 'ascending'
            ? a.requestedAt.localeCompare(b.requestedAt)
            : b.requestedAt.localeCompare(a.requestedAt),
        );
  const columns: Column<InspectionQueueRow>[] = [
    {
      key: 'lot',
      align: 'center',
      header: t.columns.lot,
      width: '240px',
      render: (row) => <LotCell row={row} />,
    },
    {
      key: 'itemCode',
      align: 'start',
      header: t.columns.itemCode,
      width: '140px',
      render: (row) => <ItemCell itemId={row.itemId} part="code" />,
    },
    {
      key: 'itemName',
      align: 'start',
      header: t.columns.itemName,
      width: '200px',
      render: (row) => <ItemCell itemId={row.itemId} part="name" />,
    },
    itemSpecColumn((row) => ({ itemId: row.itemId })),
    {
      key: 'workOrder',
      header: t.columns.workOrder,
      width: '160px',
      align: 'center',
      render: (row) => <WorkOrderCell row={row} />,
    },
    {
      key: 'no',
      align: 'center',
      header: messages.pqcInspection.detail.fields.inspectionRequestNo,
      width: '160px',
      render: (row) => row.inspectionRequestNo,
    },
    {
      key: 'qty',
      align: 'center',
      header: t.columns.targetQty,
      width: '96px',
      render: (row) => {
        const uomCode = uomCodeOf(row.uomId);
        return uomCode === undefined ? String(row.targetQty) : `${row.targetQty} ${uomCode}`;
      },
    },
    {
      key: 'status',
      header: t.columns.status,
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
      header: t.columns.requestedAt,
      width: '160px',
      sortable: true,
      render: (row) => formatPlantDateTime(row.requestedAt) ?? row.requestedAt,
    },
  ];
  return (
    <ListTable
      label={t.queue.caption}
      storageKey="omf-mes:pqc-inspection-register:columns:queue"
      className="pqc-web-queue"
      scrollX={scrollX}
      fitContent={scrollX}
      columns={columns}
      rows={shown}
      getRowId={(row) => String(row.inspectionRequestId)}
      pick={{
        columnKey: 'no',
        currentId: selectedId === null ? null : String(selectedId),
        onPick: (row) => onSelect(row.inspectionRequestId),
      }}
      sort={sort}
      onSortChange={setSort}
      empty={emptyContent}
    />
  );
};
