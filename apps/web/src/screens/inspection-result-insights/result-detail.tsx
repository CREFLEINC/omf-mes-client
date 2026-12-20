import { AlertBanner, Button, Chip, SkeletonText, Tabs } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { itemSpecCell } from '../../patterns/item-spec';
import { lookupDisplayLabelWithInactive } from '../../patterns/lookup-display';
import {
  useInspectionRequestDetail,
  useInspectionResultDetail,
  useMeasurementSummary,
} from './queries';
import { useInspectionPlanVersion, usePlanItemCount } from './history-queries';
import { useSamplingMethodLookup } from './lookups';
import {
  DefectReasonSection,
  LotHistorySection,
  RejectionSection,
  type RejectionSource,
} from './result-history-sections';
import type { ResultLabels } from './result-overview';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { useItemNames } from './item-names';
import { MeasurementSection } from './measurement-section';
import { lotCellOf } from './result-table';
import { useUomCodeOf } from './uoms';

const t = messages.inspectionResultInsights.detail;
const tm = messages.inspectionResultInsights.measurement;
const EMPTY = t.unknown;
const NO_PLAN_VERSION = t.noPlanVersion;
const dateTime = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};
const TYPE_LABELS = new Map<string, string>(
  Object.entries(messages.inspectionResultInsights.inspectionTypes),
);

interface ResultDetailProps {
  inspectionResultId: number;
  labels: ResultLabels;
}

