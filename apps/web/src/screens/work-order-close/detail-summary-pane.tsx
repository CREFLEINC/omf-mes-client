import { Chip, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { JSX, ReactNode } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { itemSpecCell } from '../../patterns/item-spec';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { splitCodeName } from '../../patterns/split-code-name';
import type { WorkOrderCloseCompletionJudgment } from './close-readiness';
import type { WorkOrderCloseDetailFact } from './queries';

const t = messages.workOrderClose.detailSummary;

const JUDGMENT_STATUS = {
  UNDER: 'error',
  OVER: 'warning',
  NORMAL: 'success',
} as const satisfies Record<WorkOrderCloseCompletionJudgment, 'error' | 'warning' | 'success'>;

export type WorkOrderCloseDetailSummaryState =
  | { kind: 'CHECKING' }
  | { kind: 'UNAVAILABLE'; content: ReactNode }
  | { kind: 'RESOLVED'; detail: WorkOrderCloseDetailFact; unitLabel: string | null };

export interface WorkOrderCloseDetailSummaryPaneProps {
  state: WorkOrderCloseDetailSummaryState;
  statusLabel?: (statusCode: string) => string;
  lineLabel?: (productionLineId: number) => string;
  itemLabel?: string | null;
}

const QTY_FORMAT = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 });
const quantity = (value: number): string => QTY_FORMAT.format(value);

const formatAchievementRate = (rate: number): string =>
  `${new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1, useGrouping: false }).format(rate * 100)}${t.units.percent}`;

const blankOr = (value: string | null | undefined): string =>
  value === null || value === undefined || value.trim() === '' ? t.values.blank : value;

const plannedPeriod = (detail: WorkOrderCloseDetailFact): ReactNode => {
  const start = formatPlantDateTime(detail.plannedStartAt);
  const end = formatPlantDateTime(detail.plannedEndAt);
  if (start === null && end === null) return t.values.blank;
  return <span>{`${start ?? t.values.blank} ~ ${end ?? t.values.blank}`}</span>;
};

const extraQtyCell = (key: string, label: string, value: number | undefined): DetailHeadCell[] =>
  value === undefined || value === 0 ? [] : [{ key, label, value: quantity(value) }];

const quantityOrUnknown = (value: number | undefined): string =>
  value === undefined ? t.values.notConfirmed : quantity(value);

const varianceCell = (varianceQty: number | undefined): DetailHeadCell[] => {
  if (varianceQty === undefined || varianceQty === 0) return [];
  return [
    {
      key: 'varianceQty',
      label: varianceQty > 0 ? t.fields.shortfallQty : t.fields.overageQty,
      value: <span className="work-order-close-variance">{quantity(Math.abs(varianceQty))}</span>,
    },
  ];
};

const progressCells = (detail: WorkOrderCloseDetailFact): DetailHeadCell[] => {
  const progress = detail.progress;
  if (progress === null) {
    return [{ key: 'progress', label: t.fields.progress, value: t.values.notConfirmed }];
  }

  return [
    {
      key: 'judgment',
      label: t.fields.judgment,
      value: (
        <Chip variant="status" status={JUDGMENT_STATUS[progress.completionJudgmentCode]} size="sm">
          {t.judgments[progress.completionJudgmentCode]}
        </Chip>
      ),
    },
    { key: 'goodQty', label: t.fields.goodQty, value: quantity(progress.goodQty) },
    { key: 'defectQty', label: t.fields.defectQty, value: quantityOrUnknown(progress.defectQty) },
    ...extraQtyCell('holdQty', t.fields.holdQty, progress.holdQty),
    ...extraQtyCell('scrapQty', t.fields.scrapQty, progress.scrapQty),
    ...extraQtyCell('reworkQty', t.fields.reworkQty, progress.reworkQty),
    ...varianceCell(progress.varianceQty),
    {
      key: 'achievementRate',
      label: t.fields.achievementRate,
      value: formatAchievementRate(progress.achievementRate),
    },
  ];
};

export const WorkOrderCloseDetailSummaryPane = ({
  state,
  statusLabel = (statusCode) => statusCode,
  lineLabel,
  itemLabel = null,
}: WorkOrderCloseDetailSummaryPaneProps): JSX.Element => {
  if (state.kind === 'CHECKING') {
    return (
      <div aria-label={t.loading} role="status">
        <SkeletonText lines={4} />
      </div>
    );
  }

  if (state.kind === 'UNAVAILABLE') return <>{state.content}</>;

  const { detail, unitLabel } = state;
  const unit =
    unitLabel === null || unitLabel.trim() === '' ? t.values.unitNotConfirmed : unitLabel;
  const fallbackItem = splitCodeName(itemLabel ?? '', t.values.blank);
  const voided = detail.preIssuedLots?.withoutResultCount ?? 0;
  const cells: DetailHeadCell[] = [
    { key: 'workOrderNo', label: t.fields.workOrderNo, value: detail.workOrderNo, size: 'wide' },
    { key: 'statusCode', label: t.fields.statusCode, value: statusLabel(detail.statusCode) },
    {
      key: 'orderQty',
      label: t.fields.orderQty,
      value: `${quantity(detail.orderQty)} ${unit}`,
    },
    {
      key: 'itemCode',
      label: t.fields.itemCode,
      value: blankOr(detail.itemCode ?? fallbackItem.code),
      code: true,
    },
    {
      key: 'productionOrder',
      label: t.fields.productionOrder,
      value: blankOr(detail.productionOrderNo),
    },
    {
      key: 'itemName',
      label: t.fields.itemName,
      value: blankOr(detail.itemName ?? fallbackItem.name),
      size: 'wide',
    },
    itemSpecCell({ itemId: detail.itemId }),
    {
      key: 'productionLine',
      label: t.fields.productionLine,
      value:
        detail.productionLineId === null || lineLabel === undefined
          ? t.values.blank
          : lineLabel(detail.productionLineId),
    },
    {
      key: 'plannedPeriod',
      label: t.fields.plannedPeriod,
      value: plannedPeriod(detail),
      size: 'wide',
    },
    ...progressCells(detail),
    ...(voided === 0 || detail.statusCode === 'CANCELLED'
      ? []
      : [
          {
            key: 'voidedLots',
            label: t.fields.voidedLots,
            value: `${String(voided)}${t.units.count}`,
          },
        ]),
  ];

  return <DetailHead label={t.pane} className="work-order-close-head" cells={cells} />;
};
