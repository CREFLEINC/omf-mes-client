import { Button, Chip, EmptyState, Icon, Table, useToast, type Column } from '@crefle/web-ui';
import type { InspectionLotForward, InspectionResultSummaryForward } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useId, useState, type ReactNode } from 'react';

import { DetailHead, type DetailHeadCell } from '../../patterns/detail-head';
import { InfoTip } from '../../patterns/info-tip';
import { itemSpecCell } from '../../patterns/item-spec';
import { formatQty } from '../../patterns/package-qty';
import { toApiError } from '../../patterns/request';
import { PlanViewLauncher } from '../iqc-inspection/plan-view-launcher';
import { SkippedOverview, usePlanCode } from '../parts-iqc-inspection/skipped-overview';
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
import { ShipmentChangeReasons } from './shipment-change-reasons';
import { ShipmentResultDrawer } from './shipment-result-drawer';
import { toStatusBadge } from './status-badge';
import { formatDateTime } from './types';

const s = messages.oqcInspection.shipment;

type LotRow =
  { kind: 'active'; view: PickedLotView } | { kind: 'replaced'; lot: InspectionLotForward };

const lotOfRow = (row: LotRow): InspectionLotForward =>
  row.kind === 'active' ? row.view.lot : row.lot;

export interface ShipmentOqcDetailProps {
  inspectionRequestId: number;
  itemLabel: ReactNode;
  itemParts: { code: string; name: string } | null;
  uomCode: string | null;
}

export const ShipmentOqcDetail = ({
  inspectionRequestId,
  itemLabel,
  itemParts,
  uomCode,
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
  // [검사 결과 추가]는 판정을 아직 고르지 않은 마지막 결과면 이어 고치고, 판정이 있으면 새 결과(재검)다 — IQC 와 같다.
  // 결과 표의 연필 열은 없앴다(#493 · 사용자 결정 2026-12-14).
  const lastResult = results.reduce<(typeof results)[number] | null>(
    (last, result) => (last === null || result.seqNo > last.seqNo ? result : last),
    null,
  );
  const latestResult = (lastResult?.overallJudgmentCode ?? '') === '' ? lastResult : null;
  const refData = ref.data;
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

  if (skipped) {
    return (
      <div className="parts-iqc-detail-body iqc-inbound-detail oqc-shipment-detail">
        <SkippedOverview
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
    itemSpecCell({ itemCode: itemParts?.code }),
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
      render: (row) =>
        row.kind === 'active' ? (
          <span className="iqc-inbound-chips">
            <LotJudgmentChip code={row.view.judgmentCode} />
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
          : row.view.acceptedByLotOqc
            ? s.lots.appliedLotOqc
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

      {request.statusCode === 'COMPLETED' && (
        <p className="field-note oqc-shipment-note">
          <Icon name="info" size={16} aria-hidden />
          <span>{s.completed}</span>
        </p>
      )}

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
                onClick={() => setDrawer({ editing: latestResult })}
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
          onEdit={() => undefined}
          onDelete={() => undefined}
          showActions={false}
          text={s.results}
          showQuantities={false}
          showConfirmedAt={false}
          showInspectedAt
          columnsStorageKey="omf-mes:oqc-shipment-results:columns"
          canDelete={false}
          inactiveLotIds={replaced.map((lot) => lot.lotId)}
        />
        <ShipmentChangeReasons results={results} />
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
