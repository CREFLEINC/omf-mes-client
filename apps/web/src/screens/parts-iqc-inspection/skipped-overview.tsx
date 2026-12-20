import { messages } from '@omf-mes/i18n';
import { Icon } from '@crefle/web-ui';
import type { ReactNode } from 'react';

import { DetailHead } from '../../patterns/detail-head';
import { itemSpecCell } from '../../patterns/item-spec';
import { useInspectionPlan, usePlanVersion } from './queries';

const t = messages.partsIqcInspection;

export interface SkippedOverviewFact {
  key: string;
  label: string;
  value: ReactNode;
}

export interface SkippedOverviewProps {
  itemLabels: { code: string; name: string };
  itemParts: { code: string; name: string } | null;
  planCode: string;
  planAction: ReactNode;
  requestNo: string;
  lotNo: string;
  lotFacts: SkippedOverviewFact[];
}

export const SkippedBand = () => (
  <div className="iqc-verdict-band" data-tone="skip" role="group" aria-label={t.skipped.band}>
    <span className="iqc-verdict-band-state">
      <Icon name="skip_next" size={20} aria-hidden />
      {t.skipped.band}
    </span>
    <span className="iqc-verdict-band-item">{t.skipped.notice}</span>
  </div>
);

export const usePlanCode = (versionId: number | null): string => {
  const version = usePlanVersion(versionId);
  const plan = useInspectionPlan(version.data?.inspectionPlanId ?? null);
  return plan.data?.inspectionPlanCode ?? '-';
};

export const SkippedOverview = (props: SkippedOverviewProps) => (
  <div className="parts-iqc-detail-body iqc-inbound-detail">
    <SkippedBand />
    <SkippedCards {...props} />
  </div>
);

const SkippedCards = (props: SkippedOverviewProps) => (
  <DetailHead
    label={t.target.heading}
    className="parts-iqc-skipped"
    cells={[
      {
        key: 'itemCode',
        label: props.itemLabels.code,
        value: props.itemParts?.code ?? '-',
        code: true,
      },
      {
        key: 'itemName',
        label: props.itemLabels.name,
        value: props.itemParts?.name ?? '-',
        size: 'wide',
      },
      itemSpecCell({ itemCode: props.itemParts?.code }),
      { key: 'lotNo', label: t.lot.lotNo, value: props.lotNo, size: 'row' },
      { key: 'requestNo', label: t.skipped.requestNo, value: props.requestNo },
      ...props.lotFacts.map((fact) => ({ key: fact.key, label: fact.label, value: fact.value })),
      {
        key: 'plan',
        label: t.target.plan,
        size: 'row',
        valueClassName: 'detail-head-action',
        value: (
          <>
            <span>{props.planCode}</span>
            {props.planAction}
          </>
        ),
      },
    ]}
  />
);
