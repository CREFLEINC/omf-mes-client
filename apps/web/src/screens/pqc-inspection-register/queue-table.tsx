import { Chip, Table, type Column, type SortState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { toStatusBadge } from '../oqc-inspection/status-badge';
import type { InspectionQueueRow } from '../oqc-inspection/types';
import { useUoms } from '../pqc-inspection/queries';
import { useItem, useLotDetail } from '../production-result/flow-queries';
import { useTargetLots, useWorkOrder } from '../production-result/queries';

const t = messages.pqcInspectionRegister;
const empty = messages.pqcInspection.emptyValue;

const LOT_TARGET = 'LOT';

const WorkOrderCell = ({ row }: { row: InspectionQueueRow }) => {
  const workOrder = useWorkOrder(row.targetTypeCode === LOT_TARGET ? null : row.targetId);
  const workOrderNo = workOrder.data?.workOrderNo;
  return <span title={workOrderNo}>{workOrderNo ?? empty}</span>;
};

const VOIDED_LIFECYCLE = 'VOIDED';

const LotCell = ({ row }: { row: InspectionQueueRow }) => {
  const isLotTarget = row.targetTypeCode === LOT_TARGET;
  const lot = useLotDetail(isLotTarget ? row.targetId : null);
  const lots = useTargetLots(isLotTarget ? null : row.targetId);
  if (isLotTarget) {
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
      align: 'start',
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
    {
      key: 'workOrder',
      header: t.columns.workOrder,
      width: '160px',
      render: (row) => <WorkOrderCell row={row} />,
    },
    {
      key: 'no',
      align: 'start',
      header: messages.pqcInspection.detail.fields.inspectionRequestNo,
      width: '160px',
      render: (row) => (
        <span
          title={row.inspectionRequestNo}
          data-row-pick
          aria-current={row.inspectionRequestId === selectedId ? 'true' : undefined}
        >
          {row.inspectionRequestNo}
        </span>
      ),
    },
    {
      key: 'qty',
      align: 'end',
      header: t.columns.targetQty,
      width: '96px',
      render: (row) => {
        const uomCode = uomCodeOf(row.uomId);
        return uomCode === undefined ? String(row.targetQty) : `${row.targetQty} ${uomCode}`;
      },
    },
    {
      key: 'status',
      align: 'center',
      header: t.columns.status,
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
      header: t.columns.requestedAt,
      width: '160px',
      sortable: true,
      render: (row) => formatPlantDateTime(row.requestedAt) ?? row.requestedAt,
    },
  ];
  const ordered = useColumnOrder('omf-mes:pqc-inspection-register:columns:queue:order', columns);
  const resizable = useColumnWidths('omf-mes:pqc-inspection-register:columns:queue', ordered, {
    fitContent: scrollX,
  });
  const fit = useFitColumns(resizable.columns, { scrollX });

  return (
    <div
      ref={fit.ref}
      className="pqc-web-queue inspection-queue-table cells-start"
      style={resizable.style}
      onClick={(event) => {
        const row = (event.target as Element).closest('tbody tr');
        if (row === null || row.parentElement === null) return;
        const index = Array.from(row.parentElement.children).indexOf(row);
        const picked = shown[index];
        if (picked !== undefined) onSelect(picked.inspectionRequestId);
      }}
    >
      <Table
        caption={<span className="visually-hidden">{t.queue.caption}</span>}
        density="compact"
        columns={fit.columns}
        rows={shown}
        sort={sort}
        onSortChange={setSort}
        getRowId={(row) => String(row.inspectionRequestId)}
        empty={emptyContent}
      />
    </div>
  );
};
