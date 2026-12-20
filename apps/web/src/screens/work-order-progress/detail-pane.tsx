import { AlertBanner, EmptyState } from '@crefle/web-ui';
import type { ReactNode } from 'react';
import { messages } from '@omf-mes/i18n';

import { CrewSections } from './crew-sections';
import { servedDelay } from './delay';
import { toDetailSteps } from './detail-steps';
import type { WorkOrderCrew } from './queries';
import { DelayChip, StatusChip } from './status-chips';
import type { WorkOrder, WorkOrderProgressFact } from './types';
import { FourMInputsPanel, useFourMInputs } from '../four-m-inputs/panel';
import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { InfoEmpty } from '../../patterns/info-facts';
import { itemSpecCell } from '../../patterns/item-spec';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { splitCodeName } from '../../patterns/split-code-name';

import './detail-pane.css';

interface CrewState {
  data: WorkOrderCrew | undefined;
  isLoading: boolean;
  isError: boolean;
}

export interface DetailPaneProps {
  workOrder: WorkOrder | null;
  isSelected: boolean;
  isLoading: boolean;
  isError: boolean;
  itemLabel: (itemIdText: string) => string;
  statusLabel: (statusCode: string) => string;
  lineLabel: (lineIdText: string) => string;
  shiftLabel?: (shiftIdText: string) => string;
  crew: CrewState;
}

const t = messages.workOrderProgress.detail;
const columns = messages.workOrderProgress.list.columns;
const blank = messages.workOrderProgress.list.blank;

const RATE_FORMAT = new Intl.NumberFormat('ko-KR', { style: 'percent', maximumFractionDigits: 1 });
const QTY_FORMAT = new Intl.NumberFormat('ko-KR');

const dateTimeText = (value: string | undefined): string => {
  if (value === undefined || value === '') return blank;

  return formatPlantDateTime(value) ?? value;
};

const textOrBlank = (value: string | null | undefined): ReactNode =>
  value === undefined || value === null || value.trim() === '' ? <InfoEmpty /> : value;

const lineText = (
  lineId: number | undefined,
  lineLabel: (lineIdText: string) => string,
): ReactNode => {
  if (lineId === undefined) return <InfoEmpty />;

  const { code, name } = splitCodeName(lineLabel(String(lineId)), '');
  return name === '' ? code : name;
};

const plannedPeriod = (workOrder: WorkOrder): ReactNode => {
  if (workOrder.plannedStartAt === undefined && workOrder.plannedEndAt === undefined) {
    return <InfoEmpty />;
  }

  const endAt = dateTimeText(workOrder.plannedEndAt);
  const isLate = servedDelay(workOrder) === 'delayed' && workOrder.plannedEndAt !== undefined;

  return (
    <span>
      {t.period(dateTimeText(workOrder.plannedStartAt), '')}
      {isLate ? <span className="work-order-progress-late">{endAt}</span> : endAt}
    </span>
  );
};

const extraQtyCell = (key: string, label: string, value: number | undefined): DetailHeadCell[] =>
  value === undefined || value === 0 ? [] : [{ key, label, value: QTY_FORMAT.format(value) }];

const progressCells = (progress: WorkOrderProgressFact | undefined): DetailHeadCell[] => {
  if (progress === undefined) return [];

  return [
    { key: 'goodQty', label: t.goodQty, value: QTY_FORMAT.format(progress.goodQty) },
    ...(progress.defectQty === undefined
      ? []
      : [{ key: 'defectQty', label: t.defectQty, value: QTY_FORMAT.format(progress.defectQty) }]),
    ...extraQtyCell('holdQty', t.holdQty, progress.holdQty),
    ...extraQtyCell('scrapQty', t.scrapQty, progress.scrapQty),
    ...extraQtyCell('reworkQty', t.reworkQty, progress.reworkQty),
    {
      key: 'achievementRate',
      label: t.achievementRate,
      value: RATE_FORMAT.format(progress.achievementRate),
    },
  ];
};

