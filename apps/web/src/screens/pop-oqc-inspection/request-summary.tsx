import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { useInspectionGuide } from '../../patterns/inspection-guide';
import {
  PuBand,
  PuButton,
  PuChip,
  PuDialog,
  PuIcon,
  PuKv,
  type PuBandItem,
  type PuIconName,
} from '../../patterns/pop-uniform';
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

const t = messages.popOqcInspection.detail;
const r = messages.popOqcInspection.result;
const hub = messages.common.inspectionHub;
const emptyValue = messages.oqcInspection.queue.emptyValue;

export interface PopRequestBandProps {
  detail: InspectionRequestDetail;
  history?: InspectionResultRound[];
  judgmentOptions: readonly CodeOption[];
  wide: boolean;
  uom: string | null;
}

const label = (icon: PuIconName, text: string): ReactNode => (
  <>
    <PuIcon name={icon} />
    {text}
  </>
);

export { label as bandLabel };

export const PopRequestBand = ({
  detail,
  history,
  judgmentOptions,
  wide,
  uom,
}: PopRequestBandProps) => {
  const [planOpen, setPlanOpen] = useState(false);
  const guides = useInspectionGuide(detail.inspectionRequestId).data ?? [];
  const lotNo = lotNoOfRequest(detail);
  const typeLabel = t.targetTypes[detail.targetTypeCode] ?? detail.targetTypeCode;
  const planId = detail.inspectionPlanVersionId;
  const planVersion = usePlanVersion(planId).data;
  const planLabel =
    planId === null
      ? t.noPlanVersion
      : planVersion === undefined
        ? t.idValue(planId)
        : t.planVersion(planVersion.planVersion);
  const canViewPlan = planId !== null || guides.length > 0;

  const items: PuBandItem[] = [
    {
      label: label('file', t.fields.requestNo),
      value: <span className="pu-mono">{detail.inspectionRequestNo}</span>,
    },
    { label: label('clock', t.fields.requestedAt), value: formatDateTime(detail.requestedAt) },
    { label: label('box', t.fields.item), value: detail.itemCode ?? t.idValue(detail.itemId) },
    { label: label('shield', t.fields.inspectionType), value: detail.inspectionTypeCode },
    { label: label('check', t.fields.targetQty), value: withUom(String(detail.targetQty), uom) },
    {
      label: label('swap', t.fields.target),
      value: lotNo === null ? t.target(typeLabel, detail.targetId) : typeLabel,
    },
    {
      label: label('list', t.fields.lot),
      value:
        lotNo !== null ? (
          <span className="oqc-band-lot">{lotNo}</span>
        ) : detail.lotId === null ? (
          emptyValue
        ) : (
          t.idValue(detail.lotId)
        ),
    },
    {
      label: label('file', t.fields.plan),
      value: (
        <span className="oqc-vrow">
          <span>{planLabel}</span>
          {canViewPlan && (
            <PuButton
              size="sm"
              onClick={() => {
                setPlanOpen(true);
              }}
            >
              {t.viewPlan}
            </PuButton>
          )}
        </span>
      ),
    },
  ];

  if (history !== undefined && history.length > 0) {
    items.push({
      wide: true,
      label: label('clock', t.fields.history),
      value: (
        <span className="oqc-hist">
          {orderedRounds(history).map((round) => (
            <span key={round.inspectionResultId} className="oqc-hist-item">
              <PuChip tone={judgmentTone(round.overallJudgmentCode)}>
                {r.round(round.inspectionRound)} ·{' '}
                {labelOfCode(judgmentOptions, round.overallJudgmentCode)}
              </PuChip>
              <small>
                {r.summary.accepted} {withUom(String(round.acceptedQty), uom)} ·{' '}
                {r.summary.rejected} {withUom(String(round.rejectedQty), uom)} · {r.summary.held}{' '}
                {withUom(String(round.heldQty), uom)}
                {round.confirmedAt !== null &&
                  ` · ${r.confirmedAt(formatDateTime(round.confirmedAt))}`}
              </small>
            </span>
          ))}
        </span>
      ),
    });
  }

  return (
    <div className={wide ? 'oqc-band pu-band-stack is-wide' : 'oqc-band pu-band-stack'}>
      <PuBand grid={wide ? 4 : 3} items={items} label={t.bandLabel} />
      {planOpen && (
        <PopPlanDialog
          inspectionTypeCode={detail.inspectionTypeCode}
          planId={planId}
          planLabel={planLabel}
          guides={guides}
          onClose={() => {
            setPlanOpen(false);
          }}
        />
      )}
    </div>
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
  <PuDialog
    title={title ?? (planId === null ? t.planTitle : `${t.planTitle} · ${planLabel}`)}
    wide
    onClose={onClose}
  >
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
