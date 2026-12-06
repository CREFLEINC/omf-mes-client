import { Button, Chip, EmptyState, Icon, Table, useToast, type Column } from '@crefle/web-ui';
import type { InspectionLotForward, InspectionResultSummaryForward } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState, type ReactNode } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { InfoTip } from '../../patterns/info-tip';
import { formatQty } from '../../patterns/package-qty';
import { toApiError } from '../../patterns/request';
import { PlanViewLauncher } from '../iqc-inspection/plan-view-launcher';
import {
  SkippedOverview,
  type SkippedOverviewTab,
  usePlanCode,
} from '../parts-iqc-inspection/skipped-overview';
import { useSamplingRule } from '../iqc-inspection/queries';
import { LotNo } from '../parts-iqc-inspection/lot-match-field';
import { ResultList } from '../parts-iqc-inspection/result-list';
import { QueueLoadErrorBanner } from './load-error-banner';
import {
  defaultMatchOf,
  OPEN_STATUSES,
  overviewOfViews,
  pickedLotViewsOf,
  type PickedLotView,
} from './shipment-oqc';
import { ReplacedDispositions } from './replaced-dispositions';
import { LotJudgmentChip, OverviewChip, portionsText, replacedText } from './shipment-oqc-parts';
import { useShipmentOqcRequest, useShipmentRequestRef } from './shipment-oqc-queries';
import { ShipmentResultDrawer } from './shipment-result-drawer';
import { toStatusBadge } from './status-badge';
import { formatDateTime } from './types';

const s = messages.oqcInspection.shipment;

/** 피킹 LOT 표의 한 줄 — 살아 있는 LOT(판정 대상) 또는 교체된 LOT(이력). */
type LotRow =
  { kind: 'active'; view: PickedLotView } | { kind: 'replaced'; lot: InspectionLotForward };

const lotOfRow = (row: LotRow): InspectionLotForward =>
  row.kind === 'active' ? row.view.lot : row.lot;

export interface ShipmentOqcDetailProps {
  inspectionRequestId: number;
  /** 품목 풀이를 못 했을 때 코드 칸에 보일 표기 글(불러오는 중 · 없음 · 실패). */
  itemLabel: ReactNode;
  /** 품목 이름 · 코드 — 생략 건 요약(IQC 와 같은 틀 · #353)이 이름 · 코드 차례로 쓴다. 못 풀었으면 null. */
  itemParts: { code: string; name: string } | null;
  uomCode: string | null;
  /** 생략 건 상세의 「검사 진행」 뒤 탭(검사 이력 · 시리얼별 검사 이력 · #353). */
  skippedTabs?: SkippedOverviewTab[];
}

/**
 * W-04-03 출하 OQC 새 흐름 상세(피처 010 · 시안 W0403-After · decisions #47) — IQC W-01-01 새 흐름 상세와 같은 짜임.
 *
 * - 대상 정보: 출하 지시서 · 고객 · 품목 · 목표/피킹(초과) · 검사 유형 · 적용 기준 · 의뢰 일시 · 의뢰번호.
 * - 「판정은 출하 완료 때 확정」 안내(확정 단추 없음).
 * - 피킹 LOT 표: LOT 번호 · 피킹 수량 · 창고 · 위치 · 판정 · 적용 검사, 교체된 LOT 은 맨 아래 회색 줄(교체됨 · 근거 · 부적합 번호).
 * - 검사 결과 표(IQC `ResultList` — 검사 수량 · 불량 칸 없이) + 결과 추가 · 수정 드로어. 결과는 지우지 않는다(서버가 받지 않는다).
 *
 * 옛 흐름(대상 LOT 이 있는 의뢰)은 이 부품을 쓰지 않는다 — 지금 화면 그대로(회차 · 수량 · 확정).
 */