export const ResultDetail = ({ inspectionResultId, labels }: ResultDetailProps) => {
  const detail = useInspectionResultDetail(inspectionResultId);
  const itemNames = useItemNames([detail.data?.itemId]);
  const itemName =
    detail.data?.itemId === undefined ? undefined : itemNames.get(detail.data.itemId);
  const uomCode = useUomCodeOf()(detail.data?.uomId);
  const request = useInspectionRequestDetail(detail.data?.inspectionRequestId ?? null);
  const summary = useMeasurementSummary(inspectionResultId);
  const planVersionId = request.data?.inspectionPlanVersionId ?? null;
  const plan = useInspectionPlanVersion(planVersionId);
  const planItemCount = usePlanItemCount(planVersionId);
  const summaryEmpty = summary.data !== undefined && summary.data.items.length === 0;
  const measurementMissing =
    summaryEmpty && planVersionId !== null && (planItemCount.data ?? 0) > 0;
  const showMeasurementTab = !summaryEmpty || measurementMissing;
  const [extraTab, setExtraTab] = useState<'measurement' | 'history'>('measurement');
  const samplingMethods = useSamplingMethodLookup();
  const samplingMethod =
    request.data === undefined
      ? EMPTY
      : planVersionId === null
        ? NO_PLAN_VERSION
        : plan.data === undefined
          ? EMPTY
          : lookupDisplayLabelWithInactive(samplingMethods, plan.data.samplingMethodCode);
  const lotId = detail.data?.lotId ?? null;
  const planVersion =
    request.data === undefined
      ? EMPTY
      : (request.data.inspectionPlanVersionId ?? null) === null
        ? NO_PLAN_VERSION
        : String(request.data.inspectionPlanVersionId);
  const retry = (label: string, refetch: () => Promise<unknown>) => (
    <Button
      aria-label={t.retryOf(label)}
      size="sm"
      variant="outlined"
      onClick={() => void refetch()}
    >
      {t.retry}
    </Button>
  );
  const judgmentCode = detail.data?.overallJudgmentCode;
  const judgmentTone =
    judgmentCode === 'REJECTED' ? 'error' : judgmentCode === 'ACCEPTED' ? 'success' : 'warning';
  const number = (value: number): string => new Intl.NumberFormat('ko-KR').format(value);
  const headCells: DetailHeadCell[] =
    detail.data === undefined
      ? []
      : [
          {
            key: 'judgment',
            label: t.fields.judgment,
            value: (
              <Chip variant="status" status={judgmentTone} size="sm">
                {lookupDisplayLabelWithInactive(labels.judgment, detail.data.overallJudgmentCode)}
              </Chip>
            ),
          },
          {
            key: 'type',
            label: t.fields.inspectionType,
            value: TYPE_LABELS.get(detail.data.inspectionTypeCode ?? '') ?? EMPTY,
          },
          {
            key: 'request',
            label: t.fields.inspectionRequestNo,
            value: detail.data.inspectionRequestNo ?? EMPTY,
          },
          { key: 'itemCode', label: t.fields.itemCode, value: itemName?.code ?? EMPTY, code: true },
          {
            key: 'itemName',
            label: t.fields.itemName,
            value:
              itemName?.name ?? lookupDisplayLabelWithInactive(labels.item, detail.data.itemId),
            size: 'wide',
          },
          itemSpecCell({ itemId: detail.data.itemId }),
          {
            key: 'inspectedQty',
            label: t.qty.inspected,
            value: `${number(detail.data.inspectedQty)}${uomCode === null ? '' : ` ${uomCode}`}`,
          },
          {
            key: 'judgedQty',
            label: t.fields.judgedQty,
            value: (
              <span className="result-detail-qty-line">
                <span>
                  {t.qty.accepted} {number(detail.data.acceptedQty)}
                </span>
                <span data-tone={detail.data.rejectedQty > 0 ? 'error' : undefined}>
                  {t.qty.rejected} {number(detail.data.rejectedQty)}
                </span>
                <span>
                  {t.qty.held} {number(detail.data.heldQty)}
                </span>
              </span>
            ),
          },
          { key: 'lot', label: t.fields.lotNo, value: lotCellOf(detail.data), size: 'wide' },
          { key: 'at', label: t.inspectedAtLabel, value: dateTime(detail.data.inspectedAt) },
          {
            key: 'method',
            label: t.method,
            value: t.methodValue(samplingMethod, detail.data.inspectionRound),
          },
          { key: 'plan', label: t.fields.planVersion, value: planVersion },
          { key: 'process', label: t.fields.process, value: detail.data.processName ?? EMPTY },
          {
            key: 'inspector',
            label: t.fields.inspector,
            value: detail.data.inspectorName ?? EMPTY,
          },
        ];

  const rejectionSource: RejectionSource =
    lotId !== null
      ? { kind: 'lot', lotId }
      : detail.data?.inboundLotNo != null
        ? {
            kind: 'request',
            nonconformanceId: request.data?.nonconformanceId ?? null,
            isPending: request.isPending,
            isError: request.isError,
            refetch: () => void request.refetch(),
          }
        : { kind: 'none' };

  return (
    <div className="inspection-results-detail">
      {detail.isPending && <SkeletonText lines={3} />}
      {detail.isError && (
        <AlertBanner
          variant="error"
          title={t.failed}
          action={retry(t.failedRetryTarget, detail.refetch)}
        />
      )}
      {!detail.isError && detail.data !== undefined && (
        <>
          <DetailHead label={t.fieldsLabel} cells={headCells} className="result-detail-head" />
        </>
      )}
      <DefectReasonSection inspectionResultId={inspectionResultId} uomCode={uomCode} />
      {detail.data !== undefined && <RejectionSection source={rejectionSource} uomCode={uomCode} />}
      {detail.data !== undefined && (
        <details className="result-detail-extra result-detail-card">
          <summary>{t.extraTitle}</summary>
          <Tabs
            aria-label={t.extraTabs}
            value={showMeasurementTab ? extraTab : 'history'}
            onChange={(value) => setExtraTab(value as 'measurement' | 'history')}
            items={[
              ...(showMeasurementTab
                ? [
                    {
                      value: 'measurement',
                      label: tm.sectionTitle,
                      content: (
                        <>
                          {summary.isPending && <SkeletonText lines={3} />}
                          {summary.isError && (
                            <AlertBanner
                              variant="error"
                              title={t.summaryFailed}
                              action={retry(t.summaryRetryTarget, summary.refetch)}
                            />
                          )}
                          {!summary.isError &&
                            summary.data !== undefined &&
                            (summary.data.items.length === 0 ? (
                              <p className="field-note">{t.summaryMissing}</p>
                            ) : (
                              <MeasurementSection
                                inspectionResultId={inspectionResultId}
                                itemNames={
                                  new Map(
                                    summary.data.items.map((item) => [
                                      item.inspectionItemSpecId,
                                      item.itemName,
                                    ]),
                                  )
                                }
                                judgmentSource={labels.judgment}
                              />
                            ))}
                        </>
                      ),
                    },
                  ]
                : []),
              {
                value: 'history',
                label: t.lotHistoryTitle,
                content: <LotHistorySection lotId={lotId} />,
              },
            ]}
          />
        </details>
      )}
    </div>
  );
};
