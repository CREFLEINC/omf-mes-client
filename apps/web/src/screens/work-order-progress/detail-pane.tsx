import { AlertBanner, Chip, EmptyState, Tabs } from '@crefle/web-ui';
import type { ReactNode } from 'react';
import { messages } from '@omf-mes/i18n';

import { CrewSections } from './crew-sections';
import { servedDelay } from './delay';
import { DetailClose } from './detail-close';
import { awaitsSettlement, closeCheckCount } from './detail-close-model';
import { DetailInputs } from './detail-inputs';
import { distinctLotIds, hasShortage } from './detail-inputs-model';
import { DetailIssues } from './detail-issues';
import { DetailQuality } from './detail-quality';
import { toDetailSteps } from './detail-steps';
import { useWorkOrderConsumptions, useWorkOrderIssueRequests } from './detail-tab-queries';
import { DETAIL_TABS, type DetailTab } from './filters';
import type { WorkOrderCrew } from './queries';
import { DelayChip, StatusChip } from './status-chips';
import type { WorkOrder, WorkOrderProgressFact } from './types';
import { useWorkOrderFinalClosePreview } from '../work-order-close/queries';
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
  tab: DetailTab;
  onTabChange: (tab: DetailTab) => void;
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

const knownItemCode = (label: string): string => {
  const item = splitCodeName(label, '');
  return item.name === '' ? '' : item.code;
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

const tabCount = (count: number | undefined): ReactNode =>
  count === undefined || count === 0 ? undefined : (
    <span className="detail-section-count">{QTY_FORMAT.format(count)}</span>
  );

const DetailTitle = ({
  workOrder,
  itemLabel,
  statusLabel,
}: {
  workOrder: WorkOrder;
  itemLabel: (itemIdText: string) => string;
  statusLabel: (statusCode: string) => string;
}) => {
  const item = splitCodeName(itemLabel(String(workOrder.itemId)), '');
  const progress = workOrder.progress;

  return (
    <div className="work-order-progress-detail-title">
      <h2 className="pane-title">{workOrder.workOrderNo}</h2>
      <span className="work-order-progress-detail-chips">
        <StatusChip statusCode={workOrder.statusCode} label={statusLabel(workOrder.statusCode)} />
        <DelayChip delay={servedDelay(workOrder) ?? 'onTime'} />
      </span>
      {item.name !== '' && <span>{item.code}</span>}
      {item.name !== '' && (
        <span className="work-order-progress-detail-title-name">{item.name}</span>
      )}
      <dl className="work-order-progress-detail-title-qty">
        <div>
          <dt>{columns.orderQty}</dt>
          <dd>{QTY_FORMAT.format(workOrder.orderQty)}</dd>
        </div>
        {progress !== undefined && (
          <>
            <div>
              <dt>{t.goodQty}</dt>
              <dd>{QTY_FORMAT.format(progress.goodQty)}</dd>
            </div>
            {progress.defectQty !== undefined && (
              <div>
                <dt>{t.defectQty}</dt>
                <dd className={progress.defectQty > 0 ? 'work-order-progress-late' : undefined}>
                  {QTY_FORMAT.format(progress.defectQty)}
                </dd>
              </div>
            )}
            <div>
              <dt>{t.achievementRate}</dt>
              <dd>{RATE_FORMAT.format(progress.achievementRate)}</dd>
            </div>
          </>
        )}
      </dl>
    </div>
  );
};

const PRODUCING_STATUSES: readonly string[] = ['RELEASED', 'IN_PROGRESS', 'SUSPENDED'];

const DetailTabs = ({
  workOrder,
  itemCode,
  spec,
  statusLabel,
  crew,
  tab,
  onTabChange,
}: {
  workOrder: WorkOrder;
  itemCode: string;
  spec: ReactNode;
  statusLabel: (statusCode: string) => string;
  crew: CrewState;
  tab: DetailTab;
  onTabChange: (tab: DetailTab) => void;
}) => {
  const needsPreview =
    tab === 'inputs' ||
    tab === 'close' ||
    awaitsSettlement(workOrder) ||
    PRODUCING_STATUSES.includes(workOrder.statusCode);
  const preview = useWorkOrderFinalClosePreview(needsPreview ? workOrder.workOrderId : null);
  const consumptions = useWorkOrderConsumptions(workOrder.workOrderId);
  const issueRequests = useWorkOrderIssueRequests(workOrder.workOrderId);
  const lostMaterials = preview.data?.lostMaterialShortages ?? [];
  const isShort = lostMaterials.length > 0 || hasShortage(issueRequests.data ?? []);
  const closeChecks = closeCheckCount(preview.data);
  const loadedCrew = crew.isLoading || crew.isError ? undefined : crew.data;

  return (
    <Tabs
      className="work-order-progress-detail-tabs"
      size="md"
      aria-label={t.tabs.label}
      value={tab}
      onChange={(next) => onTabChange(DETAIL_TABS.find((each) => each === next) ?? 'info')}
      items={[
        {
          value: 'info',
          label: t.tabs.info,
          content:
            tab === 'info' ? (
              <div className="work-order-progress-tab-body">
                {spec}
                <DetailSteps statusLabel={statusLabel} workOrder={workOrder} />
              </div>
            ) : null,
        },
        {
          value: 'results',
          label: t.tabs.results,
          badge: tabCount(loadedCrew?.resultCount),
          content:
            tab === 'results' ? (
              <div className="work-order-progress-tab-body">
                <CrewSections
                  crew={crew.data}
                  isError={crew.isError}
                  isLoading={crew.isLoading}
                  show="results"
                />
              </div>
            ) : null,
        },
        {
          value: 'inputs',
          label: t.tabs.inputs,
          badge: tabCount(
            consumptions.data === undefined ? undefined : distinctLotIds(consumptions.data).length,
          ),
          content:
            tab === 'inputs' ? (
              <DetailInputs consumptions={consumptions} preview={preview} />
            ) : null,
        },
        {
          value: 'issues',
          label: t.tabs.issues,
          badge: isShort ? (
            <>
              {tabCount(issueRequests.data?.length)}
              <Chip size="sm" status="warning" variant="status">
                {t.tabs.shortage}
              </Chip>
            </>
          ) : (
            tabCount(issueRequests.data?.length)
          ),
          content:
            tab === 'issues' ? (
              <DetailIssues
                lostMaterials={lostMaterials}
                requests={issueRequests}
                workOrderId={workOrder.workOrderId}
                workOrderNo={workOrder.workOrderNo}
              />
            ) : null,
        },
        {
          value: 'quality',
          label: t.tabs.quality,
          badge: tabCount(workOrder.progress?.defectQty),
          content:
            tab === 'quality' ? (
              <DetailQuality
                crew={{ crew: crew.data, isError: crew.isError, isLoading: crew.isLoading }}
                workOrderId={workOrder.workOrderId}
              />
            ) : null,
        },
        {
          value: 'close',
          label: t.tabs.close,
          badge:
            closeChecks > 0 ? (
              <Chip size="sm" status="warning" variant="status">
                {t.tabs.closeChecks(closeChecks)}
              </Chip>
            ) : undefined,
          content:
            tab === 'close' ? (
              <DetailClose itemCode={itemCode} preview={preview} workOrder={workOrder} />
            ) : null,
        },
      ]}
    />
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
  tab,
  onTabChange,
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
          <DetailTitle itemLabel={itemLabel} statusLabel={statusLabel} workOrder={workOrder} />

          <DetailTabs
            crew={crew}
            spec={
              <DetailSpec
                itemLabel={itemLabel}
                lineLabel={lineLabel}
                shiftLabel={shiftLabel}
                statusLabel={statusLabel}
                workOrder={workOrder}
              />
            }
            itemCode={knownItemCode(itemLabel(String(workOrder.itemId)))}
            statusLabel={statusLabel}
            tab={tab}
            workOrder={workOrder}
            onTabChange={onTabChange}
          />
        </>
      )}
    </>
  );
};
