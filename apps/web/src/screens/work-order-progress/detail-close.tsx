import { Chip, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { UseQueryResult } from '@tanstack/react-query';
import { Link } from 'react-router';

import { closeBlockerLines, isListedInWorkOrderClose } from './detail-close-model';
import { DetailSection, DetailTable } from './detail-table';
import type { WorkOrder } from './types';
import { workOrderCloseEntryHref } from '../work-order-close/entry';
import { formatQtyNumber, judgementOf } from '../work-order-close/final-close-model';
import type { WorkOrderFinalClosePreview } from '../work-order-close/queries';
import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { formatPlantDateTime } from '../../patterns/plant-time';

const t = messages.workOrderProgress.detail.close;
const reconcile = messages.workOrderProgress.detail.reconcile;
const reconcileColumns = messages.workOrderClose.finalClose.columns;
const finalizeChips = messages.workOrderClose.candidateList.finalizeChips;
const blockerNames = messages.workOrderClose.candidateList.consumptionChips;
const blank = messages.workOrderProgress.list.blank;

type PreviewMaterial = WorkOrderFinalClosePreview['materials'][number];
type QtyKey =
  | 'expectedQty'
  | 'issuedQty'
  | 'transferredInQty'
  | 'transferredOutQty'
  | 'returnedQty'
  | 'scrappedQty'
  | 'filledQty'
  | 'actualQty';

const OPTIONAL_QTY_KEYS: readonly QtyKey[] = [
  'transferredInQty',
  'transferredOutQty',
  'scrappedQty',
  'filledQty',
];

const QTY_COLUMNS: readonly (readonly [QtyKey, string])[] = [
  ['expectedQty', reconcileColumns.expected],
  ['issuedQty', reconcileColumns.issued],
  ['transferredInQty', reconcileColumns.transferredIn],
  ['transferredOutQty', reconcileColumns.transferredOut],
  ['returnedQty', reconcileColumns.returned],
  ['scrappedQty', reconcileColumns.scrapped],
  ['filledQty', reconcileColumns.filled],
  ['actualQty', reconcileColumns.actual],
];

export const reconcileQtyKeys = (materials: readonly PreviewMaterial[]): QtyKey[] =>
  QTY_COLUMNS.map(([key]) => key).filter(
    (key) =>
      !OPTIONAL_QTY_KEYS.includes(key) || materials.some((material) => (material[key] ?? 0) !== 0),
  );

const reconcileTableColumns = (
  materials: readonly PreviewMaterial[],
): Column<PreviewMaterial>[] => {
  const shown = reconcileQtyKeys(materials);

  return [
    {
      key: 'itemCode',
      header: reconcileColumns.itemCode,
      width: '120px',
      render: (material) => material.itemCode,
    },
    {
      key: 'itemName',
      header: reconcileColumns.itemName,
      render: (material) => <span data-width-skip>{material.itemName}</span>,
    },
    {
      key: 'unit',
      header: reconcileColumns.unit,
      align: 'center',
      width: '56px',
      render: (material) => material.uomCode,
    },
    ...QTY_COLUMNS.filter(([key]) => shown.includes(key)).map(
      ([key, header]): Column<PreviewMaterial> => ({
        key,
        header,
        align: 'center',
        width: '88px',
        render: (material) => {
          const qty = material[key];
          return qty === null ? blank : formatQtyNumber(qty);
        },
      }),
    ),
    {
      key: 'diff',
      header: reconcileColumns.diff,
      width: '96px',
      align: 'center',
      render: (material) => {
        const judgement = judgementOf(material);

        return (
          <Chip size="sm" status={judgement.tone} variant="status">
            {judgement.text}
          </Chip>
        );
      },
    },
  ];
};

const closeCells = (
  workOrder: WorkOrder,
  preview: WorkOrderFinalClosePreview,
): DetailHeadCell[] => {
  const blockers = closeBlockerLines(preview);

  return [
    {
      key: 'resultClose',
      label: t.resultClose,
      value: preview.closed ? (
        <span className="work-order-progress-detail-chips">
          <Chip size="sm" status="success" variant="status">
            {t.closed}
          </Chip>
          {workOrder.closedAt === undefined
            ? null
            : (formatPlantDateTime(workOrder.closedAt) ?? workOrder.closedAt)}
        </span>
      ) : (
        <Chip size="sm" status="idle" variant="status">
          {t.notClosed}
        </Chip>
      ),
      size: 'row',
    },
    {
      key: 'settlement',
      label: t.settlement,
      value: (
        <Chip size="sm" status={preview.finalized ? 'success' : 'idle'} variant="status">
          {preview.finalized ? finalizeChips.finalized : finalizeChips.notFinalized}
        </Chip>
      ),
      size: 'row',
    },
    {
      key: 'openSessions',
      label: t.openSessions,
      value:
        preview.openSessionCount > 0 ? (
          <span className="work-order-progress-late">
            {t.openSessionCount(preview.openSessionCount)}
          </span>
        ) : (
          t.noOpenSessions
        ),
      size: 'row',
    },
    ...(preview.autoFinalizeOn === null || preview.finalized
      ? []
      : [
          {
            key: 'autoFinalizeOn',
            label: t.autoFinalizeOn,
            value: preview.autoFinalizeOn,
            size: 'row' as const,
          },
        ]),
    ...blockers.map((line, index): DetailHeadCell => ({
      key: `blocker-${line.code}`,
      label: index === 0 ? t.blockers : '',
      value: (
        <span className="work-order-progress-detail-chips">
          <Chip size="sm" status="warning" variant="status">
            {blockerNames[line.code]}
          </Chip>
          {line.lotNos.length > 0 && t.lots(line.lotNos.join(', '))}
        </span>
      ),
      size: 'row',
    })),
  ];
};

export interface DetailCloseProps {
  workOrder: WorkOrder;
  itemCode: string;
  preview: UseQueryResult<WorkOrderFinalClosePreview>;
}

export const DetailClose = ({ workOrder, itemCode, preview }: DetailCloseProps) => {
  const materials = preview.data?.materials ?? [];
  const retry = (): void => void preview.refetch();

  return (
    <div className="work-order-progress-tab-body">
      <div className="work-order-progress-tab-pair" data-ratio="wide-first">
        <DetailTable
          title={reconcile.heading}
          storageKey="omf-mes:work-order-progress:columns:reconcile"
          rows={materials}
          getRowId={(material) => String(material.itemId)}
          loadingText={t.loading}
          emptyText={reconcile.empty}
          isPending={preview.isPending}
          error={preview.error}
          onRetry={retry}
          columns={reconcileTableColumns(materials)}
        />

        <DetailSection
          title={t.heading}
          action={
            isListedInWorkOrderClose(workOrder.statusCode) ? (
              <Link
                className="action-link-button work-order-progress-section-action"
                to={workOrderCloseEntryHref({
                  workOrderId: workOrder.workOrderId,
                  plannedStartAt: workOrder.plannedStartAt,
                  itemCode,
                })}
              >
                {t.openWorkOrderClose}
              </Link>
            ) : undefined
          }
        >
          {preview.data === undefined ? (
            preview.isError ? null : (
              <p role="status" className="field-note">
                {t.loading}
              </p>
            )
          ) : (
            <DetailHead
              label={t.heading}
              className="work-order-progress-detail-head"
              cells={closeCells(workOrder, preview.data)}
            />
          )}
        </DetailSection>
      </div>
    </div>
  );
};
