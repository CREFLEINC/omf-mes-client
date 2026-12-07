import { AlertBanner, Button, Chip, SkeletonText, Tabs } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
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
/* 기준 미등록은 「없는 값」이다 — 「모르는 값」(EMPTY)과 같은 모양으로 그리지 않는다(공유계약 G-9 · client#589). */
const NO_PLAN_VERSION = t.noPlanVersion;
const dateTime = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};
/* 목록의 유형 열과 같은 이름. */
const TYPE_LABELS = new Map<string, string>(
  Object.entries(messages.inspectionResultInsights.inspectionTypes),
);

interface ResultDetailProps {
  inspectionResultId: number;
  labels: ResultLabels;
}

/**
 * 고른 검사 결과의 상세 — 목록 오른쪽 상세 창에 그린다(사용자 2026-12-07 개편 안 A · 종전에는 팝업).
 * 짜임: 상세 정보 격자 표 → 불량 내역 → 부적합 처리 → 접힌 「측정 결과 및 처리 이력」(사용자 2026-12-07 · 표로 compact).
 */
export const ResultDetail = ({ inspectionResultId, labels }: ResultDetailProps) => {
  const detail = useInspectionResultDetail(inspectionResultId);
  const itemNames = useItemNames([detail.data?.itemId]);
  const itemName =
    detail.data?.itemId === undefined ? undefined : itemNames.get(detail.data.itemId);
  /* 수량 뒤 단위 — 검사 결과가 싣는 단위(사용자 2026-11-02). 못 풀면 수량만. */
  const uomCode = useUomCodeOf()(detail.data?.uomId);
  const request = useInspectionRequestDetail(detail.data?.inspectionRequestId ?? null);
  const summary = useMeasurementSummary(inspectionResultId);
  /* 그 회차 검사기준의 샘플링 방식(omf-all-around#85) — 기준이 없는 의뢰는 「기준 없음」이다. */
  const planVersionId = request.data?.inspectionPlanVersionId ?? null;
  const plan = useInspectionPlanVersion(planVersionId);
  const planItemCount = usePlanItemCount(planVersionId);
  /* 측정 요약이 비었을 때 — 기준에 측정 항목이 있으면 누락(안내), 없거나 기준이 없으면 측정 대상이 아니다(영역을 숨긴다). */
  const summaryEmpty = summary.data !== undefined && summary.data.items.length === 0;
  const measurementMissing =
    summaryEmpty && planVersionId !== null && (planItemCount.data ?? 0) > 0;
  /* 측정 탭 — 측정값이 있거나(오류 · 불러오는 중 포함) 기준에 측정 항목이 있는데 비었을 때만 둔다. */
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
  /*
   * 상세 정보는 한 장의 격자 표(공용 DetailHead — 검사 조회·판정 · 입고 관리 상세와 같은 생김새, 사용자 2026-12-07).
   * 종전의 머리 상자 · 네 수량 카드 · 비율 막대 · 접힌 「추가 정보」를 이 표 하나로 합친다.
   */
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
          {
            key: 'inspectedQty',
            label: t.qty.inspected,
            value: `${number(detail.data.inspectedQty)}${uomCode === null ? '' : ` ${uomCode}`}`,
          },
          {
            key: 'judgedQty',
            label: t.fields.judgedQty,
            /* 합격 · 불합격 · 보류를 띄어 한 줄 — 불합격이 있으면 그 칸만 빨강. */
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
          /* 새 흐름 IQC 결과는 입하 LOT 번호 — 목록의 LOT 칸과 같은 값(G2 L9). */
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

  /*
   * 부적합을 찾는 기준 — 옛 방식은 결과가 붙은 LOT, 새 방식 수입검사(입하 LOT 결과)는 그 의뢰의 판정 확정이 만든 부적합 한 건
   * (의뢰 상세 `nonconformanceId`, 사용자 2026-12-07). 둘 다 아니면(PQC 등) LOT 이 없다고 말한다.
   */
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
          {/*
           * 항목별 측정 결과 · 처리 이력은 탭으로 나눈다(사용자 시안 2026-11-02). 측정 대상이 아니면(기준에 측정 항목이 없거나
           * 기준이 없으면) 측정 탭을 두지 않는다. 기준에 측정 항목이 있는데 값이 없으면 「측정값 없음」 한 줄.
           */}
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
