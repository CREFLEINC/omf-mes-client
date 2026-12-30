import { type Column, type SortState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';
import { ListTable } from '../../../patterns/list-table';
import type { WorkOrderFact } from '../../work-order/queries';
import { usePlanShifts } from './plan-shifts';
import { formatQty } from './process-model';
import type { OrderWorkOrder } from './queries';
import { LinkedDocsCell } from './release-docs';
import type { ReleaseReviewPlan } from './release-review';
import {
  byWorkDate,
  EquipmentNameCell,
  MoldNameCell,
  monthDay,
  OperationNameCell,
  ResourceNameCell,
  scheduleText,
  useWorkOrderFacts,
} from './release-step';
import { terminalCheckOf, useTerminalDirectory } from './terminal-connections';
import { WorkOrderCancelButton } from './work-order-cancel';
import './release-check.css';
import './release-selection.css';

const t = messages.erpWorkOrderFlow.process.release;

interface Row {
  workOrder: OrderWorkOrder;
  plan: ReleaseReviewPlan | undefined;
  fact: WorkOrderFact | undefined;
  failed: boolean;
}

const timeText = ({ fact, plan }: Row): string => {
  const text = scheduleText(fact);
  if (text === null) return '—';
  const day = `${monthDay(plan?.planDate)} `;
  return text.startsWith(day) ? text.slice(day.length) : text;
};

const warehouseText = ({ fact }: Row): string => {
  const code = fact?.inProcessWarehouse?.code ?? fact?.fgWarehouseCode ?? '—';
  return fact?.fgWarehouseDiffersFromErp === true
    ? t.view.fgWarehouseDiffers(String(fact.erpStorageLocationCode), code)
    : code;
};

export const ReleasedTable = ({
  workOrders,
  plans,
  plantId,
  lineNameOf,
  uomLabelOf,
  statusName,
  onCancelled,
}: {
  workOrders: readonly OrderWorkOrder[];
  plans: readonly ReleaseReviewPlan[];
  plantId: number | undefined;
  lineNameOf: (lineId: number | null) => string;
  uomLabelOf: (uomId: number) => string;
  statusName: (statusCode: string) => string;
  onCancelled: (workOrderNo: string) => Promise<void>;
}) => {
  const [sort, setSort] = useState<SortState | null>({ key: 'workDate', direction: 'ascending' });
  const facts = useWorkOrderFacts(workOrders);
  const directory = useTerminalDirectory(plantId);
  const shifts = usePlanShifts();
  const rows = byWorkDate(
    workOrders.map((workOrder, index): Row => ({
      workOrder,
      plan: plans.find((plan) => plan.productionPlanId === workOrder.productionPlanId),
      fact: facts[index]?.data,
      failed: facts[index]?.isError === true,
    })),
    sort,
    (row) => row.plan?.planDate ?? null,
  );
  const mixedRevisions =
    new Set(rows.map(({ plan }) => `${String(plan?.bomId)}/${String(plan?.routingId)}`)).size > 1;
  const terminalText = (workOrder: OrderWorkOrder): string => {
    const check = terminalCheckOf(directory, workOrder);
    if (check === undefined) return '—';
    if (check.state === 'pending') return t.loadingValue;
    return [
      ...directory
        .linksOf(workOrder)
        .filter(({ terminal }) => terminal.isActive)
        .map(({ terminal }) => terminal.terminalCode),
      ...(check.alerts ?? (check.state === 'warn' ? [t.checks.warn] : [])),
    ].join(', ');
  };
  const withFact = (render: (row: Row & { fact: WorkOrderFact }) => ReactNode) => (row: Row) =>
    row.fact === undefined
      ? row.failed
        ? t.checks.failed
        : t.loadingValue
      : render({ ...row, fact: row.fact });
  const columns: Column<Row>[] = [
    { key: 'rowNo', header: 'No', width: '72px', align: 'end', render: (_row, index) => index + 1 },
    {
      key: 'workDate',
      header: t.view.columns.workDate,
      width: '80px',
      align: 'center',
      sortable: true,
      render: ({ plan }) => monthDay(plan?.planDate) || '—',
    },
    {
      key: 'workOrder',
      header: t.view.cancel.workOrder,
      width: '148px',
      render: ({ workOrder }) => workOrder.workOrderNo,
    },
    {
      key: 'process',
      header: t.view.columns.operation,
      width: '56px',
      render: ({ workOrder }) => <OperationNameCell text={workOrder.operationName} />,
    },
    {
      key: 'shift',
      header: t.view.columns.shift,
      width: '52px',
      render: ({ workOrder }) =>
        workOrder.plannedShiftId == null ? '—' : shifts.shiftName(String(workOrder.plannedShiftId)),
    },
    {
      key: 'time',
      header: t.view.columns.time,
      width: '108px',
      align: 'center',
      render: withFact(timeText),
    },
    {
      key: 'line',
      header: t.line,
      width: '112px',
      render: withFact(({ fact }) => lineNameOf(fact.productionLineId)),
    },
    {
      key: 'equipment',
      header: t.view.columns.equipment,
      width: '72px',
      render: withFact(({ fact }) => <EquipmentNameCell id={fact.plannedEquipmentId} />),
    },
    {
      key: 'mold',
      header: t.view.columns.mold,
      width: '72px',
      render: withFact(({ fact }) => <MoldNameCell id={fact.plannedMoldId} />),
    },
    {
      key: 'quantity',
      header: t.view.columns.qty,
      width: '64px',
      align: 'end',
      render: ({ workOrder }) => `${formatQty(workOrder.orderQty)} ${uomLabelOf(workOrder.uomId)}`,
    },
    {
      key: 'warehouse',
      header: t.view.columns.warehouse,
      width: '84px',
      render: withFact(warehouseText),
    },
    {
      key: 'terminal',
      header: t.checks.columns.terminal,
      width: '84px',
      render: ({ workOrder }) => <ResourceNameCell text={terminalText(workOrder)} />,
    },
    ...(mixedRevisions
      ? [
          {
            key: 'bom',
            header: 'BOM',
            width: '160px',
            render: ({ plan }: Row) => plan?.bomLabel ?? '—',
          },
          {
            key: 'routing',
            header: 'Routing',
            width: '160px',
            render: ({ plan }: Row) => plan?.routingLabel ?? '—',
          },
        ]
      : []),
    {
      key: 'status',
      header: t.view.columns.progress,
      width: '52px',
      render: ({ workOrder }) => statusName(workOrder.statusCode),
    },
    {
      key: 'requests',
      header: t.view.docs.materialRequests,
      width: '100px',
      render: ({ workOrder }) => (
        <LinkedDocsCell workOrderId={workOrder.workOrderId} workOrderNo={workOrder.workOrderNo} />
      ),
    },
    {
      key: 'cancel',
      header: t.view.cancel.button,
      width: '72px',
      align: 'center',
      render: ({ workOrder }) => (
        <WorkOrderCancelButton
          workOrder={workOrder}
          siblingCount={
            workOrders.filter(
              (other) =>
                other.productionPlanId === workOrder.productionPlanId &&
                other.workOrderId !== workOrder.workOrderId,
            ).length
          }
          onDone={onCancelled}
        />
      ),
    },
  ];
  return (
    <section className="pane release-check released-table" aria-label={t.view.targets}>
      <div className="po-board-list-head">
        <h2 className="pane-title">{t.view.targets}</h2>
        <span className="po-board-list-count">{t.count(rows.length)}</span>
      </div>
      <div className="erp-wo-release-selection-table">
        <ListTable
          label={t.view.targets}
          storageKey="omf-mes:production-order:columns:released"
          columns={columns}
          rows={rows}
          getRowId={(row) => String(row.workOrder.workOrderId)}
          sort={sort}
          onSortChange={setSort}
        />
      </div>
    </section>
  );
};