const DetailSpec = ({
  workOrder,
  itemLabel,
  lineLabel,
  shiftLabel,
  statusLabel,
}: {
  workOrder: WorkOrder;
  itemLabel: (itemIdText: string) => string;
  lineLabel: (lineIdText: string) => string;
  shiftLabel: (shiftIdText: string) => string;
  statusLabel: (statusCode: string) => string;
}) => {
  const item = splitCodeName(itemLabel(String(workOrder.itemId)), blank);
  const hasRemarks = workOrder.remarks !== undefined && workOrder.remarks.trim() !== '';
  const cells: DetailHeadCell[] = [
    { key: 'workOrderNo', label: columns.workOrderNo, value: workOrder.workOrderNo, size: 'wide' },
    {
      key: 'statusCode',
      label: t.statusCode,
      value: (
        <span className="work-order-progress-detail-chips">
          <StatusChip label={statusLabel(workOrder.statusCode)} statusCode={workOrder.statusCode} />
          <DelayChip delay={servedDelay(workOrder) ?? 'onTime'} />
        </span>
      ),
    },
    { key: 'orderQty', label: t.orderQty, value: QTY_FORMAT.format(workOrder.orderQty) },
    { key: 'itemCode', label: columns.itemCode, value: item.code, code: true },
    {
      key: 'process',
      label: t.process,
      value: textOrBlank(workOrder.processName ?? workOrder.routingOperationName),
    },
    {
      key: 'itemName',
      label: columns.itemName,
      value: item.name === '' || item.name === blank ? <InfoEmpty /> : item.name,
      size: 'wide',
    },
    itemSpecCell({ itemId: workOrder.itemId }),
    {
      key: 'productionOrder',
      label: t.productionOrder,
      value: textOrBlank(workOrder.productionOrderNo),
    },
    {
      key: 'productionLine',
      label: columns.productionLine,
      value: lineText(workOrder.productionLineId, lineLabel),
    },
    {
      key: 'equipment',
      label: t.equipment,
      value: textOrBlank(workOrder.plannedEquipmentName ?? workOrder.plannedEquipmentCode),
    },
    {
      key: 'shift',
      label: columns.shift,
      value:
        workOrder.plannedShiftId == null ? (
          <InfoEmpty />
        ) : (
          shiftLabel(String(workOrder.plannedShiftId))
        ),
    },
    { key: 'plannedPeriod', label: t.plannedPeriod, value: plannedPeriod(workOrder), size: 'wide' },
    ...progressCells(workOrder.progress),
    ...(hasRemarks
      ? [
          {
            key: 'remarks',
            label: t.remarks,
            value: <span className="work-order-progress-remarks">{workOrder.remarks}</span>,
            size: 'row' as const,
          },
        ]
      : []),
  ];

  return <DetailHead label={t.title} className="work-order-progress-detail-head" cells={cells} />;
};

const DetailSteps = ({
  workOrder,
  statusLabel,
}: {
  workOrder: WorkOrder;
  statusLabel: (statusCode: string) => string;
}) => (
  <ol aria-label={t.steps} className="work-order-progress-steps">
    {toDetailSteps(workOrder).map((step) => (
      <li
        aria-current={step.state === 'current' ? 'step' : undefined}
        className={`work-order-progress-step is-${step.state}`}
        key={step.code}
      >
        <span aria-hidden="true" className="work-order-progress-step-dot" />
        <span className="work-order-progress-step-name">{statusLabel(step.code)}</span>
        <span className="work-order-progress-step-at">
          {step.at === undefined ? '' : (formatPlantDateTime(step.at) ?? step.at)}
        </span>
      </li>
    ))}
  </ol>
);

const DetailRecords = ({ workOrderId, crew }: { workOrderId: number; crew: CrewState }) => {
  const fourMInputs = useFourMInputs(workOrderId);
  const loaded = crew.isLoading || crew.isError ? undefined : crew.data;
  const isCrewEmpty =
    loaded !== undefined &&
    loaded.sessions.length === 0 &&
    loaded.workerResults.length === 0 &&
    loaded.defectTypes.length === 0 &&
    !loaded.sessionsTruncated &&
    !loaded.resultsTruncated;

  if (crew.isLoading || fourMInputs.isPending) {
    return (
      <p role="status" className="field-note work-order-progress-no-records">
        {t.recordsLoading}
      </p>
    );
  }

  if (isCrewEmpty && fourMInputs.isSuccess && fourMInputs.data.length === 0) {
    return <p className="field-note work-order-progress-no-records">{t.noRecords}</p>;
  }

  return (
    <>
      <CrewSections crew={crew.data} isLoading={crew.isLoading} isError={crew.isError} />

      <FourMInputsPanel workOrderId={workOrderId} />
    </>
  );
};

export const DetailPane = ({
  workOrder,
  isSelected,
  isLoading,
  isError,
  itemLabel,
  statusLabel,
  lineLabel,
  shiftLabel = (shiftIdText) => shiftIdText,
  crew,
}: DetailPaneProps) => {
  if (!isSelected) {
    return <EmptyState size="sm" title={t.pickTitle} description={t.pickDescription} />;
  }

  return (
    <>
      {isLoading && <p role="status">{t.loading}</p>}

      {isError && (
        <div className="banner-slot">
          <AlertBanner variant="error">{t.loadError}</AlertBanner>
        </div>
      )}

      {workOrder !== null && (
        <>
          <DetailSpec
            itemLabel={itemLabel}
            lineLabel={lineLabel}
            shiftLabel={shiftLabel}
            statusLabel={statusLabel}
            workOrder={workOrder}
          />

          <DetailSteps statusLabel={statusLabel} workOrder={workOrder} />

          <DetailRecords crew={crew} workOrderId={workOrder.workOrderId} />
        </>
      )}
    </>
  );
};