export const ShipmentOqcDetail = ({
  inspectionRequestId,
  itemLabel,
  itemParts,
  uomCode,
  skippedTabs,
}: ShipmentOqcDetailProps) => {
  const toast = useToast();
  const query = useShipmentOqcRequest(inspectionRequestId);
  const request = query.data;
  const ref = useShipmentRequestRef(request?.targetId ?? null, request?.itemId ?? 0);
  const planRule = useSamplingRule(request?.inspectionPlanVersionId ?? null);
  const [drawer, setDrawer] = useState<{ editing: InspectionResultSummaryForward | null } | null>(
    null,
  );
  const addBlockedId = useId();
  /* 기준서 번호는 생략 요약만 보인다 — 일반 건은 부르지 않는다. */
  const planCode = usePlanCode(
    request?.statusCode === 'SKIPPED' ? (request.inspectionPlanVersionId ?? null) : null,
  );

  if (query.isError) {
    return (
      <QueueLoadErrorBanner error={toApiError(query.error)} onRetry={() => void query.refetch()} />
    );
  }
  if (request === undefined) return <p className="field-note">{s.drawer.loading}</p>;

  const uom = uomCode ?? '';
  const qty = (value: number): string => `${formatQty(value)} ${uom}`.trim();
  const { active, replaced } = pickedLotViewsOf(request);
  const results = request.results ?? [];
  const overview = overviewOfViews(request.statusCode, active);
  const isOpen = OPEN_STATUSES.includes(request.statusCode);
  const skipped = request.statusCode === 'SKIPPED';
  const pickedTotal = active.reduce((sum, view) => sum + view.lot.lotQty, 0);
  const badge = toStatusBadge(request.statusCode, request.skipBasisCode ?? null);
  const nextSeqNo =
    request.nextResultSeqNo ?? results.reduce((max, result) => Math.max(max, result.seqNo), 0) + 1;
  const refData = ref.data;
  /* 교체한 LOT 마다 서버가 세운 부적합 — 처분 상자로 연다(omf-all-around#354). */
  const replacedNonconformances = replaced.flatMap((lot) => {
    const replacement = refData?.lotOf(lot.lotId)?.replacement ?? null;
    return replacement === null || replacement.nonconformanceId == null
      ? []
      : [
          {
            nonconformanceId: replacement.nonconformanceId,
            nonconformanceNo: replacement.nonconformanceNo ?? String(replacement.nonconformanceId),
          },
        ];
  });
  const shipmentRequestNo = request.shipmentRequestNo ?? refData?.shipmentRequestNo ?? '—';

  /* 생략 건은 IQC 생략 건과 같은 틀 — 입력 · 결과 칸 없이 요약만(사용자 지시 2026-11-23 · #353). */
  if (skipped) {
    return (
      <div className="parts-iqc-detail-body iqc-inbound-detail oqc-shipment-detail">
        <SkippedOverview
          title={messages.partsIqcInspection.skipped.titleOqc}
          {...(skippedTabs === undefined ? {} : { tabs: skippedTabs })}
          itemLabels={{
            code: messages.partsIqcInspection.skipped.itemCode,
            name: messages.partsIqcInspection.skipped.itemName,
          }}
          itemParts={itemParts}
          planCode={planCode}
          planAction={
            request.inspectionPlanVersionId == null ? null : (
              <PlanViewLauncher
                size="sm"
                inspectionPlanVersionId={request.inspectionPlanVersionId}
                label={messages.iqcInspection.detail.openPlan}
              />
            )
          }
          requestNo={request.inspectionRequestNo}
          lotNo={active.map((view) => view.lot.lotNo).join(', ') || '-'}
          lotFacts={[
            { key: 'sr', label: s.facts.shipmentRequest, value: shipmentRequestNo },
            { key: 'customer', label: s.facts.customer, value: refData?.customerName ?? '—' },
            {
              key: 'tp',
              label: s.facts.targetPicked,
              value:
                refData === undefined
                  ? '—'
                  : s.targetPicked(formatQty(refData.targetQty), formatQty(refData.pickedQty), uom),
            },
            { key: 'at', label: s.facts.requestedAt, value: formatDateTime(request.requestedAt) },
          ]}
        />
      </div>
    );
  }

  /*
   * 머리 격자 표(IQC 상세와 같은 모양 · 사용자 지시 2026-12-06 「검사 조회·판정 상세를 입고 관리 상세처럼」) — 세 짝 폭: 의뢰번호 ·
   * 상태 · 출하 지시서 / 품목코드 · 품목명 / 고객 · 목표/피킹 · 검사 유형 / 의뢰 일시 / 적용 기준 + [기준 조회] 한 줄. 종전에는 의뢰번호 ·
   * 상태가 제목 줄이고 값은 칸 사이 세로선 상자였다. 굵게는 품목코드만(식별 번호는 강조하지 않는다).
   */
  const headCells: DetailHeadCell[] = [
    { key: 'no', label: s.facts.request, value: request.inspectionRequestNo },
    {
      key: 'status',
      label: messages.iqcInboundLot.detail.facts.status,
      value: (
        <Chip variant="status" size="sm" status={badge.tone}>
          {badge.label}
        </Chip>
      ),
    },
    { key: 'sr', label: s.facts.shipmentRequest, value: shipmentRequestNo },
    /* 품목은 코드 · 이름 두 칸(품목 표기 분리). 못 풀면 풀이 안내를 코드 칸에 두고 이름 칸은 비운다. */
    {
      key: 'item',
      label: s.facts.itemCode,
      value: itemParts === null ? itemLabel : itemParts.code,
      code: true,
    },
    {
      key: 'itemName',
      label: s.facts.itemName,
      value: itemParts === null ? '—' : itemParts.name,
      size: 'wide',
    },
    { key: 'customer', label: s.facts.customer, value: refData?.customerName ?? '—' },
    {
      key: 'tp',
      label: s.facts.targetPicked,
      value:
        refData === undefined ? (
          '—'
        ) : (
          <span className="oqc-shipment-target">
            {s.targetPicked(formatQty(refData.targetQty), formatQty(refData.pickedQty), uom)}
            {refData.overQty > 0 ? (
              <Chip size="sm" status="info">
                {s.over(formatQty(refData.overQty))}
              </Chip>
            ) : null}
          </span>
        ),
    },
    { key: 'type', label: s.facts.inspectionType, value: s.facts.inspectionTypeValue },
    { key: 'at', label: s.facts.requestedAt, value: formatDateTime(request.requestedAt) },
    {
      key: 'plan',
      label: s.facts.plan,
      size: 'row',
      valueClassName: 'detail-head-action',
      value:
        request.inspectionPlanVersionId == null ? (
          messages.oqcInspection.detail.noPlanVersion
        ) : (
          <>
            <span>
              {planRule.data === undefined
                ? '…'
                : messages.iqcInspection.detail.planVersion(planRule.data.planVersion)}
            </span>
            <PlanViewLauncher
              size="sm"
              inspectionPlanVersionId={request.inspectionPlanVersionId}
              label={messages.iqcInspection.detail.openPlan}
            />
          </>
        ),
    },
  ];

  const lotRows: LotRow[] = [
    ...active.map((view): LotRow => ({ kind: 'active', view })),
    ...replaced.map((lot): LotRow => ({ kind: 'replaced', lot })),
  ];
  const lotColumns: Column<LotRow>[] = [
    {
      key: 'lotNo',
      header: s.lots.columns.lotNo,
      render: (row) =>
        row.kind === 'active' ? (
          <LotNo lotNo={row.view.lot.lotNo} />
        ) : (
          <s className="oqc-shipment-replaced-no">{row.lot.lotNo}</s>
        ),
    },
    {
      key: 'qty',
      align: 'end',
      header: s.lots.columns.qty,
      render: (row) => qty(lotOfRow(row).lotQty),
    },
    {
      key: 'portions',
      header: s.lots.columns.portions,
      render: (row) =>
        row.kind === 'active' ? (
          <span className="parts-iqc-muted">
            {portionsText(refData?.lotOf(row.view.lot.lotId) ?? null)}
          </span>
        ) : (
          <span className="parts-iqc-muted">
            {replacedText(refData?.lotOf(row.lot.lotId) ?? null)}
          </span>
        ),
    },
    {
      key: 'judgment',
      header: s.lots.columns.judgment,
      align: 'center',
      render: (row) =>
        row.kind === 'active' ? (
          <span className="iqc-inbound-chips">
            <LotJudgmentChip code={row.view.judgmentCode} />
            {/* 불합격 LOT 은 PDA 에서 [교체]한다(시안 W0403 ①). */}
            {row.view.judgmentCode === 'REJECTED' ? (
              <span className="parts-iqc-muted">{s.lots.replaceHint}</span>
            ) : null}
          </span>
        ) : (
          <Chip size="sm">{s.lots.replaced}</Chip>
        ),
    },
    {
      key: 'applied',
      header: s.lots.columns.applied,
      align: 'center',
      render: (row) =>
        row.kind === 'replaced'
          ? '—'
          : row.view.appliedSeqNo !== null
            ? s.lots.applied(row.view.appliedSeqNo)
            : row.view.judgmentCode === 'SKIPPED'
              ? '—'
              : s.lots.appliedNone,
    },
  ];

  return (
    <div className="parts-iqc-detail-body iqc-inbound-detail oqc-shipment-detail">
      <DetailHead label={messages.oqcInspection.detail.heading} cells={headCells} />

      {/* 출하 완료로 닫힌 의뢰는 그 사실을 한 줄로(생략은 머리줄 안내). 열린 의뢰의 판정 규칙은 「검사 결과」 제목 옆 ⓘ 로(관리웹 정리 시안 A). */}
      {request.statusCode === 'COMPLETED' && (
        <p className="field-note oqc-shipment-note">
          <Icon name="info" size={16} aria-hidden />
          <span>{s.completed}</span>
        </p>
      )}

      {/* 구획 — 테두리 상자 없이 제목 줄(제목 · 건수 · 오른쪽 값이나 단추)과 표만(IQC 상세와 같다 · 사용자 지시 2026-12-06). */}
      <section className="detail-section" aria-label={s.lots.heading(active.length)}>
        <div className="detail-section-head">
          <h3>{s.lots.title}</h3>
          <span className="detail-section-count">{s.lots.count(active.length)}</span>
          <span className="detail-section-end">
            <OverviewChip overview={overview} />
            <span className="parts-iqc-muted">{s.lots.total(qty(pickedTotal))}</span>
          </span>
        </div>
        {lotRows.length === 0 ? (
          <EmptyState
            size="sm"
            className="oqc-shipment-lots-empty"
            icon={<Icon name="inventory_2" size={20} />}
            title={s.lots.emptyTitle}
            description={s.lots.emptyDescription.map((line, index) => (
              <span key={line}>
                {index > 0 && <br />}
                {line}
              </span>
            ))}
          />
        ) : (
          <div className="wide-table iqc-inbound-table oqc-shipment-lots">
            <Table
              density="compact"
              columns={lotColumns}
              rows={lotRows}
              getRowId={(row) => `${row.kind}-${String(lotOfRow(row).lotId)}`}
              aria-label={s.lots.heading(active.length)}
            />
          </div>
        )}
      </section>

      <section className="detail-section" aria-label={s.results.heading(results.length)}>
        <div className="detail-section-head">
          <h3 className="oqc-shipment-results-title">
            {s.results.title}
            {!skipped && request.statusCode !== 'COMPLETED' && <InfoTip text={s.note} />}
          </h3>
          <span className="detail-section-count">{s.results.count(results.length)}</span>
          {isOpen ? (
            <span className="detail-section-end">
              <Button
                size="md"
                leadingIcon={<Icon name="add" size={18} aria-hidden />}
                disabled={active.length === 0}
                aria-describedby={active.length === 0 ? addBlockedId : undefined}
                onClick={() => setDrawer({ editing: null })}
              >
                {s.results.add}
              </Button>
            </span>
          ) : null}
        </div>
        {isOpen && active.length === 0 ? (
          <p id={addBlockedId} className="field-note">
            {s.results.addBlocked}
          </p>
        ) : null}
        <ResultList
          results={results}
          lots={request.lots ?? []}
          uomCode={uom}
          locked={!isOpen}
          confirmedAt={null}
          busy={false}
          onEdit={(result) => setDrawer({ editing: result })}
          onDelete={() => undefined}
          text={s.results}
          showQuantities={false}
          showConfirmedAt={false}
          showInspectedAt
          columnsStorageKey="omf-mes:oqc-shipment-results:columns"
          canDelete={false}
          inactiveLotIds={replaced.map((lot) => lot.lotId)}
        />
      </section>

      <ReplacedDispositions nonconformances={replacedNonconformances} />

      {drawer !== null && (
        <ShipmentResultDrawer
          inspectionRequestId={request.inspectionRequestId}
          itemId={request.itemId}
          itemParts={itemParts}
          uomId={request.uomId}
          uomCode={uom}
          planVersionId={request.inspectionPlanVersionId}
          views={active}
          results={results}
          editing={drawer.editing}
          seqNo={drawer.editing?.seqNo ?? nextSeqNo}
          preselectedLotIds={drawer.editing === null ? defaultMatchOf(active) : []}
          onClose={() => setDrawer(null)}
          onSaved={(seqNo, edited) => {
            setDrawer(null);
            toast.show({
              variant: 'success',
              description: edited ? s.drawer.updated(seqNo) : s.drawer.added,
            });
          }}
        />
      )}
    </div>
  );
};
