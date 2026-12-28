import type { Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { DetailTable } from './detail-table';
import { useWorkOrderInspections, type WorkOrderInspectionRequest } from './detail-tab-queries';
import { formatQtyNumber } from '../work-order-close/final-close-model';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { IQC_JUDGMENT_GROUP, useCodeNames } from '../../patterns/trace-tree/queries';

const t = messages.workOrderProgress.detail.inspections;
const blank = messages.workOrderProgress.list.blank;

const INSPECTION_TYPE_GROUP = 'INSPECTION_TYPE';
const INSPECTION_REQUEST_STATUS_GROUP = 'INSPECTION_REQUEST_STATUS';

const dateTimeText = (value: string | undefined): string =>
  value === undefined || value === '' ? blank : (formatPlantDateTime(value) ?? value);

export const DetailInspections = ({ workOrderId }: { workOrderId: number }) => {
  const inspections = useWorkOrderInspections(workOrderId);
  const typeName = useCodeNames(INSPECTION_TYPE_GROUP);
  const statusName = useCodeNames(INSPECTION_REQUEST_STATUS_GROUP);
  const judgmentName = useCodeNames(IQC_JUDGMENT_GROUP);

  const columns: Column<WorkOrderInspectionRequest>[] = [
    {
      key: 'requestNo',
      header: t.columns.requestNo,
      align: 'center',
      render: (row) => row.inspectionRequestNo,
    },
    {
      key: 'type',
      header: t.columns.type,
      align: 'center',
      width: '88px',
      render: (row) => typeName(row.inspectionTypeCode),
    },
    {
      key: 'status',
      header: t.columns.status,
      width: '88px',
      align: 'center',
      render: (row) => statusName(row.statusCode),
    },
    {
      key: 'judgment',
      header: t.columns.judgment,
      width: '88px',
      align: 'center',
      render: (row) =>
        row.overallJudgmentCode === undefined || row.overallJudgmentCode === ''
          ? ''
          : judgmentName(row.overallJudgmentCode),
    },
    {
      key: 'targetQty',
      header: t.columns.targetQty,
      align: 'center',
      width: '96px',
      render: (row) => formatQtyNumber(row.targetQty),
    },
    {
      key: 'requestedAt',
      header: t.columns.requestedAt,
      align: 'center',
      width: '140px',
      render: (row) => dateTimeText(row.requestedAt),
    },
    {
      key: 'lastInspectedAt',
      header: t.columns.lastInspectedAt,
      align: 'center',
      width: '140px',
      render: (row) => dateTimeText(row.lastInspectedAt),
    },
  ];

  return (
    <DetailTable
      title={t.heading}
      storageKey="omf-mes:work-order-progress:columns:inspections"
      rows={inspections.data ?? []}
      getRowId={(row) => String(row.inspectionRequestId)}
      loadingText={t.loading}
      emptyText={t.empty}
      isPending={inspections.isPending}
      error={inspections.error}
      onRetry={() => void inspections.refetch()}
      columns={columns}
    />
  );
};
