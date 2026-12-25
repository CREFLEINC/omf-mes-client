import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { useInspectionGuide } from '../../patterns/inspection-guide';
import { formatQty } from '../../patterns/package-qty';
import { listDateTimeText } from '../../patterns/pop-list-order';
import { PuButton, PuChip, PuDialog, PuKv } from '../../patterns/pop-uniform';
import { labelOfCode, type CodeOption } from '../oqc-inspection/code-options';
import {
  formatDateTime,
  orderedRounds,
  type InspectionRequestDetail,
  type InspectionResultRound,
} from '../oqc-inspection/types';
import { judgmentTone } from './judgment';
import { lotNoOfRequest } from './lot-model';
import { usePlanVersion } from '../parts-iqc-inspection/queries';
import { withUom } from '../oqc-inspection/uom-lookup';
import { PopWorkHead, type PopFact } from './work-parts';

const t = messages.popOqcInspection.detail;
const r = messages.popOqcInspection.result;
const hub = messages.common.inspectionHub;
const emptyValue = messages.oqcInspection.queue.emptyValue;

export const usePlanView = (inspectionRequestId: number, planId: number | null) => {
  const planVersion = usePlanVersion(planId).data;
  const guides = useInspectionGuide(inspectionRequestId).data ?? [];

  return {
    guides,
    label:
      planId === null
        ? t.noPlanVersion
        : planVersion === undefined
          ? t.idValue(planId)
          : t.planVersion(planVersion.planVersion),
    canView: planId !== null || guides.length > 0,
  };
};

export interface PopRequestBandProps {
  detail: InspectionRequestDetail;
  itemName?: string;
  history?: InspectionResultRound[];
  judgmentOptions: readonly CodeOption[];
  uom: string | null;
}

export const PopRequestBand = ({
  detail,
  itemName,
  history,
  judgmentOptions,
  uom,
}: PopRequestBandProps) => {
  const [planOpen, setPlanOpen] = useState(false);
  const lotNo = lotNoOfRequest(detail);
  const lotFallback = detail.lotId === null ? emptyValue : t.idValue(detail.lotId);
  const typeLabel = t.targetTypes[detail.targetTypeCode] ?? detail.targetTypeCode;
  const planId = detail.inspectionPlanVersionId;
  const plan = usePlanView(detail.inspectionRequestId, planId);
  const itemCode = detail.itemCode ?? t.idValue(detail.itemId);

  const facts: PopFact[] = [
    { label: t.fields.requestNo, value: detail.inspectionRequestNo },
    { label: t.fields.targetQty, value: withUom(formatQty(detail.targetQty), uom) },
    { label: t.fields.lot, value: lotNo ?? lotFallback },
    {
      label: t.fields.target,
      value: lotNo === null ? t.target(typeLabel, detail.targetId) : typeLabel,
    },
    { label: t.fields.plan, value: plan.label },
  ];

  if (history !== undefined && history.length > 0) {
    facts.push({
      wide: true,
      label: t.fields.history,
      value: (
        <span className="oqc-hist">
          {orderedRounds(history).map((round) => (
            <span key={round.inspectionResultId}>
              <PuChip tone={judgmentTone(round.overallJudgmentCode)}>
                {r.round(round.inspectionRound)}{' '}
                {labelOfCode(judgmentOptions, round.overallJudgmentCode)}
              </PuChip>
              {[
                `${r.summary.accepted} ${withUom(formatQty(round.acceptedQty), uom)}`,
                `${r.summary.rejected} ${withUom(formatQty(round.rejectedQty), uom)}`,
                `${r.summary.held} ${withUom(formatQty(round.heldQty), uom)}`,
                ...(round.confirmedAt === null
                  ? []
                  : [r.confirmedAt(formatDateTime(round.confirmedAt))]),
              ].join(', ')}
            </span>
          ))}
        </span>
      ),
    });
  }

  return (
    <>
      <PopWorkHead
        name={itemName ?? itemCode}
        code={itemName === undefined ? null : itemCode}
        note={`${t.fields.requestedAt} ${listDateTimeText(detail.requestedAt) ?? '-'}`}
        facts={facts}
        factsLabel={t.bandLabel}
        action={
          plan.canView && (
            <PuButton
              size="sm"
              onClick={() => {
                setPlanOpen(true);
              }}
            >
              {t.viewPlan}
            </PuButton>
          )
        }
      />
      {planOpen && (
        <PopPlanDialog
          inspectionTypeCode={detail.inspectionTypeCode}
          planId={planId}
          planLabel={plan.label}
          guides={plan.guides}
          onClose={() => {
            setPlanOpen(false);
          }}
        />
      )}
    </>
  );
};

export const PopPlanDialog = ({
  inspectionTypeCode,
  planId,
  planLabel,
  guides,
  items,
  title,
  onClose,
}: {
  inspectionTypeCode: string;
  planId: number | null;
  planLabel: string;
  guides: ReturnType<typeof useInspectionGuide>['data'] & object;
  items?: ReactNode;
  title?: string;
  onClose: () => void;
}) => (
  <PuDialog title={title ?? t.planTitle} wide onClose={onClose}>
    <PuKv
      items={[
        { label: t.fields.inspectionType, value: inspectionTypeCode },
        {
          label: t.planNo,
          value: planId === null ? t.noPlanVersion : t.planValue(planLabel),
        },
        {
          label: t.guide,
          value:
            guides.length === 0 ? (
              t.noGuide
            ) : (
              <span className="oqc-guide">
                {guides.map((guide) => (
                  <span key={guide.scopeCode}>
                    {guides.length > 1 && (
                      <b>{guide.scopeCode === 'COMMON' ? hub.guideCommon : hub.guideItem}</b>
                    )}
                    {guide.text}
                  </span>
                ))}
              </span>
            ),
        },
      ]}
    />
    {items}
  </PuDialog>
);
